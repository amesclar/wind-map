"""The shared 1 km land mask loader (SCRUM-263, shared since SCRUM-696)."""

import zlib

import pytest

from weather_core.providers import land


@pytest.fixture(autouse=True)
def _fresh_mask():
    land.reset_cache()
    yield
    land.reset_cache()


def test_the_index_is_row_major_from_the_north_west_corner():
    assert land.mask_index(90.0, -180.0) == 0
    assert land.mask_index(90.0, 180.0) == land.MASK_COLS - 1
    assert land.mask_index(-90.0, -180.0) == (land.MASK_ROWS - 1) * land.MASK_COLS
    assert land.mask_index(-90.0, 180.0) == land.MASK_BYTES * 8 - 1


def test_coordinates_at_the_edges_clamp_instead_of_raising():
    for latitude, longitude in ((95.0, -181.0), (-95.0, 181.0), (90.0, 180.0), (-90.0, -180.0)):
        index = land.mask_index(latitude, longitude)
        assert 0 <= index < land.MASK_BYTES * 8


def test_a_missing_asset_fails_open(tmp_path):
    path = tmp_path / "missing.bin.z"

    assert land.available(path) is False
    assert land.is_land(48.2083, -122.625, path) is False


def test_a_corrupt_asset_fails_open(tmp_path):
    path = tmp_path / "land_mask_1km.bin.z"
    path.write_bytes(b"not zlib")

    assert land.available(path) is False
    assert land.is_land(48.2083, -122.625, path) is False


def test_a_truncated_asset_fails_open(tmp_path):
    path = tmp_path / "land_mask_1km.bin.z"
    path.write_bytes(zlib.compress(b"\x00" * 1_000))

    assert land.available(path) is False
    assert land.is_land(48.2083, -122.625, path) is False


def test_a_full_size_mask_reads_its_bits_and_is_cached_by_path(tmp_path):
    """The size is the contract; one bit set stands in for a land cell."""
    raw = bytearray(land.MASK_BYTES)
    index = land.mask_index(0.0, 0.0)
    raw[index >> 3] = 1 << (index & 7)
    path = tmp_path / "land_mask_1km.bin.z"
    path.write_bytes(zlib.compress(bytes(raw), 1))

    assert land.available(path) is True
    assert land.is_land(0.0, 0.0, path) is True
    assert land.is_land(48.2083, -122.625, path) is False
    assert land.bits.cache_info().currsize == 1


@pytest.mark.asyncio
async def test_preload_reads_the_asset_off_the_request_path(tmp_path):
    path = tmp_path / "missing.bin.z"

    await land.preload(path)

    assert land.bits.cache_info().currsize == 1
