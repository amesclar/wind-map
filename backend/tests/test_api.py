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


def test_the_locations_route_is_read_only(client):
    # SCRUM-345 retired the delete and SCRUM-384 the create: the rows are still listed and the only
    # method on the path is GET. A POST depends on the build, like the DELETE below: 405 when the
    # SPA fallback answers the path (the real deployment) and 404 when no frontend is built.
    assert [loc["id"] for loc in client.get("/api/locations").json()] != []
    assert "/api/locations/{location_id}" not in client.app.openapi()["paths"]
    assert client.delete("/api/locations/1").status_code in {404, 405}
    assert client.post("/api/locations", json={"name": "A", "latitude": 10.0, "longitude": 20.0}).status_code in {
        404,
        405,
    }


def test_weather_for_unknown_location_is_404(client, open_meteo):
    assert client.get("/api/weather?location_id=9999").status_code == 404
    assert open_meteo.call_count == 0


# ---------------------------------------------------------------------------
# SCRUM-518: large responses are gzipped when the client asks for it
# ---------------------------------------------------------------------------


def test_a_large_api_response_is_compressed_for_a_client_that_asks(client, open_meteo):
    """A full 20 x 20 grid is 61 KB raw and 4.8 KB gzipped, so a phone on a weak link needs
    the compressed form; the decoded body is unchanged (SCRUM-518)."""
    from factories import grid_item

    open_meteo.respond_sequence(
        [grid_item()] * 150,  # the service fetches a view in chunks of 150 points
        [grid_item()] * 150,
        [grid_item()] * 100,
    )
    params = {
        "min_lat": 47.0,
        "max_lat": 49.0,
        "min_lon": -123.0,
        "max_lon": -121.0,
        "cols": 20,
        "rows": 20,
    }

    gzipped = client.get("/api/weather/grid", params=params, headers={"Accept-Encoding": "gzip"})
    plain = client.get("/api/weather/grid", params=params, headers={"Accept-Encoding": "identity"})

    assert gzipped.status_code == 200 and plain.status_code == 200
    assert gzipped.headers["content-encoding"] == "gzip"
    assert "content-encoding" not in plain.headers
    assert gzipped.json() == plain.json()  # the body is decoded unchanged


def test_a_small_response_is_left_uncompressed(client):
    # The health and config bodies are a few dozen bytes, so gzip would only add overhead.
    response = client.get("/api/health", headers={"Accept-Encoding": "gzip"})

    assert response.status_code == 200
    assert "content-encoding" not in response.headers


def test_every_response_carries_the_security_headers(client):
    # The public single-page app had none of these before SCRUM-272.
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
