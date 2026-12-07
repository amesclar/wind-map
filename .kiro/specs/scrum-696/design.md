# SCRUM-696 — Design

## Shape

```
packages/weather-core/src/weather_core/
├── models/marine.py          # CurrentVector, WaveValue, WaveSample, TideHeight, TideSample, TideExtreme
└── providers/
    ├── marine.py             # variable names, cell parsers, distance/snapped/land rules, wave policy
    ├── tides.py              # datum constants, stamp helpers, window_hours, derive_extremes
    └── land.py               # packed GLOBE loader: mask_index, bits, preload, available, is_land
```

## Why these cut lines

The applications differ in their cache and their fetch orchestration, not in the arithmetic:

- wind-map stores a row per rounded `(lat, lon, hour)` in SQLite, fetches one UTC day at a time and
  charges each upstream attempt to a usage table;
- the planner fetches a window for a forecast and keeps its own cache.

So the package owns **parsing and policy** and the applications own **I/O and storage**. That is
the same split SCRUM-693 used for the forecast transport: the package parses, the app decides what
to keep.

## The datum

Wind-map's Marine `sea_level_height_msl` is above mean sea level; the planner's CO-OPS predictions
are above MLLW. The ticket's decision is not to convert: a height is meaningless without the datum,
so `TideSample` and `TideExtreme` make `datum` a required constructor argument, `MSL_DATUM` and
`MLLW_DATUM` name the two values once, and each app passes the one its provider reports.

wind-map's response keeps its existing response-level `datum: "msl"` (so its JSON does not move),
and its pop-up now prints `tide.datum` instead of the literal `MSL`. The planner can print `MLLW`
from the same field.

## The all-zero wave policy

The planner's parser used to raise `ConditionsError` when every hour was 0 m. That conflated a
calm cell with a land cell. The package's `parse_wave_series` returns the samples and
`wave_series_warning(samples)` returns the warning text; attaching it to the response is the
planner's decision, and the parser stays a parser. wind-map never had the branch, and does not gain
one.

## wind-map adapters

- `currents_service.py`: `CurrentValue = CurrentVector`; `current_value` and `current_hour_value`
  replace the private parsers. The elevation land test and the cache stay.
- `waves_service.py`: `WaveValue` comes from the package; `distance_km`, `drop_snapped` and
  `drop_land` replace the private copies; `distance_km` is re-exported because the tests import it.
  `land_tolerance_km` stays an app function because its floor comes from app config.
- `tide_service.py`: `Height = TideHeight`, `window_hours` and `stamp`/`parse_stamp` are the
  package's, and `derive_extremes` is a thin adapter that names `DATUM` and converts the shared
  extremes into the pydantic response models.
- `land_mask.py`: keeps the asset path and the `_bits` cache the startup test inspects, and calls
  `weather_core.providers.land` for the unpacking and the bit test.

The asset stays in wind-map: the planner does not use the 1 km mask (its land verdict is the wave
policy), and keeping 1.3 MB out of the package keeps an install that does not need it small.

## Tests

- Package: `test_core_marine.py`, `test_core_tides.py`, `test_core_land.py` (100 tests in total with
  the existing suite). They cover missing values, rounding, the policy split, the required datum,
  the 72-hour window, the parabola and the fail-open paths; the full-size mask in the test is
  synthetic, so the suite does not need wind-map's asset.
- wind-map: the existing current, wave, tide and land tests are unchanged and pass through the
  adapters; the tide-block test still sees "above MSL" from `datum: 'msl'`.
