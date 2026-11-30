"""The client address a request really came from (SCRUM-270, SCRUM-298).

Behind the Cloud Run proxy every request arrives from the same peer, so `request.client.host` is
one address for every browser and any per-IP limit becomes a single shared bucket. `X-Forwarded-For`
names the real client, but it is a client-supplied header: trusting it unconditionally would let
anyone pick their own bucket by sending a different value.

Each proxy appends the address it saw to the end of the list, and Cloud Run appends the real client
last, so the trustworthy entry is counted from the right: everything in front of it is whatever the
caller chose to send and may be forged. Reading the left-most entry instead (`split(",")[0]`, what
this module did before SCRUM-298) would hand the caller its own bucket.
"""

import ipaddress

from starlette.requests import Request

from backend.app import config


def _valid(address: str) -> bool:
    """True when `address` is a literal IP, so a junk header cannot become a bucket key."""
    try:
        ipaddress.ip_address(address)
    except ValueError:
        return False
    return True


def client_ip(request: Request) -> str:
    """The address to key in-memory limits on.

    `X-Forwarded-For` is read from the right when a proxy is declared: `TRUSTED_PROXY_HOPS` names how
    many proxies append to the header (1 behind Cloud Run), and the entry that many from the end is
    the client the outermost one saw. A peer listed in `TRUSTED_PROXY_IPS` counts as that single
    proxy; with neither set the header is ignored and the peer address is used. A chain shorter than
    the declared hops, or a chosen entry that is not an IP, falls back to the peer rather than
    trusting anything the caller wrote.
    """
    peer = request.client.host if request.client else ""
    if not peer:
        return "unknown"
    hops = config.TRUSTED_PROXY_HOPS
    if hops <= 0:
        if peer not in config.TRUSTED_PROXY_IPS:
            return peer
        hops = 1
    entries = [part.strip() for part in request.headers.get("x-forwarded-for", "").split(",")]
    index = len(entries) - hops
    if index < 0:
        return peer
    candidate = entries[index]
    if not _valid(candidate):
        return peer
    return candidate
