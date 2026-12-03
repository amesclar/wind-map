"""The Playwright suite declares the browser permissions it relies on (SCRUM-516)."""

from pathlib import Path

CONFIG = Path(__file__).resolve().parents[2] / "frontend" / "playwright.config.ts"


def config() -> str:
    return CONFIG.read_text(encoding="utf-8")


def test_the_suite_grants_no_browser_permission():
    # The app asks for the startup position and the specs assert the Oak Harbor fallback, so the
    # denial is declared instead of left to Playwright's default.
    assert "permissions: []" in config()
    assert "grantPermissions" not in config()


def test_geolocation_is_never_granted():
    # A granted position would move the map off the fallback frame the specs expect.
    assert "'geolocation'" not in config()
