"""The shared retry policy (SCRUM-359): budget, statuses, waits, logging and the caller's hooks."""

import logging

import httpx
import pytest

from backend.app.services import upstream

URL = "https://upstream.example/v1/data"
REQUEST = httpx.Request("GET", URL)


def response(status: int, *, headers: dict[str, str] | None = None, body: bytes | None = None) -> httpx.Response:
    return httpx.Response(status, headers=headers, content=body, request=REQUEST)


def sender(*responses: httpx.Response | Exception):
    """A `send` that hands out the given replies in order and records how often it was called."""

    class Send:
        def __init__(self) -> None:
            self.calls = 0

        async def __call__(self) -> httpx.Response:
            item = responses[self.calls]
            self.calls += 1
            if isinstance(item, Exception):
                raise item
            return item

    return Send()


def policy(attempts: int = 3) -> upstream.RetryPolicy:
    return upstream.RetryPolicy(attempts=attempts)


def no_wait(_response: httpx.Response, _attempt: int) -> float:
    return 0.0


@pytest.mark.asyncio
async def test_a_retryable_status_is_retried_until_the_body_arrives():
    send = sender(response(503), response(502), response(200, body=b'{"ok": true}'))

    body = await upstream.fetch_json(send, policy=policy(), service="Test", delay=no_wait)

    assert body == {"ok": True}
    assert send.calls == 3


@pytest.mark.asyncio
async def test_the_attempt_budget_is_bounded():
    send = sender(*[response(503) for _ in range(5)])

    with pytest.raises(httpx.HTTPStatusError):
        await upstream.fetch_json(send, policy=policy(attempts=2), service="Test", delay=no_wait)

    assert send.calls == 2


@pytest.mark.asyncio
async def test_a_4xx_is_not_retried():
    """A wrong request stays wrong: one attempt, and the status error the caller already handles."""
    send = sender(response(400), response(200))

    with pytest.raises(httpx.HTTPStatusError):
        await upstream.fetch_json(send, policy=policy(), service="Test", delay=no_wait)

    assert send.calls == 1


@pytest.mark.asyncio
async def test_translate_runs_only_once_the_retries_are_spent():
    """A 429 still becomes a quota error, but not before the last attempt has been made."""
    send = sender(response(429), response(429))

    with pytest.raises(ValueError, match="quota"):
        await upstream.fetch_json(
            send,
            policy=policy(attempts=2),
            service="Test",
            delay=no_wait,
            translate=lambda reply: ValueError("quota") if reply.status_code == 429 else None,
        )

    assert send.calls == 2


@pytest.mark.asyncio
async def test_translate_can_claim_a_status_the_policy_would_otherwise_raise():
    send = sender(response(404))

    with pytest.raises(LookupError):
        await upstream.fetch_json(
            send,
            policy=policy(attempts=1),
            service="Test",
            translate=lambda reply: LookupError("outside coverage") if reply.status_code == 404 else None,
        )


@pytest.mark.asyncio
async def test_a_connection_failure_is_retried_then_raised():
    send = sender(httpx.ConnectError("refused"), httpx.ConnectError("refused"))

    with pytest.raises(httpx.ConnectError):
        await upstream.fetch_json(send, policy=policy(attempts=2), service="Test", delay=no_wait)

    assert send.calls == 2


@pytest.mark.asyncio
async def test_a_malformed_body_is_an_http_error():
    send = sender(response(200, body=b"<html>not json"))

    with pytest.raises(httpx.DecodingError):
        await upstream.fetch_json(send, policy=policy(attempts=1), service="Test")


@pytest.mark.asyncio
async def test_a_caller_can_inspect_a_rejected_status_instead_of_raising():
    """Jira needs the 400 body to fall back to another issue type, so it opts out of raising."""
    send = sender(response(400, body=b'{"errors": {"issuetype": "no such type"}}'))

    reply = await upstream.fetch(send, policy=policy(attempts=1), service="Test", raise_for_status=False)

    assert reply.status_code == 400
    assert "issuetype" in reply.text


@pytest.mark.asyncio
async def test_the_hooks_fire_once_per_attempt_and_once_per_reply():
    send = sender(response(503), response(200))
    spent = 0
    seen = []

    def spend() -> None:
        nonlocal spent
        spent += 1

    await upstream.fetch(
        send,
        policy=policy(attempts=2),
        service="Test",
        delay=no_wait,
        spend=spend,
        on_response=seen.append,
    )

    assert spent == 2
    assert [reply.status_code for reply in seen] == [503, 200]


@pytest.mark.asyncio
async def test_each_failed_attempt_logs_one_line_with_the_service_and_the_status(caplog):
    send = sender(response(503), response(503))

    with caplog.at_level(logging.WARNING, logger="backend.app.services.upstream"), pytest.raises(httpx.HTTPStatusError):
        await upstream.fetch_json(send, policy=policy(attempts=2), service="TestService", label="GET", delay=no_wait)

    retry_line = "TestService: GET answered 503 after"
    failure_line = "TestService: GET failed with 503 after"
    assert retry_line in caplog.text
    assert failure_line in caplog.text
    assert URL not in caplog.text  # a URL can carry an API key; the log names the service instead


def test_retry_delay_obeys_retry_after_exactly_and_caps_it():
    assert upstream.retry_delay(response(429, headers={"Retry-After": "2"}), 3) == 2.0
    assert upstream.retry_delay(response(429, headers={"Retry-After": "600"}), 0) == 5.0
    # An unparseable header falls back to the backoff rather than the header's text.
    assert 0.25 <= upstream.retry_delay(response(429, headers={"Retry-After": "soon"}), 0) <= 0.5


def test_retry_delay_doubles_with_jitter_inside_the_policy_bounds():
    backoff = [upstream.retry_delay(response(429), attempt) for attempt in range(4)]

    assert 0.25 <= backoff[0] <= 0.5
    assert 0.5 <= backoff[1] <= 1.0
    assert 1.0 <= backoff[2] <= 2.0
    assert 2.0 <= backoff[3] <= 4.0
    assert upstream.retry_delay(response(429), 3, jitter=False) == 4.0
