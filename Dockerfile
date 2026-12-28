# ==========================================
# Stage 1: Build React/Vite Frontend Assets
# ==========================================
FROM node:25-alpine AS frontend-builder
WORKDIR /build

# Build metadata (SCRUM-159): short commit hash appended to the displayed version.
ARG GIT_SHA=""
ENV GIT_SHA=${GIT_SHA}

# Install dependencies. `npm ci` installs exactly what frontend/package-lock.json pins, so the
# image cannot resolve transitive versions CI never tested (SCRUM-280).
COPY frontend/package*.json ./
RUN npm ci

# Build static assets. VERSION sits one level above the frontend sources,
# matching the repo layout that frontend/appVersion.ts expects (SCRUM-91).
COPY VERSION /VERSION
COPY frontend/ ./
# The shared chart maths resolves through ../packages from the frontend root (SCRUM-697), so it
# must sit one level above the sources here exactly as it does in the repository.
COPY packages/chart-render /packages/chart-render
RUN npm run build

# ==========================================
# Stage 2: Install Python dependencies (SCRUM-102)
# ==========================================
FROM python:3.15-alpine AS python-deps
COPY requirements.txt ./
# The shared weather package is installed from this tree (SCRUM-692), not from PyPI.
COPY packages/weather-core /tmp/weather-core
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt \
    && pip install --no-cache-dir --prefix=/install --no-deps /tmp/weather-core

# ==========================================
# Stage 3: Backend tests (SCRUM-152)
# ==========================================
# An opt-in target that is never part of the shipped image. Alpine has no bash and four backend
# tests run scripts/rebuild-container.sh through /bin/bash, so the suite needs this stage:
#   docker build --target test -t wind-map:test . && docker run --rm wind-map:test pytest --cov
# It stays before the runtime stage so a plain `docker build .` still ends on the runtime image.
FROM python:3.15-alpine AS test
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    DATA_DIR=/app/data \
    DATABASE_PATH=/app/data/wind_map.db \
    STATIC_DIR=/app/static

RUN apk add --no-cache bash \
    && mkdir -p /app/data /app/static

# Test tooling pulls in the runtime pins through requirements-dev.txt
COPY requirements.txt requirements-dev.txt ./
RUN pip install --no-cache-dir -r requirements-dev.txt

# The suite reads the repository itself (VERSION, frontend/package.json, the rule sources and the
# hooks), so this stage takes the whole context. .dockerignore keeps it small.
COPY . .

# The backend imports the shared weather package; install it from the copied tree (SCRUM-692).
# --no-deps: requirements-dev.txt already pinned its only dependency, httpx.
RUN pip install --no-cache-dir --no-deps ./packages/weather-core

CMD ["pytest", "--cov"]

# ==========================================
# Stage 4: Litestream binary (SCRUM-134)
# ==========================================
# Built from the pinned upstream release commit rather than the published tarball: that binary
# embeds older golang.org/x/net, go-jose and klauspost/compress modules, which the image scan reports
# as fixable HIGH advisories (CVE-2026-78661, CVE-2026-116587, CVE-2026-116591, CVE-2026-97044;
# SCRUM-1428). Those modules are raised to their fixed versions here; the release's own code is
# untouched, and the checkout is checked against the pinned commit.
FROM golang:1.27-alpine AS litestream-builder

ARG LITESTREAM_VERSION="0.5.18"
ARG LITESTREAM_COMMIT="057d39564c75ebd67ba042410a7ffa05ad4c242d"
ARG TARGETARCH="amd64"

RUN apk add --no-cache git

RUN git clone -q --depth 1 --branch "v${LITESTREAM_VERSION}" \
        https://github.com/benbjohnson/litestream.git /src \
    && test "$(git -C /src rev-parse HEAD)" = "${LITESTREAM_COMMIT}"

WORKDIR /src

RUN go get golang.org/x/net@v0.64.0 github.com/klauspost/compress@v1.20.2 github.com/go-jose/go-jose/v4@v4.1.6 \
    && CGO_ENABLED=0 GOOS=linux GOARCH=${TARGETARCH} \
       go build -mod=mod -trimpath -ldflags "-s -w -X main.Version=${LITESTREAM_VERSION}" \
       -o /out/litestream ./cmd/litestream

# ==========================================
# Stage 5: Python Backend Runtime (Alpine, no bash, build tools or test deps)
# ==========================================
FROM python:3.15-alpine AS runtime
WORKDIR /app

# Build metadata (SCRUM-159): the same short commit hash the frontend was built with, so
# `/api/health` and the navbar report the same `X.Y.Z-<hash>` version.
ARG GIT_SHA=""
ENV GIT_SHA=${GIT_SHA}

# Environment variables
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    DATA_DIR=/app/data \
    DATABASE_PATH=/app/data/wind_map.db \
    STATIC_DIR=/app/static

# Create data and static directories. Also (SCRUM-108): pick up Alpine security fixes that are newer
# than the base image, and remove pip, setuptools and wheel, which the app does not need at runtime
# and which the image scan flagged (vulnerable bundled copies).
RUN mkdir -p /app/data /app/static \
    && apk upgrade --no-cache \
    && apk add --no-cache ca-certificates \
    && pip uninstall -y pip setuptools wheel

# Non-root runtime user (SCRUM-354): the deployed service is publicly reachable, so the app,
# SQLite and Litestream run as a fixed, unprivileged account. The uid/gid is fixed so an existing
# data volume can be handed to it by scripts/rebuild-container.sh.
RUN addgroup -g 10001 -S windmap \
    && adduser -u 10001 -S -G windmap -H -h /app -s /sbin/nologin windmap

# Litestream (SCRUM-134): the static binary that replicates SQLite to a GCS bucket, built in the
# stage above for the target architecture.
COPY --from=litestream-builder /out/litestream /usr/local/bin/litestream

# Copy only the installed packages (pip, wheel caches and build tooling stay behind)
COPY --from=python-deps /install /usr/local

# Copy compiled frontend from Stage 1
COPY --from=frontend-builder /build/dist /app/static

# Copy backend application and app version (SCRUM-91)
COPY backend /app/backend
# The feedback tool copied at feedback-v0.2.1 (SCRUM-652): `import feedback.api` resolves from
# PYTHONPATH=/app, and tools.lock pins these bytes.
COPY feedback /app/feedback
COPY VERSION /app/VERSION

# Expose web server port
EXPOSE 5005

# Declare persistent data volume
VOLUME ["/app/data"]

# Litestream configuration and the entrypoint that restores the database and runs the app under
# replication when LITESTREAM_BUCKET is set (SCRUM-134).
COPY litestream.yml /etc/litestream.yml
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# Everything the app writes lives in /app/data (SQLite and the Litestream replica); the rest of
# /app is read-only. Hand the tree to the runtime user, then drop root for good (SCRUM-354).
RUN chown -R 10001:10001 /app
USER 10001:10001

# Starts Uvicorn, through Litestream when LITESTREAM_BUCKET is set; see the script for the two paths.
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
