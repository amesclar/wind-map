"""The 1 km GLOBE land mask, with the asset supplied by the application (SCRUM-263, SCRUM-696).

The Marine wave models answer a request near the coast with their nearest sea cell, and that cell
can sit on a narrow island. The mask is GLOBE, the NOAA/NCEI Global Land One-km Base Elevation
land/sea grid (v1.0): 21,600 x 43,200 cells of 0.008333°, about 1 km at the equator. The packed
asset is one bit per cell (1 = land), row-major from 90 N / 180 W, low bit first, zlib level 9.

The asset is the application's: wind-map ships it at `backend/app/data/land_mask_1km.bin.z` and
passes that path. Keeping the 1.3 MB binary out of the package means a consumer that does not
need the mask does not download it. A missing or unreadable asset fails open — no cell is called
land — and logs once, so the wave layer keeps working.

GLOBE is not subject to U.S. copyright and NOAA/NCEI asks for the citation
doi:10.7289/V52R3PMS.
"""

import asyncio
import logging
import math
import zlib
from functools import lru_cache
from pathlib import Path

logger = logging.getLogger(__name__)

MASK_ROWS = 21_600
MASK_COLS = 43_200
MASK_LAT_TOP = 90.0
MASK_LON_LEFT = -180.0
MASK_CELL_DEG = 180.0 / MASK_ROWS  # 0.008333°
MASK_BYTES = MASK_ROWS * MASK_COLS // 8  # 116,640,000


def mask_index(latitude: float, longitude: float) -> int:
    """The bit position of the cell containing a point, clamped at the poles and the date line."""
    row = min(MASK_ROWS - 1, max(0, math.floor((MASK_LAT_TOP - latitude) / MASK_CELL_DEG)))
    col = min(MASK_COLS - 1, max(0, math.floor((longitude - MASK_LON_LEFT) / MASK_CELL_DEG)))
    return row * MASK_COLS + col


@lru_cache(maxsize=8)
def bits(path: Path) -> bytes | None:
    """The unpacked mask at `path`, or None when it cannot be read (the mask then fails open)."""
    try:
        raw = zlib.decompress(path.read_bytes())
    except (OSError, zlib.error) as exc:
        logger.warning("Land mask %s unavailable (%s); wave cells will not be checked for land", path, exc)
        return None
    if len(raw) != MASK_BYTES:
        logger.warning(
            "Land mask %s holds %d bytes, expected %d; wave cells will not be checked for land",
            path,
            len(raw),
            MASK_BYTES,
        )
        return None
    return raw


async def preload(path: Path) -> None:
    """Inflate the mask at startup, off the event loop.

    `is_land` would otherwise inflate 116 MB synchronously on the first wave request, inside an
    `async def` that calls it per cell, blocking every other request while the asset decompresses.
    """
    await asyncio.to_thread(bits, path)


def available(path: Path) -> bool:
    """True when the mask is loaded and readable; a corrupt or missing asset reports False."""
    return bits(path) is not None


def is_land(latitude: float, longitude: float, path: Path) -> bool:
    """True when the 1 km cell containing the point is land; False when the mask is unavailable."""
    mask = bits(path)
    if mask is None:
        return False
    index = mask_index(latitude, longitude)
    return bool((mask[index >> 3] >> (index & 7)) & 1)


def reset_cache() -> None:
    """Drop every unpacked mask; the tests use it to load another asset, production rarely needs it."""
    bits.cache_clear()
