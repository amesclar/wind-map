"""API endpoint tests using FastAPI TestClient."""

from backend.app.config import parse_cors_origins


def test_health_check(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "version" in body  # SCRUM-91; exact value checked in test_version.py


def test_config(client):
    response = client.get("/api/config")
    assert response.status_code == 200
    assert "carto_api_key" in response.json()


def test_default_seeded_location(client):
    response = client.get("/api/locations")
    assert response.status_code == 200
    data = response.json()
    assert len(data) >= 1
    default_loc = data[0]
    assert "Oak Harbor" in default_loc["name"]
    assert abs(default_loc["latitude"] - 48.2939) < 0.01
    assert abs(default_loc["longitude"] - (-122.6064)) < 0.01


def test_create_location_and_list_it(client):
    # Add new location
    new_loc = {
        "name": "Seattle, WA",
        "latitude": 47.6062,
        "longitude": -122.3321,
        "admin1": "Washington",
        "country": "United States",
    }
    create_resp = client.post("/api/locations", json=new_loc)
    assert create_resp.status_code == 201
    created_data = create_resp.json()
    assert created_data["name"] == "Seattle, WA"
    loc_id = created_data["id"]

    # Verify present in list
    list_resp = client.get("/api/locations")
    ids = [loc["id"] for loc in list_resp.json()]
    assert loc_id in ids


def test_weather_models_list(client):
    resp = client.get("/api/weather/models")
    assert resp.status_code == 200
    models = resp.json()
    model_ids = [m["id"] for m in models]
    assert "best_match" in model_ids
    assert "ecmwf_ifs" in model_ids
    assert "ecmwf_ifs04" not in model_ids
    assert "ecmwf_aifs025_single" in model_ids
    assert "gfs_seamless" in model_ids
    assert "gem_seamless" in model_ids
    assert "icon_seamless" in model_ids
    ecmwf = next(m for m in models if m["id"] == "ecmwf_ifs")
    assert ecmwf["name"] == "ECMWF IFS HRES 9 km"
    assert ecmwf["horizon_hours"] == 360
    aifs = next(m for m in models if m["id"] == "ecmwf_aifs025_single")
    assert aifs["name"] == "ECMWF AIFS (AI)"
    assert aifs["horizon_hours"] == 360
    assert aifs["update_hours"] == 6
    gem = next(m for m in models if m["id"] == "gem_seamless")
    assert gem["name"] == "CMC GEM Seamless"
    assert gem["horizon_hours"] == 240
    assert gem["update_hours"] == 6


def test_aifs_model_is_accepted_and_forwarded(client, open_meteo):
    """AIFS is a real Open-Meteo model id, not a display-only entry (SCRUM-227)."""
    from factories import grid_item, grid_payload

    open_meteo.respond(grid_payload(*[grid_item(), grid_item(), grid_item(), grid_item()]))
    resp = client.get(
        "/api/weather/grid",
        params={
            "min_lat": 47.0,
            "max_lat": 49.0,
            "min_lon": -123.0,
            "max_lon": -121.0,
            "cols": 2,
            "rows": 2,
            "model": "ecmwf_aifs025_single",
        },
    )

    assert resp.status_code == 200
    assert open_meteo.last_params.get("models") == "ecmwf_aifs025_single"


def test_retired_ecmwf_model_id_is_answered_as_ecmwf_ifs(client, open_meteo):
    """A cached frontend may still ask for the retired id (SCRUM-226)."""
    from factories import grid_item, grid_payload

    open_meteo.respond(grid_payload(*[grid_item()] * 4))
    resp = client.get(
        "/api/weather/grid",
        params={
            "min_lat": 47.0,
            "max_lat": 49.0,
            "min_lon": -123.0,
            "max_lon": -121.0,
            "cols": 2,
            "rows": 2,
            "model": "ecmwf_ifs04",
        },
    )

    assert resp.status_code == 200
    assert open_meteo.last_params.get("models") == "ecmwf_ifs"


# ---------------------------------------------------------------------------
# SCRUM-92 phase 1: CORS is off unless CORS_ORIGINS is set
# ---------------------------------------------------------------------------


def test_parse_cors_origins():
    assert parse_cors_origins(None) == []
    assert parse_cors_origins("") == []
    assert parse_cors_origins(" http://a:5173 , ,http://b ") == ["http://a:5173", "http://b"]


def test_cross_origin_requests_get_no_cors_headers_by_default(client):
    resp = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert resp.status_code == 200
    assert "access-control-allow-origin" not in resp.headers
    assert "access-control-allow-credentials" not in resp.headers


# ---------------------------------------------------------------------------
# SCRUM-92 phase 3: locations repository behaviour
# ---------------------------------------------------------------------------


def test_deleting_a_location_is_no_longer_offered(client):
    # SCRUM-345 retired the write: the row is still listed and no DELETE route serves it. The answer
    # to the request itself depends on the build: with a frontend present it falls through to the SPA
    # path (405), and without one there is no matching path at all (404).
    assert [loc["id"] for loc in client.get("/api/locations").json()] != []
    assert "/api/locations/{location_id}" not in client.app.openapi()["paths"]
    assert client.delete("/api/locations/1").status_code in {404, 405}


def test_nearby_location_returns_the_existing_one(client):
    first = client.post("/api/locations", json={"name": "A", "latitude": 10.0, "longitude": 20.0}).json()
    near = client.post("/api/locations", json={"name": "B", "latitude": 10.004, "longitude": 20.004}).json()
    far = client.post("/api/locations", json={"name": "C", "latitude": 10.01, "longitude": 20.0}).json()
    assert near["id"] == first["id"] and near["name"] == "A"
    assert far["id"] != first["id"]


def test_weather_for_unknown_location_is_404(client, open_meteo):
    assert client.get("/api/weather?location_id=9999").status_code == 404
    assert open_meteo.call_count == 0


def test_every_response_carries_the_security_headers(client):
    # A single-page app behind one shared password had none of these (SCRUM-272).
    response = client.get("/api/health")

    assert response.headers["x-content-type-options"] == "nosniff"
    # The OSM tile policy requires a Referer from web pages and forbids `same-origin` (SCRUM-288).
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert response.headers["x-frame-options"] == "DENY"
    # Cloud Run serves HTTPS and the app is the last hop, so it can send HSTS itself (SCRUM-360).
    assert response.headers["strict-transport-security"] == "max-age=63072000; includeSubDomains"
    # Geolocation is the only browser feature the app asks for; everything else is refused.
    assert response.headers["permissions-policy"] == "geolocation=(self), camera=(), microphone=()"
    policy = response.headers["content-security-policy"]
    assert "default-src 'self'" in policy
    assert "frame-ancestors 'none'" in policy
    assert "object-src 'none'" in policy
    # The inline-style concession is load-bearing for Leaflet and the Vite build (SCRUM-360).
    assert "style-src 'self' 'unsafe-inline'" in policy
