"""The public share page stays outside the app and keeps its link-preview tags (SCRUM-382).

A texted link used to preview as a bare URL instead of a card. The page that fixes that is static
HTML in `share/`, published by GitHub Pages; the app never serves it, and these tests keep it that
way as well as catching a hand-edited page that loses the tags messengers read.
"""

import struct
from html.parser import HTMLParser
from pathlib import Path

import pytest

from backend.app import config
from backend.app.main import app

ROOT = Path(__file__).resolve().parents[2]
SHARE = ROOT / "share"
PAGES_URL = "https://amesclar.github.io/wind-map/share/"
APP_URL = "https://wind-map.cloud.run/"
PREVIEW_LIMIT_BYTES = 300_000


class _Meta(HTMLParser):
    """Collect `<meta>` tags and `<a href>` values from the page."""

    def __init__(self) -> None:
        super().__init__()
        self.meta: dict[str, str] = {}
        self.links: list[str] = []
        self.scripts = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = {name: value or "" for name, value in attrs}
        if tag == "meta":
            key = values.get("property") or values.get("name")
            if key:
                self.meta[key] = values.get("content", "")
        elif tag == "a":
            self.links.append(values.get("href", ""))
        elif tag == "script":
            self.scripts += 1


@pytest.fixture(scope="module")
def page() -> _Meta:
    parser = _Meta()
    parser.feed((SHARE / "index.html").read_text(encoding="utf-8"))
    return parser


def test_the_app_never_serves_the_share_page():
    """The page belongs to GitHub Pages; the app's build and routes must not carry it (SCRUM-514)."""
    # `/share` falls through to the SPA shell like any client-side route, so what matters is that
    # the build has no share page to serve and no route names one.
    assert not (config.STATIC_DIR / "share").exists()
    # Included routers carry no `path` of their own; the app's own routes and the catch-all do.
    assert not any(getattr(route, "path", "").startswith("/share") for route in app.routes)


def test_the_page_carries_the_preview_tags_messengers_read(page):
    assert page.meta["og:title"].startswith("Wind Map")
    assert page.meta["og:description"]
    assert page.meta["og:type"] == "website"
    assert page.meta["twitter:card"] == "summary_large_image"
    assert page.meta["robots"] == "noindex, nofollow"
    assert page.meta["og:url"] == PAGES_URL
    # An absolute image URL, or the crawler has nothing to show.
    assert page.meta["og:image"] == f"{PAGES_URL}preview.png"
    assert page.meta["og:image:width"] == "1200"
    assert page.meta["og:image:height"] == "630"
    assert page.meta["og:image:alt"]


def test_the_page_does_not_repeat_the_card_or_claim_it_is_for_navigation():
    html = (SHARE / "index.html").read_text(encoding="utf-8")

    # The card is the message; a second visible title and lede above it was SCRUM-386.
    assert html.count("<h1") == 1
    assert 'class="visually-hidden"' in html
    # The maps carry a Not for navigation notice everywhere else, so the page must say it too.
    assert "Not for navigation" in html
    assert "navigate by" not in html.lower()


def test_the_app_link_lives_in_one_place(page):
    assert page.links.count(APP_URL) == 1
    assert page.scripts == 0


def test_the_preview_image_is_a_1200x630_png_under_the_messenger_limit():
    image = (SHARE / "preview.png").read_bytes()

    assert image[:8] == b"\x89PNG\r\n\x1a\n"
    width, height = struct.unpack(">II", image[16:24])
    assert (width, height) == (1200, 630)
    assert len(image) < PREVIEW_LIMIT_BYTES


def test_pages_publishes_only_the_share_directory_under_its_own_path():
    # Uploading share/ as the artifact root would serve the page at /wind-map/ while its own
    # og:url and og:image name /share/, which is the defect this guard exists for.
    workflow = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")

    assert "cp -r share _site/share" in workflow
    assert "path: _site" in workflow
    assert "path: share" not in workflow
    assert "deploy-pages" in workflow
