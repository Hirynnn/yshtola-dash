import unittest
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

import httpx
from fastapi import HTTPException

from app.cache import TTLCache
from app.clients import UniversalisClient
from app.main import parse_cache_ttl, parse_cors_origins


class UniversalisClientTests(unittest.IsolatedAsyncioTestCase):
    async def test_market_uses_ttl_cache_and_refresh_bypasses_it(self) -> None:
        requests: list[httpx.Request] = []
        market_payload = {
            "itemID": 42,
            "lastUploadTime": 1_700_000_000_000,
            "minPrice": 100,
            "currentAveragePrice": 125,
            "averagePrice": 110,
            "listingsCount": 1,
            "recentHistoryCount": 1,
            "unitsSold": 3,
            "listings": [],
            "recentHistory": [],
            "worldUploadTimes": {},
        }

        def respond(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            return httpx.Response(200, json=market_payload)

        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
            universalis = UniversalisClient(http, TTLCache(60))
            first = await universalis.market(42, "TestWorld")
            cached = await universalis.market(42, "TestWorld")
            refreshed = await universalis.market(42, "TestWorld", refresh=True)

        self.assertEqual(len(requests), 2)
        params = parse_qs(urlparse(str(requests[0].url)).query)
        self.assertEqual(params, {"entries": ["100"], "listings": ["1000"]})
        self.assertEqual(first.min_price, 100)
        self.assertEqual(cached.average_price, 125)
        self.assertEqual(refreshed.units_sold, 3)
        self.assertEqual(refreshed.world, "TestWorld")

    async def test_invalid_upstream_json_is_reported_as_bad_gateway(self) -> None:
        async def respond(_: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=b"not json")

        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
            universalis = UniversalisClient(http, TTLCache(60))
            with self.assertRaises(HTTPException) as raised:
                await universalis.worlds()

        self.assertEqual(raised.exception.status_code, 502)
        self.assertEqual(raised.exception.detail, "Upstream API returned invalid data")

    async def test_invalid_upstream_schema_is_not_cached(self) -> None:
        responses = iter([
            httpx.Response(200, json={"unexpected": True}),
            httpx.Response(200, json=[{"id": 42, "name": "TestWorld"}]),
        ])

        async def respond(_: httpx.Request) -> httpx.Response:
            return next(responses)

        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
            universalis = UniversalisClient(http, TTLCache(60))
            with self.assertRaises(HTTPException) as raised:
                await universalis.worlds()
            worlds = await universalis.worlds()

        self.assertEqual(raised.exception.status_code, 502)
        self.assertEqual(worlds[0].name, "TestWorld")


class TTLCacheTests(unittest.TestCase):
    def test_expired_values_are_not_returned(self) -> None:
        cache = TTLCache(5)
        with patch("app.cache.time.monotonic", side_effect=[10, 16]):
            cache.set("key", "value")
            self.assertIsNone(cache.get("key"))

    def test_invalid_cache_ttl_has_an_explicit_error(self) -> None:
        with self.assertRaisesRegex(ValueError, "CACHE_TTL_SECONDS must be an integer"):
            parse_cache_ttl("not-a-number")
        self.assertEqual(parse_cache_ttl("-1"), 0)

    def test_cors_origins_are_trimmed_and_empty_entries_removed(self) -> None:
        self.assertEqual(
            parse_cors_origins(" https://one.example/ , , https://two.example "),
            ["https://one.example", "https://two.example"],
        )


if __name__ == "__main__":
    unittest.main()
