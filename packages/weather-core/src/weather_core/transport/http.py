"""One pooled httpx client per event loop (SCRUM-174, shared since SCRUM-692).

Creating a client per request threw away the connection pool, so every grid pan paid a new TCP +
TLS handshake; with the process-wide loop in a container a single client is reused for every
upstream call.
"""

import asyncio
import weakref

import httpx

_CLIENTS: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, httpx.AsyncClient] = weakref.WeakKeyDictionary()


def client() -> httpx.AsyncClient:
    """The shared client for the running loop, created on first use."""
    loop = asyncio.get_running_loop()
    shared = _CLIENTS.get(loop)
    if shared is None:
        shared = httpx.AsyncClient()
        _CLIENTS[loop] = shared
    return shared


def shared_client() -> httpx.AsyncClient:
    """The pooled client, for a caller that needs its own headers or timeout (SCRUM-285).

    The pool is keyed by loop, so this is the same object `get_json` uses and `close_client` closes
    at shutdown.
    """
    return client()


async def close_client() -> None:
    """Close the shared client for the running loop (app shutdown). Safe to call twice."""
    shared = _CLIENTS.pop(asyncio.get_running_loop(), None)
    if shared is not None:
        await shared.aclose()
