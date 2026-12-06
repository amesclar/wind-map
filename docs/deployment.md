# Deployment, hosting and configuration

Building and running the container, the map keys, access control, database replication, Google
Cloud and the fallback data source. Feature behaviour is in [features.md](features.md) and the
day-to-day runbook for the deployed service is [operations.md](operations.md).

## Quick Start with Docker

### 1. Build the Docker Image

```bash
docker build -t wind-map .
```

### 2. Run the Container with Persistent Storage

```bash
docker run -d -p 5005:5005 -v wind_data:/app/data --name wind-map wind-map
```

*(Optional: Pass your free CARTO API key to unlock watermark-free CARTO Dark Matter)*:
```bash
docker run -d -p 5005:5005 -e CARTO_API_KEY="$CARTO_API_KEY" -v wind_data:/app/data --name wind-map wind-map
```

*(Optional: Enable the in-app feedback button, which files Jira issues through one service account)*:
```bash
docker run -d -p 5005:5005 \
  -e JIRA_BASE_URL="https://nehes.atlassian.net" \
  -e JIRA_EMAIL="$JIRA_EMAIL" \
  -e JIRA_API_TOKEN="$JIRA_API_TOKEN" \
  -e JIRA_FEEDBACK_PROJECT="SCRUM" \
  -v wind_data:/app/data --name wind-map wind-map
```
Keep the email and token in your shell environment or a secret store, never in the repository. Without all three of `JIRA_BASE_URL`, `JIRA_EMAIL` and `JIRA_API_TOKEN` the button is hidden and `POST /api/feedback` returns 503. `FEEDBACK_MAX_PER_HOUR` (default 10) caps submissions per client address, and the global cap is four times it. Up to three files can ride along in the same request — 4 MB each, 12 MB in total, and only images (PNG, JPEG, GIF, WebP), PDF or plain text — so the whole request stays under 12.5 MB, well below Cloud Run's 32 MiB limit; anything larger or of another type is refused with a short reason and nothing is filed. A screenshot can also be pasted into the open form; one over 4 MB is shrunk to JPEG automatically so it fits.

Open your browser at **[http://localhost:5005](http://localhost:5005)**.

---

### Map Layers, the CARTO Key and Google Satellite

Map Settings has one radio group for the base map and the overlay toggles beside it; the base table itself lives in
`frontend/src/components/mapTiles.ts`, so the radios, the navbar button and the export credits cannot drift apart.

- **CARTO Dark Matter (`carto_dark`, default):** the general substrate every other base is drawn over. It works without a key but carries CARTO's *"API KEY REQUIRED"* watermark until you add one.
  1. Visit **[carto.com/basemaps/apikey](https://carto.com/basemaps/apikey)** to get an instant free key (up to 5 million requests/month).
  2. Click the **Map** button in the app's top bar to paste and save your key directly in the UI, or pass it via `CARTO_API_KEY` environment variable.
- **OSM Dark / OSM Light (`osm_dark`, `osm_standard`):** keyless OpenStreetMap tiles, the dark one drawn through a CSS filter. They are an opt-in and never the default, and because OSM's policy forbids the pre-emptive tile fetching a range export does, the export dialog disables its **Range** mode on them and says `Time-lapsed exports not supported`.
- **NOAA (`paper_chart`):** NOAA's Chart Display WMS as the map itself — opaque, so it replaces the base rather than overlaying it — from zoom 12 and clipped at 49.6° N, with the edge drawn and the coverage explained on screen.
- **OpenWater (`seamap`):** Open Waters' vector nautical style through MapLibre, fetched on the first selection only. The renderer registers with the export readiness, so a capture right after the switch waits for its first paint.
- **Google Satellite (`google_satellite`):** Google Map Tiles hybrid imagery over the dark substrate, offered only when the server has `GCP_MAP_KEY` (`/api/map/google-session` proxies the session token and never sends the key to the browser). Export is disabled with the reason, because Google's terms forbid it.
- **Overlays:** the OpenSeaMap seamarks toggle and the CHS NONNA depth toggle are layers, not bases, so they never appear in the radio group. Both are off by default.

To stop the container:
```bash
docker stop wind-map && docker rm wind-map
```

### Litestream Replication

The container is ready for the public Google Cloud Run deployment (`SCRUM-133`), and the app is
open: there is no password to set, so `docker run`, `npm run dev` and the deployed service serve
every route to anyone (`SCRUM-514`).

- **`LITESTREAM_BUCKET`** turns on Litestream, which replicates `/app/data/wind_map.db` to that GCS
  bucket (`litestream.yml`) and restores it when a new instance starts with no database
  (`scripts/docker-entrypoint.sh`). Unset, the entrypoint runs Uvicorn directly.

Google Cloud authentication for the bucket comes from Application Default Credentials of the
runtime service account; no key file is baked into the image.

### Google Cloud Infrastructure

`scripts/gcp-provision.sh` creates the stage-2 resources in project `wind-app-515017` (SCRUM-135).
It is idempotent, so running it again changes nothing and never rotates a stored secret.

```bash
scripts/gcp-provision.sh                      # the bucket, the runner and its access
CARTO_API_KEY='...' scripts/gcp-provision.sh  # optional, stores the CARTO key too
GCP_MAP_KEY='...' scripts/gcp-provision.sh    # optional, stores the Google Maps key too
```

It provisions:

- the private bucket `gs://wind-map-litestream-wind-app-515017` in `us-west1`, with uniform
  bucket-level access, public access prevention and a 7-day abort of unfinished uploads;
- the Secret Manager secrets `CARTO_API_KEY`, `JIRA_API_TOKEN` and `GCP_MAP_KEY` when values are
  supplied;
- the service account `wind-map-runner@wind-app-515017.iam.gserviceaccount.com`, with
  `roles/storage.objectAdmin` on the bucket and `roles/secretmanager.secretAccessor` on the secrets.

It finishes by impersonating that service account to write, read and delete a probe object in the
bucket and to read one of the configured secrets, which is the access the deployed container gets.
For that check the script grants your own account `roles/iam.serviceAccountTokenCreator` on the
runner; the deployed container does not use it. Secret values are never printed; read one with
`gcloud secrets versions access latest --secret=<NAME> --project=wind-app-515017`.

### Self-Hosted Open-Meteo Fallback

The SCRUM-236 spike recommended a self-hosted Open-Meteo instance as a fallback for the free API,
for when the 10,000-calls-a-day limit starts to bite (SCRUM-265). The setup is committed as code and
**creates nothing on its own**: `plan` is the default command, and `create` and `delete` refuse to
run without `--yes`, so no script or agent can start billing by accident.

```bash
scripts/open-meteo-fallback.sh plan          # what would be created and what it costs (default)
scripts/open-meteo-fallback.sh status        # read-only: does it exist, and is it running?
scripts/open-meteo-fallback.sh create --yes  # creates it; about $58.92/month while it exists
scripts/open-meteo-fallback.sh delete --yes  # deletes instance, disk and firewall; back to $0
```

#### 1. Before you start

`gcloud` must work and be authenticated against the project that holds the app:

```bash
gcloud auth login
gcloud config set project wind-app-515017
gcloud auth list          # the account must be active
```

`create` enables the Compute Engine API and creates an instance and a firewall rule, so the account
needs `roles/compute.instanceAdmin.v1`, `roles/compute.securityAdmin` and
`roles/serviceusage.serviceUsageAdmin` on the project (project owner or editor covers all three).
If `gcloud` fails with a `certifi/cacert.pem` `FileNotFoundError`, the SDK installation is broken
rather than Python: run `gcloud components reinstall` before going further.

#### 2. Look before you leap

```bash
scripts/open-meteo-fallback.sh plan
```

This prints the zone, instance name, machine type, disk, firewall source range and the monthly
estimate, and it makes no Google Cloud calls at all. What `create` would build:

- one Compute Engine `e2-standard-2` (2 vCPU, 8 GB) in `us-west1-b`, the same region as Cloud Run;
- a 100 GB `pd-balanced` boot disk that is also the Open-Meteo cache (`CACHE_SIZE=32GB`);
- Container-Optimized OS running the Open-Meteo image pinned by digest, pointed at the public AWS
data, with a ten-minute warm-up loop for the default Oak Harbor view;
- a firewall rule opening `tcp:8080` only to the Serverless VPC Access connector's range
(`10.8.0.0/28`); the instance's own external address exists only for its outbound S3 download, and
nothing on the internet can reach the API.

Override any of it with environment variables, e.g.
`OPEN_METEO_INSTANCE=open-meteo-dev OPEN_METEO_SOURCE_RANGES=10.9.0.0/28`; see
`scripts/open-meteo-fallback.sh --help`.

#### 3. Create it

```bash
scripts/open-meteo-fallback.sh create --yes
```

It creates the firewall rule before the instance, so port 8080 is never briefly open to the world,
and it is idempotent: resources that already exist are left alone. The command ends by printing the
verification steps below. Expect the first forecast request to take up to about two minutes while
the VM pulls model metadata from S3; after that the same area answers in tens of milliseconds.

#### 4. Verify it

No public port is open, so reach it through an IAP tunnel:

```bash
gcloud compute ssh open-meteo-fallback --project=wind-app-515017 --zone=us-west1-b \
  --tunnel-through-iap -- -N -L 8080:localhost:8080 &

curl -fsS 'http://127.0.0.1:8080/v1/forecast?latitude=48.2939&longitude=-122.6064&current=temperature_2m,wind_speed_10m' \
  | head -c 300
```

Then check both containers on the VM itself (the API, and the warm-up loop that keeps the default
view fast):

```bash
gcloud compute ssh open-meteo-fallback --project=wind-app-515017 --zone=us-west1-b \
  --tunnel-through-iap --command 'sudo docker ps; sudo docker logs --tail 20 open-meteo-warm'
```

A healthy instance shows `open-meteo` and `open-meteo-warm` as `Up`, and the warm log repeats
`warm request failed` only while the API is still starting. `scripts/open-meteo-fallback.sh status`
reports whether the instance exists and its state.

#### 5. What it costs, and how to stop paying

About **$58.92 a month** at us-west1 list prices: `e2-standard-2` $48.92 and the 100 GB disk
$10.00. Leaving the VM stopped would still bill the disk, so the zero-cost state is deletion:

```bash
scripts/open-meteo-fallback.sh delete --yes
```

That removes the instance (with its boot disk, and with it the cache) and the firewall rule.
Creating it again re-downloads what it needs. The Serverless VPC Access connector that lets Cloud
Run reach it is **not** created here: it costs about $9 a month and belongs with the app-side
fallback in SCRUM-266.

#### 6. Using it from the app

The hosts are configuration (SCRUM-264). Set `OPEN_METEO_BASE_URL` and `OPEN_METEO_MARINE_BASE_URL`
to the instance (its internal IP, printed by `status`) to send forecast, elevation, marine and
model-metadata requests there; `OPEN_METEO_GEOCODING_URL` stays separate because the self-hosted
image has no geocoding API. With neither base set the app uses the public hosts exactly as before.

The timeouts are configuration too, because the provider's speed is: `OPEN_METEO_TIMEOUT_SECONDS`
(point, default 15), `OPEN_METEO_GRID_TIMEOUT_SECONDS` (20), `OPEN_METEO_MARINE_TIMEOUT_SECONDS`
(20), `OPEN_METEO_ELEVATION_TIMEOUT_SECONDS` (8) and `OPEN_METEO_GEOCODING_TIMEOUT_SECONDS` (5).
Raise the grid budget for a cold instance: the spike measured up to 133 s on the first request.

The connector that lets Cloud Run reach the instance is the remaining infrastructure step; the
app-side switch is in place (SCRUM-266). Set `OPEN_METEO_FALLBACK_BASE_URL` to the instance to keep
the public API primary and move a request to the instance when the public one answers 429 or 503.
The provider that answered is preferred for five minutes, a short cached probe keeps a dead
fallback from costing a timeout, and when neither answers the app returns exactly what it did
before: the quota 503 with its reset time, or the upstream 502. With the variable unset there is
one provider, as today.

#### 7. Troubleshooting

- **`gcloud` fails before doing anything** with `lib/third_party/requests/...` and
  `certifi/cacert.pem`: the SDK is broken, not Python. `gcloud components reinstall`.
- **`status` says the instance is absent after `create`**: the script and the previous command may
  be looking at different projects or zones; check `GCP_PROJECT`, `GCP_ZONE` and
  `gcloud config list`.
- **Cloud Run cannot reach port 8080**: the firewall's source range must match the connector's
  range, and the connector does not exist until SCRUM-266.
- **The first request is very slow** (up to 133 s in the spike): the cache is cold. The warm-up
  loop covers the default view every ten minutes; a new area pays a few seconds, and an S3
  background update can still cost around 11 s.
- **Disk full**: the cache is capped at 32 GB inside 100 GB, and container logs rotate at 50 MB × 3.

#### Licence

The Open-Meteo image is AGPL-3.0, so offering the app as a service requires offering its
corresponding source even when the image is unmodified; the weather data is CC BY 4.0, which the
app already attributes.

### Google Cloud Run Deployment

The public deployment runs the same image on Cloud Run, open to the public, with SQLite replicated
to the bucket above (SCRUM-136). It is live at <https://wind-map-qhtz2eay6a-uw.a.run.app> with no
password (SCRUM-514 removed the shared one).

**Merging into `master` deploys it** (SCRUM-189, SCRUM-223), so only a release reaches production;
a `develop` merge rebuilds the local container instead. `.github/workflows/deploy-cloud-run.yml` builds
the image for `linux/amd64` with the merge commit, pushes it to Artifact Registry as
`VERSION-<merge-sha>` and `latest`, rolls the service and fails unless `/api/ready` reports
`status: ok` with a `version` matching `VERSION` (SCRUM-350). A feature that needs testing on the public URL is deployed on purpose from the Actions
tab by choosing its branch. Authentication is keyless: the workflow
exchanges GitHub's OIDC token for short-lived credentials through the Workload Identity pool
`github`, which only accepts repository `amesclar/wind-map`, so no service account key is stored in
GitHub. The deploy identity `wind-map-deployer@wind-app-515017.iam.gserviceaccount.com` may push the
image, deploy the service and act as the runner; it holds no secret access of its own and cannot
write the bucket.

The workflow applies these settings:

| Setting | Value |
| :--- | :--- |
| Image | `us-west1-docker.pkg.dev/wind-app-515017/wind-map/wind-map:VERSION-<sha>` |
| Service account | `wind-map-runner@wind-app-515017.iam.gserviceaccount.com` |
| Env and secret | `LITESTREAM_BUCKET=wind-map-litestream-wind-app-515017`, `JIRA_BASE_URL`, `JIRA_EMAIL`, `TRUSTED_PROXY_HOPS=1`; `CARTO_API_KEY`, `JIRA_API_TOKEN` and `GCP_MAP_KEY` from Secret Manager |
| Scaling | `--max-instances=1 --min-instances=0 --no-cpu-throttling` (one writer, CPU always allocated) |
| Access | `--allow-unauthenticated`; the app is public and has no password (SCRUM-514) |

**Manual deploy (emergency fallback).** If Actions is unavailable, build and deploy by hand; Cloud
Build builds natively for amd64 and pushes both tags.

```bash
IMAGE=us-west1-docker.pkg.dev/wind-app-515017/wind-map/wind-map
TAG=$(cat VERSION)-$(git rev-parse --short HEAD)
gcloud builds submit --project=wind-app-515017 --config=cloudbuild.yaml \
  --substitutions=_TAG=$TAG,_GIT_SHA=$(git rev-parse --short HEAD)

gcloud run deploy wind-map --project=wind-app-515017 --region=us-west1 \
  --image="$IMAGE:$TAG" --port=5005 \
  --service-account=wind-map-runner@wind-app-515017.iam.gserviceaccount.com \
  --memory=512Mi --max-instances=1 --min-instances=0 --no-cpu-throttling \
  --allow-unauthenticated \
  --set-env-vars=LITESTREAM_BUCKET=wind-map-litestream-wind-app-515017,JIRA_BASE_URL=https://nehes.atlassian.net,JIRA_EMAIL=you@example.com,TRUSTED_PROXY_HOPS=1 \
  --set-secrets=CARTO_API_KEY=CARTO_API_KEY:latest,JIRA_API_TOKEN=JIRA_API_TOKEN:latest,GCP_MAP_KEY=GCP_MAP_KEY:latest
```

Cloud Run must allow unauthenticated requests: the app serves the public with no password of its
own (SCRUM-514), so IAM is not the gate either.

**Share page (SCRUM-382).** `share/` holds the public page a texted or pasted link previews as, so the crawler gets a title, a description and a graphic instead of a bare URL. GitHub Pages publishes that directory and nothing else (`.github/workflows/pages.yml` copies it to `_site/share` and uploads `_site`, so the published path matches the page's own `og:url` and `og:image`); the app does not serve it, and `backend/tests/test_share_page.py` keeps the build and the route table free of it. The page is static HTML with no JavaScript.

- URL: <https://amesclar.github.io/wind-map/share/>, with `Pages` enabled for the repository and **GitHub Actions** as its source (Settings → Pages).
- The app link lives in one place: the button's `href` in `share/index.html` (`https://wind-map.cloud.run/`); the test fails if a second copy appears.
- `share/preview.png` is the 1200x630 card (under 300 KB) named absolutely by `og:image`; regenerate it from the same design when the copy changes.

**Single writer.** Litestream replicates one database and assumes one writer, so the service is
capped at one instance (`--max-instances=1`) with CPU always allocated (`--no-cpu-throttling`).
Scaling to zero is safe: the next instance restores the database from the bucket before serving,
and the entrypoint creates the schema when neither a local database nor a replica exists yet.

**Verify the deployment.**

```bash
URL=$(gcloud run services describe wind-map --region=us-west1 --format='value(status.url)')
curl -s -o /dev/null -w '%{http_code}\n' "$URL/api/health"   # 200
curl -s -o /dev/null -w '%{http_code}\n' "$URL/"             # 200, no credentials (SCRUM-514)
```

To prove persistence, create a location and then replace the instance (a revision-level change such
as `--update-env-vars`), and check that `GET /api/locations` still returns it; the new instance has
an empty disk and must restore the database from GCS.

**Rollback.** Every deployment creates a revision; move traffic back, or redeploy the previous tag.

```bash
gcloud run revisions list --service=wind-map --region=us-west1
gcloud run services update-traffic wind-map --region=us-west1 \
  --to-revisions=wind-map-00001-abc=100        # the revision to go back to
gcloud run services update-traffic wind-map --region=us-west1 --to-latest   # back to the newest
```

**Runtime secrets (SCRUM-190).** The service reads three secrets, and the workflow injects all of
them: `CARTO_API_KEY` (map tiles), `JIRA_API_TOKEN` (in-app feedback, together with the non-secret
`JIRA_BASE_URL` and `JIRA_EMAIL`) and `GCP_MAP_KEY` (the Google Satellite base). They are listed in one
place in the workflow because a deploy that names only some of them detaches the rest, which is
exactly what used to drop the CARTO and Jira values on every merge.

`scripts/gcp-provision.sh` creates the secrets and grants the runner access to each of them, so run
it before the first deploy: `gcloud run deploy` fails when a referenced secret does not exist.
Without a CARTO key the map uses the OpenStreetMap tiles; without the Jira trio the feedback button
stays hidden.
