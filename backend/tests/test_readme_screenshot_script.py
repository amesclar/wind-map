"""The README screenshot script stays wired to the running app and the gradient (SCRUM-504)."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "frontend" / "scripts" / "screenshot.mjs"
PACKAGE = ROOT / "frontend" / "package.json"
DOCS = ROOT / "docs" / "development.md"


def script() -> str:
    return SCRIPT.read_text(encoding="utf-8")


def test_npm_exposes_the_screenshot_command():
    package = json.loads(PACKAGE.read_text(encoding="utf-8"))
    assert package["scripts"]["screenshot"] == "node scripts/screenshot.mjs"
    assert SCRIPT.is_file()


def test_defaults_match_the_readme_image():
    text = script()
    assert "http://localhost:5005" in text
    assert "docs/screenshot.png" in text
    assert "width: 1600" in text
    assert "height: 814" in text


def test_presets_the_settings_the_image_needs():
    text = script()
    # The gradient is off by default (SCRUM-124), so a capture without this preset is the wrong image.
    assert "'wind_color_overlay_visible', 'true'" in text
    assert "api/weather/grid" in text


def test_stubs_geolocation_before_the_app_starts():
    # Startup would otherwise wait out its 4 s timeout before the Oak Harbor fallback (SCRUM-516).
    text = script()
    assert "navigator, 'geolocation'" in text
    assert "value: undefined" in text
    assert text.index("navigator, 'geolocation'") < text.index("page.goto")


def test_checks_the_container_and_names_the_rebuild():
    text = script()
    assert "/api/health" in text
    assert "rebuild-container.sh" in text


def test_documented_beside_the_e2e_suite():
    docs = DOCS.read_text(encoding="utf-8")
    assert "npm run screenshot" in docs
    assert "SCRUM-504" in docs
