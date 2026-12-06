"""The package exists, imports cleanly and keeps its shape (SCRUM-692, requirements 1 and 2)."""

import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from weather_core.policy.models import ModelCatalogue, ModelMetadata
from weather_core.policy.window import TimeWindowError, hour_key, validate_hour

SRC = Path(__file__).resolve().parents[1] / "src"


def test_importing_the_package_pulls_in_no_application_or_framework():
    code = (
        "import sys, weather_core;"
        "assert 'fastapi' not in sys.modules, 'fastapi was imported';"
        "assert not [m for m in sys.modules if m == 'backend' or m.startswith('backend.')], 'backend imported'"
    )
    result = subprocess.run(  # noqa: S603 - a fixed interpreter and code string, no shell
        [sys.executable, "-c", code],
        capture_output=True,
        text=True,
        env={"PYTHONPATH": str(SRC), "PATH": "/usr/bin:/bin"},
        check=False,
    )
    assert result.returncode == 0, result.stderr


def test_the_layout_is_the_one_the_ticket_names():
    package = SRC / "weather_core"
    for name in ("transport", "providers", "policy", "cache", "models", "vectors"):
        assert (package / name / "__init__.py").exists(), name


def catalogue() -> ModelCatalogue:
    return ModelCatalogue(
        {
            "best_match": ModelMetadata(update_hours=1, update_cycles_utc=tuple(range(24)), horizon_hours=168),
            "gfs_seamless": ModelMetadata(update_hours=6, update_cycles_utc=(0, 6, 12, 18), horizon_hours=384),
        },
        default_model="best_match",
    )


def test_the_catalogue_falls_back_to_the_default_model():
    models = catalogue()

    assert models.horizon_hours("nope") == 168
    assert models.metadata("nope").update_hours == 1
    assert models.models() == ("best_match", "gfs_seamless")


@pytest.mark.parametrize(("model", "days"), [("best_match", 7), ("gfs_seamless", 16)])
def test_horizon_days_cover_the_window(model, days):
    assert catalogue().horizon_days(model) == days


def test_a_catalogue_needs_a_default_it_contains():
    with pytest.raises(ValueError, match="not in the catalogue"):
        ModelCatalogue({"best_match": ModelMetadata(1, (0,), 168)}, default_model="gfs_seamless")
    with pytest.raises(ValueError, match="at least one"):
        ModelCatalogue({}, default_model="best_match")


NOW = datetime(2026, 11, 25, 12, 30, tzinfo=UTC)


def test_an_absent_hour_is_served_as_live_values():
    assert validate_hour(None, horizon_hours=168, horizon_label="x", now=NOW) is None


def test_the_hour_rule_keeps_wind_maps_exact_messages():
    cases = [
        (datetime(2026, 11, 25, 13, tzinfo=UTC).replace(tzinfo=None), "not_aware", "timezone offset"),
        (datetime(2026, 11, 25, 13, 30, tzinfo=UTC), "not_hour_aligned", "hour-aligned"),
        (datetime(2026, 11, 25, 11, tzinfo=UTC), "in_the_past", "past"),
        (datetime(2026, 12, 5, 12, tzinfo=UTC), "beyond_horizon", "168 hours"),
    ]
    for moment, code, text in cases:
        with pytest.raises(TimeWindowError) as raised:
            validate_hour(moment, horizon_hours=168, horizon_label="gfs forecast horizon", now=NOW)
        assert raised.value.code == code
        assert text in raised.value.message


def test_a_valid_hour_is_returned_in_utc():
    moment = datetime(2026, 11, 26, 6, tzinfo=UTC)
    assert validate_hour(moment, horizon_hours=168, horizon_label="x", now=NOW) == moment
    # The current hour itself is allowed, and the last hour of the horizon too.
    assert validate_hour(NOW.replace(minute=0), horizon_hours=168, horizon_label="x", now=NOW) is not None
    edge = NOW.replace(minute=0) + timedelta(hours=168)
    assert validate_hour(edge, horizon_hours=168, horizon_label="x", now=NOW) == edge


def test_hour_key_marks_live_values():
    assert hour_key(None) == "current"
    assert hour_key(datetime(2026, 11, 23, 12, tzinfo=UTC)) == "2026-11-23T12:00"
