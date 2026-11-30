"""Client address resolution behind a proxy (SCRUM-270, SCRUM-298)."""

import pytest
from starlette.requests import Request

from backend.app import config
from backend.app.net import client_ip


def make_request(peer: str, forwarded: str | None = None) -> Request:
    headers = [] if forwarded is None else [(b"x-forwarded-for", forwarded.encode())]
    return Request({"type": "http", "method": "GET", "path": "/", "client": (peer, 4321), "headers": headers})


def trust(monkeypatch, hops: int = 0, proxies: frozenset[str] = frozenset()) -> None:
    monkeypatch.setattr(config, "TRUSTED_PROXY_HOPS", hops)
    monkeypatch.setattr(config, "TRUSTED_PROXY_IPS", proxies)


def test_the_peer_is_used_when_no_proxy_is_declared(monkeypatch):
    # Believing the header by default would let any caller choose its own rate-limit bucket.
    trust(monkeypatch)

    assert client_ip(make_request("203.0.113.7", "1.2.3.4, 198.51.100.1")) == "203.0.113.7"


def test_one_hop_takes_the_entry_the_proxy_appended_not_the_callers(monkeypatch):
    # Cloud Run appends the real client last, so a caller's own entry stays in front of it.
    trust(monkeypatch, hops=1)

    assert client_ip(make_request("10.8.0.2", "1.2.3.4, 198.51.100.1")) == "198.51.100.1"


def test_two_hops_skip_both_appended_entries(monkeypatch):
    # A second proxy in front of Cloud Run appends its own address after the client's.
    trust(monkeypatch, hops=2)

    assert client_ip(make_request("10.8.0.2", "1.2.3.4, 198.51.100.1, 10.0.0.9")) == "198.51.100.1"


def test_a_named_proxy_counts_as_one_hop(monkeypatch):
    trust(monkeypatch, proxies=frozenset({"10.8.0.2"}))

    assert client_ip(make_request("10.8.0.2", "1.2.3.4, 198.51.100.1")) == "198.51.100.1"


def test_a_peer_outside_a_named_proxy_list_uses_its_own_address(monkeypatch):
    trust(monkeypatch, proxies=frozenset({"10.8.0.2"}))

    assert client_ip(make_request("203.0.113.7", "198.51.100.1")) == "203.0.113.7"


def test_two_clients_behind_the_proxy_get_independent_addresses(monkeypatch):
    trust(monkeypatch, hops=1)

    first = client_ip(make_request("10.8.0.2", "198.51.100.1"))
    second = client_ip(make_request("10.8.0.2", "198.51.100.2"))

    assert first != second


@pytest.mark.parametrize("forwarded", ["", "not-an-ip", "198.51.100.1, not-an-ip", ","])
def test_a_malformed_chain_falls_back_to_the_peer(monkeypatch, forwarded):
    trust(monkeypatch, hops=1)

    assert client_ip(make_request("10.8.0.2", forwarded)) == "10.8.0.2"


def test_a_chain_shorter_than_the_declared_hops_falls_back_to_the_peer(monkeypatch):
    trust(monkeypatch, hops=2)

    assert client_ip(make_request("10.8.0.2", "198.51.100.1")) == "10.8.0.2"


def test_a_request_without_a_peer_is_unknown(monkeypatch):
    trust(monkeypatch)

    request = Request({"type": "http", "method": "GET", "path": "/", "headers": []})

    assert client_ip(request) == "unknown"


@pytest.mark.parametrize(("raw", "expected"), [("", 0), ("abc", 0), ("-3", 0), ("0", 0), ("2", 2)])
def test_trusted_proxy_hops_setting_falls_back_to_zero(monkeypatch, raw, expected):
    monkeypatch.setenv("TRUSTED_PROXY_HOPS", raw)

    assert config._non_negative_int("TRUSTED_PROXY_HOPS", 0) == expected
