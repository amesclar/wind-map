"""Feedback API: file a tracker issue from an in-app feedback form.

    from feedback.api import build_router

    app.include_router(build_router())

Settings come from the environment; see README.md.
"""

from feedback.api.router import build_router

__all__ = ["build_router"]
