# wind-map operations runbook (SCRUM-350)

The public service is `wind-map` in `wind-app-515017` / `us-west1`, one instance behind the shared
password. This runbook covers the three checks that make a failure visible instead of waiting for a
user to report it.

`GET /api/health` is liveness only: it answers `{"status":"ok","version":"X.Y.Z-<hash>"}` without
touching anything else, so a crashed process or a failed rollout is the only thing it catches.

`GET /api/ready` is the real check. It reports the version being served and one entry per
dependency:

| Check | Healthy | Meaning when it is not |
| :--- | :--- | :--- |
| `database` | `ok` | The SQLite file cannot be read or written. Usually a failed Litestream restore or a read-only data volume. Answers **503**. |
| `land_mask` | `ok` | `backend/app/data/land_mask_1km.bin.z` did not inflate. Wave cells are no longer checked for land, so arrows can appear over land. Answers **503**. |
| `litestream` | `configured` on Cloud Run, `disabled` locally | `LITESTREAM_BUCKET` is missing from the service, so saved locations and caches are not replicated. Informational, not a 503. |
| `open_meteo_quota` | `ok`, or `unknown` before the first upstream call | `low` once today's charged calls reach the warning fraction of the free daily limit; the answer is `200` with `status: degraded`. |

Both routes are reachable without the shared password, so a monitor needs no credentials.

## Checks to configure (Cloud Monitoring)

1. **Uptime check on `/api/ready`** — HTTPS, 60 s interval, 10 s timeout, one region (the service
   is single-instance in `us-west1`). The check passes on HTTP 200 and fails on 503. Alert when it
   fails twice in a row (about two minutes).
2. **Log-based alert on 5xx** — Cloud Run request logs for `wind-map` with `httpRequest.status >= 500`.
   Alert when the rate exceeds five responses per five minutes; that is already abnormal for one
   small instance.
3. **Log-based alert on the quota warning** — the grid router answers 503 with the message
   `open_meteo_quota_exhausted`, and `open_meteo_usage` logs a warning at the warning fraction.
   Alert on either; the quota recovers at the reset instant named in the response.

The deploy workflow already fails when `/api/ready` does not answer `status: ok` with a `version`
matching `VERSION`, so a broken image never receives traffic.

## First response

**`/api/ready` fails or the uptime check alerts.** Read the failing entry and the deployment logs:

```bash
gcloud run services describe wind-map --project=wind-app-515017 --region=us-west1 \
  --format='value(status.latestReadyRevisionName)'
gcloud run revisions list --service=wind-map --project=wind-app-515017 --region=us-west1 --limit=5
gcloud logging read 'resource.type=cloud_run_revision AND resource.labels.service_name=wind-map' \
  --project=wind-app-515017 --limit=50 --format='value(textPayload)'
```

- `database` unavailable: check that `LITESTREAM_BUCKET` is still set on the service and that the
  bucket exists, then restart the revision. If the replica itself is damaged, roll back to the
  previous revision, which restores from the same bucket.
- `land_mask` unavailable: the bundled asset is missing or damaged, so roll back to the previous
  revision and fix the image. Do not leave the revision serving: waves on land look like bad data.
- Roll back with `gcloud run services update-traffic wind-map --to-revisions=<revision>=100
  --project=wind-app-515017 --region=us-west1`.

**Quota exhausted.** The wind grid shows the dismissible warning and recovers at the reset instant.
`GET /api/weather/quota` shows today's spend and the last upstream headers; the usage log records
every charged call. If the free tier no longer fits, the $29 Standard plan is the documented next
step, and `OPEN_METEO_DAILY_CALL_LIMIT` should be updated to match it.

**5xx rate.** Provider failures are 502 with a short message; 500 means the app itself failed. Read
the traceback in the logs, and check `/api/weather/quota` before assuming an upstream cause.

## Shared addresses and demos

The per-client limits key on the address the outermost proxy appended (SCRUM-298), so every device
behind one Wi-Fi, or behind carrier NAT, shares one budget. That is deliberate, but it means a room
of phones can spend a bucket one phone would never reach. For a hands-on session, widen the budgets
on the service for the session and put them back afterwards:

```bash
gcloud run services update wind-map --project=wind-app-515017 --region=us-west1 \
  --update-env-vars=FEEDBACK_MAX_PER_HOUR=40,RATE_LIMIT_PER_MINUTE=600,RATE_LIMIT_BURST=200,AUTH_FAILURE_LIMIT=20
```

`TRUSTED_PROXY_HOPS=1` must stay set, or every request keys on the proxy address and the limits
collapse into one global bucket again. A feedback 429 (`{"code": "feedback_rate_limited"}` with
`Retry-After`) and a Basic Auth 429 are per address and clear on their own; the token bucket answers
`rate_limited` with `Retry-After`, which the app shows as this app's own limit rather than
Open-Meteo's.
