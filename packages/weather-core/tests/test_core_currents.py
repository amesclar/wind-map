"""The CO-OPS harmonic-current request and parser (SCRUM-716).

The fixture is the payload the planner recorded on 2026-12-05 for station PUG1703, bin 17, over
2026-11-07–08. The samples are what the planner's own parser produced from it, so this is the
parity check: same hours, same sets, same drifts, same order.
"""

import json
from datetime import UTC, date, datetime
from pathlib import Path

import pytest

from weather_core.models.marine import CurrentSample
from weather_core.providers import currents

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "currents-PUG1703.json"
PAYLOAD = json.loads(FIXTURE.read_text())
STATION = "PUG1703"


def test_the_recorded_payload_parses_to_the_planners_samples():
    samples = currents.parse_currents(PAYLOAD, STATION)

    assert len(samples) == 48
    assert samples[0] == CurrentSample(time=datetime(2026, 11, 7, tzinfo=UTC), set_deg=168.0, drift_knots=2.74)
    assert samples[6] == CurrentSample(time=datetime(2026, 11, 7, 6, tzinfo=UTC), set_deg=347.0, drift_knots=0.63)
    assert samples[9] == CurrentSample(time=datetime(2026, 11, 7, 9, tzinfo=UTC), set_deg=347.0, drift_knots=3.89)
    assert samples[24] == CurrentSample(time=datetime(2026, 11, 8, tzinfo=UTC), set_deg=168.0, drift_knots=1.88)
    assert samples[-1] == CurrentSample(time=datetime(2026, 11, 8, 23, tzinfo=UTC), set_deg=347.0, drift_knots=0.65)


def test_the_sign_of_velocity_major_picks_the_published_flood_or_ebb_axis():
    samples = currents.parse_currents(PAYLOAD, STATION)
    records = PAYLOAD["current_predictions"]["cp"]

    assert [(sample.set_deg, sample.drift_knots) for sample in samples] == [
        (
            347.0 if float(record["Velocity_Major"]) >= 0 else 168.0,
            round(abs(float(record["Velocity_Major"])), 2),
        )
        for record in records
    ]


def test_the_hours_keep_the_payload_order():
    samples = currents.parse_currents(PAYLOAD, STATION)

    assert [sample.time for sample in samples] == sorted(sample.time for sample in samples)


def test_the_request_is_the_datagetter_query_the_planner_documents():
    params = currents.current_params(
        STATION, 17, date(2026, 11, 7), date(2026, 11, 8), application="sailboat_race_routing"
    )

    assert currents.COOPS_URL == "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter"
    assert params == {
        "product": "currents_predictions",
        "application": "sailboat_race_routing",
        "begin_date": "20261107",
        "end_date": "20261108",
        "station": "PUG1703",
        "time_zone": "gmt",
        "units": "english",
        "interval": 60,
        "bin": 17,
        "format": "json",
    }


def test_an_hour_without_a_complete_signed_vector_is_skipped():
    payload = {
        "current_predictions": {
            "cp": [
                {
                    "Velocity_Major": None,
                    "meanFloodDir": 1,
                    "meanEbbDir": 2,
                    "Time": "2026-11-07 00:00",
                },
                {
                    "Velocity_Major": "",
                    "meanFloodDir": 1,
                    "meanEbbDir": 2,
                    "Time": "2026-11-07 00:30",
                },
                {
                    "Velocity_Major": -1.5,
                    "meanFloodDir": 1,
                    "Time": "2026-11-07 00:45",
                },
                {
                    "Velocity_Major": 1.5,
                    "meanFloodDir": 10,
                    "meanEbbDir": 190,
                    "Time": "2026-11-07 01:00",
                },
            ]
        }
    }

    samples = currents.parse_currents(payload, STATION)

    assert samples == (CurrentSample(time=datetime(2026, 11, 7, 1, tzinfo=UTC), set_deg=10.0, drift_knots=1.5),)


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ([], "the current response is not an object"),
        ({}, "cp is not an object"),
        ({"current_predictions": {"cp": {}}}, "the current predictions for PUG1703 is not a list"),
        ({"current_predictions": {"cp": []}}, "the current response for PUG1703 has no usable hours"),
        (
            {"current_predictions": {"cp": [{"Velocity_Major": "x", "meanFloodDir": 1, "meanEbbDir": 2}]}},
            "not a number",
        ),
        (
            {"current_predictions": {"cp": [{"Velocity_Major": 1, "meanFloodDir": 1, "meanEbbDir": 2, "Time": 5}]}},
            "not text",
        ),
        (
            {
                "current_predictions": {
                    "cp": [
                        {
                            "Velocity_Major": 1,
                            "meanFloodDir": 1,
                            "meanEbbDir": 2,
                            "Time": "x",
                        }
                    ]
                }
            },
            "not a timestamp",
        ),
        ({"current_predictions": {"cp": [5]}}, "is not an object"),
    ],
)
def test_a_payload_that_is_not_one_is_refused_by_name(payload, message):
    with pytest.raises(ValueError, match=message):
        currents.parse_currents(payload, STATION)
