"""Locations API router: the saved rows, read-only since SCRUM-384.

Nothing in the app writes a location. The search box and the startup position are lookup-only
(SCRUM-344), and the retired list (SCRUM-345) removed the delete action, so `POST` was the last
writer and it had no caller outside its own tests. The rows are the ones seeded at startup plus
anything an earlier version saved; a new marker is a direct SQL insert.
"""

from fastapi import APIRouter

from backend.app import locations_repo
from backend.app.models import LocationResponse

router = APIRouter(prefix="/api/locations", tags=["locations"])


@router.get("", response_model=list[LocationResponse])
def list_locations() -> list[LocationResponse]:
    return locations_repo.list_locations()
