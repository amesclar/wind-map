"""The project documentation must keep up with the code (SCRUM-341).

The README review in SCRUM-340 found a phantom `docker-compose.yml`, two of nine scripts and four
undocumented routes, all of which had passed CI because nothing read the docs. These tests are the
guard: they fail when the code map, the layout map, the REST API table or the requirements section list
drift from the code they describe, when a model's horizon or a release note goes missing, and when
a link in `README.md` or `docs/` points at nothing (SCRUM-362).
"""

import re
from pathlib import Path

from backend.app import config
from backend.app.main import app

ROOT = Path(__file__).resolve().parents[2]
README = ROOT / "README.md"
DOCS = ROOT / "docs"
FEATURES = DOCS / "features.md"
REQUIREMENTS = DOCS / "product-requirements.md"
CODE_MAP = DOCS / "code-map.md"
# The README is the front page; detail belongs in docs/ (SCRUM-362).
README_LIMIT_BYTES = 15_000
# The documentation shape lives in the rules' local layer, not in the core (SCRUM-421).
DOCUMENTATION_PROSE = ROOT / ".rules" / "prose" / "documentation.md"
DOCUMENTATION_RULE = ROOT / ".rules" / "local" / "documentation.md"

# What the product is made of: every module here belongs in docs/code-map.md, not on the front page
# (SCRUM-835: the README tree was 112 of 179 lines and the page sat at 14,499 of 15,000 bytes).
MODULE_GLOBS = (
    "backend/app/*.py",
    "backend/app/routers/*.py",
    "backend/app/services/*.py",
    "frontend/src/components/*.ts",
    "frontend/src/components/*.tsx",
    "frontend/src/hooks/*.ts",
    "frontend/src/utils/*.ts",
    "frontend/src/api/*.ts",
)
NOT_A_MODULE = {"__init__", "vite-env.d"}

# The single-page-app fallback: it serves index.html for client routes, so nobody calls it by name.
UNDOCUMENTED_PATHS = {"/{full_path}"}
# FastAPI serves these itself and keeps them out of its schema, so the table may name them.
FRAMEWORK_PATHS = {"/docs", "/redoc", "/openapi.json"}

PARAMETER = re.compile(r"\{[^}]*\}")
TABLE_ROW = re.compile(r"^\| `(GET|POST|DELETE)`\s*\|\s*`([^`]+)`", re.MULTILINE)
TOP_LEVEL_TREE_ROW = re.compile(r"^(?:├|└)── (\S+)", re.MULTILINE)
HEADING = re.compile(r"^# (.+)$", re.MULTILINE)
# SCRUM-361: the feature guide states each model's horizon once, in the forecast-time bullet.
HORIZON = re.compile(r"(?P<days>[\d.]+)(?: days)? for (?P<name>[^,)]+)")
FORECAST_TIME_BULLET = "- **Forecast-time data:**"
RELEASE_NOTE_HEADING = re.compile(r"^# Release Notes - v(?P<version>[\d.]+)$", re.MULTILINE)

# Config is the source of truth for the model table; the README names each model in its own words.
# Map the ids to those short names so a model added or retuned in config.py alone fails here.
MODEL_SHORT_NAMES = {
    "best_match": "Open-Meteo Best Match",
    "ecmwf_ifs": "ECMWF IFS",
    "ecmwf_aifs025_single": "ECMWF AIFS",
    "gfs_seamless": "NOAA GFS",
    "ncep_rrfs_north_america": "NOAA RRFS",
    "gem_seamless": "CMC GEM",
    "icon_seamless": "DWD ICON",
    "nws_ndfd": "NOAA NWS NDFD",
}
TICKET_SUFFIX = re.compile(r"\s*\(SCRUM-[^)]*\)$")
BACKTICKED = re.compile(r"`([^`]+)`")


def readme() -> str:
    return README.read_text(encoding="utf-8")


def normalise(path: str) -> str:
    """A route with its parameter names and query removed, so `{id}` matches `{location_id}`."""
    return PARAMETER.sub("{}", path.split("?", 1)[0]).rstrip("/")


def layout_tree() -> str:
    """The fenced tree under `## Layout`, which is where the README draws paths now."""
    text = readme()
    start = text.index("## Layout")
    return text[start:].split("```", 2)[1]


def test_every_production_module_is_in_the_code_map():
    text = CODE_MAP.read_text(encoding="utf-8")
    missing = sorted(
        str(path.relative_to(ROOT))
        for pattern in MODULE_GLOBS
        for path in ROOT.glob(pattern)
        if not path.name.endswith((".test.ts", ".test.tsx")) and path.stem not in NOT_A_MODULE and path.stem not in text
    )
    assert missing == [], f"Name these in docs/code-map.md: {missing}"


def layout_tree_entries() -> list[str]:
    """Every top-level file or directory the README's layout tree draws."""
    return [entry.rstrip("/") for entry in TOP_LEVEL_TREE_ROW.findall(layout_tree())]


def test_layout_lists_only_paths_that_exist():
    entries = layout_tree_entries()
    assert entries, "the README layout map lists no top-level entries"
    missing = sorted(entry for entry in entries if not (ROOT / entry).exists())
    assert missing == [], f"The README layout map lists paths that are not in the repo: {missing}"


def rest_table_rows() -> list[tuple[str, str]]:
    """The `(method, path)` cells of the README's REST API table."""
    return TABLE_ROW.findall(readme())


def test_every_api_route_is_in_the_rest_table():
    documented = {normalise(path) for _, path in rest_table_rows()}
    missing = sorted(
        path for path in app.openapi()["paths"] if path not in UNDOCUMENTED_PATHS and normalise(path) not in documented
    )
    assert missing == [], f"Add these to the README's REST API table: {missing}"


def test_the_rest_table_names_only_routes_the_app_serves():
    served = {normalise(path) for path in app.openapi()["paths"]} | FRAMEWORK_PATHS
    rows = rest_table_rows()
    assert rows, "the README's REST API table has no rows"
    unknown = sorted({path for _, path in rows if normalise(path) not in served})
    assert unknown == [], f"The README documents routes the app does not serve: {unknown}"


def test_every_requirements_section_is_named_in_the_documentation_rule():
    # The list of section titles is reference data, so it sits in the prose half of the same layer and
    # renders into the same page; both halves are the documentation rule.
    rule = DOCUMENTATION_RULE.read_text(encoding="utf-8") + DOCUMENTATION_PROSE.read_text(encoding="utf-8")
    headings = [
        TICKET_SUFFIX.sub("", heading).strip() for heading in HEADING.findall(REQUIREMENTS.read_text(encoding="utf-8"))
    ]
    assert headings, "requirements.md has no top-level `# ` sections"
    missing = [heading for heading in headings if f"`{heading}`" not in rule]
    assert missing == [], (
        f"Add these to the section list in .rules/local/documentation.md or .rules/prose/documentation.md: {missing}"
    )


def forecast_time_bullet() -> str:
    """The feature-guide bullet that states every model's horizon (SCRUM-361)."""
    for line in FEATURES.read_text(encoding="utf-8").splitlines():
        if line.startswith(FORECAST_TIME_BULLET):
            return line
    raise AssertionError(f"the README has no {FORECAST_TIME_BULLET!r} bullet")


def documented_horizons() -> dict[str, float]:
    """`model short name -> days` from that bullet, e.g. `ECMWF IFS -> 15`."""
    return {name.strip(): float(days) for days, name in HORIZON.findall(forecast_time_bullet())}


def test_the_feature_guide_names_every_selectable_model():
    """A model added to AVAILABLE_MODELS must be named for the reader, not only in config.py."""
    text = FEATURES.read_text(encoding="utf-8")
    missing = [model["name"] for model in config.AVAILABLE_MODELS if model["name"] not in text]
    assert missing == [], f"Name these models in docs/features.md: {missing}"


def test_every_model_horizon_in_the_feature_guide_matches_the_config():
    """Config is the source of truth, so a retuned horizon must not leave the guide stale."""
    horizons = documented_horizons()
    assert horizons, "the forecast-time bullet states no model horizons"

    mismatched: dict[str, dict[str, float | None]] = {}
    for model in config.AVAILABLE_MODELS:
        short = MODEL_SHORT_NAMES.get(model["id"])
        assert short, f"Add {model['id']} to MODEL_SHORT_NAMES and to the feature guide's horizon sentence"
        expected = config.MODEL_METADATA[model["id"]]["horizon_hours"] / 24
        documented = horizons.get(short)
        if documented is None or abs(documented - expected) > 1e-9:
            mismatched[model["id"]] = {"documented_days": documented, "config_days": expected}
    assert mismatched == {}, f"The feature guide's horizons disagree with config.MODEL_METADATA: {mismatched}"


def test_the_release_note_for_version_exists_and_names_it():
    """A version bump without its notes used to pass CI; the notes are part of the release."""
    version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
    note = ROOT / "release-notes" / f"{version.replace('.', '-')}.md"
    assert note.exists(), f"Add {note.relative_to(ROOT)} for VERSION {version}"

    match = RELEASE_NOTE_HEADING.search(note.read_text(encoding="utf-8"))
    assert match, f"{note.name} has no '# Release Notes - v{version}' heading"
    assert match.group("version") == version


LINK = re.compile(r"\]\((?P<target>[^)\s]+)\)")
EXTERNAL_LINK = ("http://", "https://", "#", "mailto:")


def documentation() -> list[Path]:
    """The README and every page in docs/, whose links must resolve (SCRUM-362)."""
    return [README, *sorted(DOCS.glob("*.md"))]


def test_every_relative_document_link_resolves():
    broken = []
    for document in documentation():
        for target in LINK.findall(document.read_text(encoding="utf-8")):
            if target.startswith(EXTERNAL_LINK):
                continue
            if not (document.parent / target.split("#", 1)[0]).exists():
                broken.append(f"{document.relative_to(ROOT)} -> {target}")
    assert broken == [], f"Fix these links: {broken}"


def test_the_docs_index_links_every_page():
    index = (DOCS / "README.md").read_text(encoding="utf-8")
    missing = [
        page.name for page in sorted(DOCS.glob("*.md")) if page.name != "README.md" and f"]({page.name})" not in index
    ]
    assert missing == [], f"Add these to docs/README.md: {missing}"


def test_the_readme_stays_a_front_page():
    size = len(readme().encode("utf-8"))
    assert size < README_LIMIT_BYTES, (
        f"The README is {size} bytes; move the detail into docs/ (limit {README_LIMIT_BYTES})"
    )
