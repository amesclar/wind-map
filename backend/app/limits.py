"""Numeric limits for the map layers: grid size, chunking and the marine horizons.

These are not environment settings (SCRUM-367): they describe what the upstream APIs accept and
what the app is willing to ask for, so they live together instead of inside the settings module.
`config.py` re-exports them.
"""

# Cache keys round coordinates to 2 decimals (~1.1 km), for point and grid caches.
COORD_CACHE_PRECISION = 2

# Wind grid limits (per axis) to prevent runaway requests. Open-Meteo charges one call per point
# against 600 per minute (SCRUM-194), so 20 x 20 = 400 points leaves 200 for a pan inside the same
# window; the previous 30 x 30 = 900 could never fit and always ended in a quota 503.
GRID_MAX_DIM = 20

# Open-Meteo answers 414 Request-URI Too Large to a URL holding hundreds of coordinates (SCRUM-192),
# so a view is fetched in chunks of at most this many points (~3.3 KB per request).
GRID_REQUEST_MAX_POINTS = 150

# Ocean currents (SCRUM-96): MeteoFrance SMOC via Open-Meteo Marine covers 10 days hourly,
# which is the layer's horizon regardless of the selected weather model.
CURRENT_HORIZON_HOURS = 240

# Ocean waves (SCRUM-233): the Marine API's wave fields cover the same 10 days hourly, again
# independent of the selected weather model. An inland request is snapped to the nearest sea
# cell, so a value farther than half the grid spacing from the requested point is treated as
# no waves; a single point has no spacing, so it uses a fixed tolerance. The floor keeps a very
# fine grid from discarding coastal cells that the coarse wave models legitimately answer with.
WAVES_HORIZON_HOURS = 240
WAVES_POINT_LAND_TOLERANCE_KM = 5.0
WAVES_MIN_LAND_TOLERANCE_KM = 3.0

# A new location within this many degrees (~500 m) of a saved one is treated as the same.
DUPLICATE_LOCATION_RADIUS_DEG = 0.005
