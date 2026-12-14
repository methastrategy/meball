"""Unit tests for polite headers and 2-attempt backoff retry in football_data_uk adapter."""

from __future__ import annotations

import httpx
import pytest

from football_engine.research.football_data_uk import (
    FD_UK_HTTP_HEADERS,
    _download_csv_with_retry,
)


def test_fd_uk_polite_headers_defined():
    assert "User-Agent" in FD_UK_HTTP_HEADERS
    assert "meBall" in FD_UK_HTTP_HEADERS["User-Agent"]
    assert "text/csv" in FD_UK_HTTP_HEADERS["Accept"]


def test_download_csv_retries_once_on_503_then_succeeds():
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        assert request.headers.get("User-Agent") == FD_UK_HTTP_HEADERS["User-Agent"]
        if calls["count"] == 1:
            return httpx.Response(503, text="Service Unavailable")
        return httpx.Response(200, text="HomeTeam,AwayTeam,FTHG,FTAG\nArsenal,Chelsea,2,1\n")

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport, headers=FD_UK_HTTP_HEADERS) as client:
        text = _download_csv_with_retry(
            client,
            "https://example.test/e0.csv",
            max_attempts=2,
            backoff_seconds=0.0,
        )

    assert calls["count"] == 2
    assert "Arsenal,Chelsea,2,1" in text


def test_download_csv_raises_after_exhausting_2_attempts():
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        raise httpx.ConnectError("transient network drop", request=request)

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport, headers=FD_UK_HTTP_HEADERS) as client:
        with pytest.raises(httpx.ConnectError):
            _download_csv_with_retry(
                client,
                "https://example.test/e0.csv",
                max_attempts=2,
                backoff_seconds=0.0,
            )

    assert calls["count"] == 2
