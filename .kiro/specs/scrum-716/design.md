# SCRUM-716 — Design

## Shape

```
packages/weather-core/
├── src/weather_core/
│   ├── models/marine.py          # + CurrentSample(time, set_deg, drift_knots)
│   └── providers/
│       ├── currents.py           # COOPS_URL, current_params, parse_currents
│       └── __init__.py           # re-exports them beside the tide provider
└── tests/
    ├── fixtures/currents-PUG1703.json   # the planner's 2026-11-07–08 recording
    └── test_core_currents.py
```

## API

```python
from datetime import date
from weather_core.providers.currents import COOPS_URL, current_params, parse_currents

params = current_params("PUG1703", 17, date(2026, 11, 7), date(2026, 11, 8), application="sailboat_race_routing")
samples = parse_currents(payload, "PUG1703")  # tuple[CurrentSample, ...]
```

`station` is the id, not a `Station` object: the package has no station type, and the id is only
used in the refusal sentences. `application` is required and keyword-only, because it is the
caller's identity in a public data service's logs; the package does not invent one.

## The signed rule

`Velocity_Major` is signed along the station's published flood axis. The parser chooses
`meanFloodDir` for a non-negative velocity and `meanEbbDir` for a negative one, takes the absolute
value as the drift, and rounds the drift to two decimals. That is exactly the planner's rule, so
the samples compare field for field.

The ticket's mention of `Direction` does not apply to the recorded payloads: every `cp` entry
carries `Velocity_Major`, `meanFloodDir`, `meanEbbDir`, `Time`, `Bin` and `Depth`, and no
`Direction`. Reading one would change the samples rather than preserve them, which is the opposite
of parity, so the set stays on the published axes.

## Parity proof

The fixture is a byte copy of the planner's
`fixtures/weather/readings/2026-11-07-san-juan/currents-PUG1703.json`. The tests assert the exact
first, sixth, tenth, twenty-fifth and last samples, then compare every sample's `(set_deg,
drift_knots)` against the payload's own signed velocities. wind-map has never had this parser
(`git log -S currents_predictions` is empty) and its Marine currents are untouched, so the copy in
the fixture and the identical samples are what prove the move; no application import is invented
to demonstrate it.

## Refusals

The parser keeps the planner's sentences — "cp is not an object", "the current predictions for
PUG1703 is not a list", "the current response for PUG1703 has no usable hours" — so the planner's
adapter can wrap a `ValueError` without rewording it. Scientific notation, text numbers and
`NaN`/`inf` are refused rather than stored.

## Doc and tag

`docs/weather-core.md` and the package README gain the module row, the rule and the fixture. The
tag is `weather-core-v0.2.1` on the `develop` merge commit, annotated with the provider and the
planner's next step; `pyproject.toml` carries the same version.
