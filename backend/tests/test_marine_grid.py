"""The shared marine cache (SCRUM-276)."""

import time

from backend.app.services import currents_service, waves_service
from backend.app.services.marine_grid import MarineSpec, points_from_cells, read_points, read_series, store
from backend.app.units import coord_key

POINT = (48.4, -122.7)
HOUR = "2026-11-25T12:00"


def test_a_value_round_trips_with_its_cell():
    spec = MarineSpec(
        table="grid_waves_cache",
        variables=("wave_height",),
        value_columns=("wave_height_m", "wave_direction_deg", "wave_period_s"),
    )
    value = waves_service.WaveValue(latitude=48.5, longitude=-122.8, height_m=1.5, direction_deg=270.0, period_s=8.0)

    store(spec, [POINT], [value], HOUR, time.time(), waves_service._unpack)

    found = read_points(spec, [POINT], HOUR, time.time(), waves_service._cached_value)
    assert found[(48.4, -122.7)] == value


def test_an_empty_row_reads_back_as_no_value():
    # An inland point is cached as an empty row, so it is not refetched on every pan.
    spec = MarineSpec(
        table="grid_currents_cache",
        variables=("ocean_current_velocity",),
        value_columns=("velocity_knots", "direction_deg"),
        params={"wind_speed_unit": "kn"},
    )

    store(spec, [POINT], [None], HOUR, time.time(), currents_service._unpack)

    found = read_points(spec, [POINT], HOUR, time.time(), currents_service._cached_value)
    assert found[(48.4, -122.7)] is None
    series = read_series(spec, *POINT, [HOUR], time.time(), currents_service._cached_value)
    assert series[HOUR] is None


def test_the_cell_dedup_is_shared_by_both_layers():
    # Several requested points snap to one model cell: the cell is returned once, in request order,
    # and empty rows stay dropped (SCRUM-416).
    near = waves_service.WaveValue(latitude=48.5, longitude=-122.8, height_m=1.0, direction_deg=270.0, period_s=8.0)
    far = waves_service.WaveValue(latitude=48.9, longitude=-123.2, height_m=2.0, direction_deg=250.0, period_s=9.0)
    requested = [(48.4, -122.7), (48.41, -122.71), (48.9, -123.2), (48.6, -122.9)]
    cached = {
        coord_key(48.4, -122.7): near,
        coord_key(48.41, -122.71): near,
        coord_key(48.9, -123.2): far,
        coord_key(48.6, -122.9): None,
    }

    found = points_from_cells(requested, cached, lambda value: (value.latitude, value.height_m))

    assert found == [(48.5, 1.0), (48.9, 2.0)]


def test_the_layers_no_longer_carry_their_own_cache_machinery():
    # The regression this refactor removes: a cache-key or SQL change had to be made in two files.
    shared = (
        "_read_cached_points",
        "_read_series",
        "_store",
        "_batch_params",
        "_as_list",
        "_cell",
        "_series_times",
        "_series_hour",
        "_fetch_hourly",
    )
    for module in (currents_service, waves_service):
        for name in shared:
            assert not hasattr(module, name), f"{module.__name__} still defines {name}"
