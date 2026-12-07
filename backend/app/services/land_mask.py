"""1 km land mask for wave model cells (SCRUM-263), loaded by weather-core (SCRUM-696).

The Marine wave models answer a request near the coast with their nearest sea cell, and that cell
can sit on a narrow island: the Whidbey Island spike returned 29 of 56 nodes on land, including
cells the models call "sea" because their own mask is about 8 km wide. Distance cannot separate the
two cases — a cell borrowed from across an island and a cell that legitimately covers a coastal
node are both a few kilometres away — so the cell itself is tested for land.

The mask is GLOBE, the NOAA/NCEI Global Land One-km Base Elevation land/sea grid (v1.0): 21,600 x
43,200 cells of 0.008333°, about 1 km at the equator. It ships as the derived asset
`backend/app/data/land_mask_1km.bin.z`:

- one bit per cell, 1 = land, row-major from 90 N / 180 W, bits filled from the low bit of each
  byte (numpy's `packbits(..., bitorder="little")`), compressed with zlib level 9;
- `scripts/build-land-mask.py` rebuilds it from the `global-land-mask` package, which is a build
  dependency only: at runtime this module needs the standard library alone;
- 1,282,678 bytes on disk, 116,640,000 bytes decompressed: the process that inflates it peaks at
  123.4 MB RSS (measured 2026-11-26), against roughly 935 MB for loading the package's
  21600 x 43200 boolean array at runtime. `preload()` inflates it once at startup, off the event
  loop (SCRUM-273), so no request pays for it.

The loader and the fail-open rule live in `weather_core.providers.land` (SCRUM-696); this module
keeps only the asset path and the same public surface the app and its tests use. GLOBE is not
subject to U.S. copyright and NOAA/NCEI asks for the citation doi:10.7289/V52R3PMS.
"""

import asyncio
from functools import lru_cache
from pathlib import Path

from weather_core.providers import land

MASK_PATH = Path(__file__).resolve().parents[1] / "data" / "land_mask_1km.bin.z"
MASK_ROWS = land.MASK_ROWS
MASK_COLS = land.MASK_COLS
MASK_LAT_TOP = land.MASK_LAT_TOP
MASK_LON_LEFT = land.MASK_LON_LEFT
MASK_CELL_DEG = land.MASK_CELL_DEG
MASK_BYTES = land.MASK_BYTES


@lru_cache(maxsize=1)
def _bits() -> bytes | None:
    """The unpacked mask for this app's asset, or None when it cannot be read."""
    return land.bits(MASK_PATH)


async def preload() -> None:
    """Inflate the mask at startup, off the event loop (SCRUM-273)."""
    await asyncio.to_thread(_bits)


def available() -> bool:
    """True when the mask is loaded and readable (SCRUM-350)."""
    return _bits() is not None


def is_land(latitude: float, longitude: float) -> bool:
    """True when the 1 km cell containing the point is land; False when the mask is unavailable."""
    mask = _bits()
    if mask is None:
        return False
    index = land.mask_index(latitude, longitude)
    return bool((mask[index >> 3] >> (index & 7)) & 1)


def reset_cache() -> None:
    """Drop the unpacked mask; the tests use it to load another asset, production never needs it."""
    _bits.cache_clear()
    land.reset_cache()
