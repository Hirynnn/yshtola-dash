from collections.abc import Callable
from typing import TypeVar
from urllib.parse import quote, urlencode

import httpx
from fastapi import HTTPException
from pydantic import ValidationError

from app.cache import TTLCache
from app.models import DataCenter, Item, MarketData, World

T = TypeVar("T")


class APIClient:
    def __init__(
        self,
        client: httpx.AsyncClient,
        cache: TTLCache,
        base_url: str,
    ) -> None:
        self._client = client
        self._cache = cache
        self._base_url = base_url.rstrip("/")

    async def get_json(
        self,
        path: str,
        validator: Callable[[object], T],
        params: dict[str, str | int] | None = None,
        refresh: bool = False,
    ) -> T:
        query = urlencode(sorted((params or {}).items()))
        url = f"{self._base_url}{path}"
        if query:
            url = f"{url}?{query}"
        cached = None if refresh else self._cache.get(url)
        if cached is not None:
            data = cached
        else:
            try:
                response = await self._client.get(url)
                response.raise_for_status()
            except httpx.HTTPStatusError as exc:
                raise HTTPException(
                    status_code=502,
                    detail=f"Upstream API returned HTTP {exc.response.status_code}",
                ) from exc
            except httpx.RequestError as exc:
                raise HTTPException(
                    status_code=502,
                    detail="Could not reach an upstream API",
                ) from exc
            try:
                data = response.json()
            except ValueError as exc:
                raise HTTPException(
                    status_code=502,
                    detail="Upstream API returned invalid data",
                ) from exc
            if not isinstance(data, (dict, list)):
                raise HTTPException(
                    status_code=502,
                    detail="Upstream API returned invalid data",
                )

        try:
            result = validator(data)
        except (AttributeError, KeyError, TypeError, ValueError, ValidationError) as exc:
            raise HTTPException(
                status_code=502,
                detail="Upstream API returned invalid data",
            ) from exc
        if cached is None:
            self._cache.set(url, data)
        return result


class UniversalisClient(APIClient):
    def __init__(self, client: httpx.AsyncClient, cache: TTLCache) -> None:
        super().__init__(client, cache, "https://universalis.app/api/v2")

    async def worlds(self) -> list[World]:
        return await self.get_json(
            "/worlds",
            validator=lambda data: [World.model_validate(row) for row in data],
        )

    async def data_centers(self) -> list[DataCenter]:
        return await self.get_json(
            "/data-centers",
            validator=lambda data: [DataCenter.model_validate(row) for row in data],
        )

    async def market(
        self,
        item_id: int,
        world: str,
        refresh: bool = False,
        listings: int = 1000,
        entries: int = 100,
    ) -> MarketData:
        path = f"/{quote(world, safe='')}/{item_id}"
        return await self.get_json(
            path,
            params={"entries": entries, "listings": listings},
            refresh=refresh,
            validator=lambda data: self._market_data(data, world),
        )

    @staticmethod
    def _market_data(data: object, world: str) -> MarketData:
        if not isinstance(data, dict):
            raise TypeError("Market response must be an object")
        return MarketData.model_validate({**data, "world": world})


class XIVAPIClient(APIClient):
    def __init__(self, client: httpx.AsyncClient, cache: TTLCache) -> None:
        super().__init__(client, cache, "https://v2.xivapi.com/api")

    @staticmethod
    def _item(row_id: int, fields: dict) -> Item:
        icon = fields.get("Icon")
        icon_path = icon.get("path") if isinstance(icon, dict) else None
        icon_url = None
        if icon_path:
            icon_url = (
                "https://v2.xivapi.com/api/asset?"
                + urlencode({"path": icon_path, "format": "png"})
            )
        return Item(id=row_id, name=fields.get("Name", f"Item {row_id}"), icon_url=icon_url)

    async def item(self, item_id: int) -> Item:
        return await self.get_json(
            f"/sheet/Item/{item_id}",
            params={"fields": "Name,Icon", "language": "en"},
            validator=self._parse_item,
        )

    @classmethod
    def _parse_item(cls, data: object) -> Item:
        if not isinstance(data, dict):
            raise TypeError("Item response must be an object")
        return cls._item(data["row_id"], data["fields"])

    async def search(self, query: str, limit: int = 12) -> list[Item]:
        if query.isdecimal():
            try:
                return [await self.item(int(query))]
            except HTTPException as exc:
                if exc.status_code == 502:
                    raise
                return []
        safe_query = query.replace("\\", "\\\\").replace('"', '\\"')
        return await self.get_json(
            "/search",
            params={
                "fields": "Name,Icon",
                "language": "en",
                "limit": limit,
                "query": f'Name~"{safe_query}"',
                "sheets": "Item",
            },
            validator=self._parse_search_results,
        )

    @classmethod
    def _parse_search_results(cls, data: object) -> list[Item]:
        if not isinstance(data, dict) or not isinstance(data.get("results"), list):
            raise TypeError("Search response must contain a results list")
        items = []
        for row in data["results"]:
            if not isinstance(row, dict):
                raise TypeError("Search result must be an object")
            fields = row.get("fields")
            if row.get("sheet") != "Item" or not isinstance(fields, dict) or not fields.get("Name"):
                continue
            items.append(cls._item(row["row_id"], fields))
        return items
