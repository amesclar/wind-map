# Documentation

The [README](../README.md) is the front page: what the app is, the screenshot, the architecture
decisions, a top-level layout map, the REST route table and a quick start. Everything with more
detail lives here.

| Document | What it covers |
| :--- | :--- |
| [code-map.md](code-map.md) | Every module the documentation test expects to find, grouped by the directory that owns it |
| [features.md](features.md) | Every feature, in the words the UI uses: models, overlays, exports, quota handling |
| [api.md](api.md) | Route parameters, the `time` limits, per-client rate limits and upstream failure modes |
| [deployment.md](deployment.md) | Docker, the CARTO and Google keys, Litestream, Google Cloud Run, the self-hosted Open-Meteo fallback |
| [development.md](development.md) | Local backend and frontend, the test suites, the CI checks, versioning and the AI coding rules |
| [weather-core.md](weather-core.md) | The shared weather package: its `Profile` seam, layout, parity gate and how wind-map consumes it |
| [chart-render.md](chart-render.md) | The shared chart maths: the barb, colour-scale and tier modules, and how both apps consume them |
| [operations.md](operations.md) | Running the deployed service: health and readiness checks, logs, monitoring, alerts |
| [product-requirements.md](product-requirements.md) | The requirements record: every capability with the ticket that added it and how it is built |
| [rules/](rules/README.md) | The rule files, for a person: one generated page per layer, each carrying the rules an agent reads plus the explanation kept out of the machine copy |

Release notes are one file per version in [../release-notes/](../release-notes/), and the README
screenshot is [screenshot.png](screenshot.png).

Add a new page to the table above rather than growing the README; `pytest backend/tests/test_docs.py`
fails when a page here is not linked from this index or when a relative link points at nothing.
