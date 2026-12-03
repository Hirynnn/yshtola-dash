import asyncio
import os
from contextlib import asynccontextmanager
from statistics import mean

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware

from app.cache import TTLCache
from app.clients import UniversalisClient, XIVAPIClient
from app.models import (
    ComparisonResponse,
    DataCenter,
    DashboardItem,
    DashboardSummary,
    HistoryResponse,
    Item,
    ItemSearchResponse,
    MarketData,
    World,
)

def parse_cache_ttl(value: str) -> int:
    try:
        return max(0, int(value))
    except ValueError as exc:
        raise ValueError("CACHE_TTL_SECONDS must be an integer") from exc


def parse_cors_origins(value: str) -> list[str]:
    return [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]


CACHE_TTL_SECONDS = parse_cache_ttl(os.getenv("CACHE_TTL_SECONDS", "60"))
CORS_ORIGINS = parse_cors_origins(
    os.getenv(
        "CORS_ORIGINS",
        "http://localhost:4200,http://127.0.0.1:4200",
    )
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with httpx.AsyncClient(timeout=15.0) as client:
        cache = TTLCache(CACHE_TTL_SECONDS)
        app.state.universalis = UniversalisClient(client, cache)
        app.state.xivapi = XIVAPIClient(client, cache)
        yield


app = FastAPI(
    title="Yshtola Dash API",
    description="Consulta de mercado do FFXIV via Universalis e XIVAPI.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET"],
    allow_headers=["*"],
)


def clients(request: Request) -> tuple[UniversalisClient, XIVAPIClient]:
    return request.app.state.universalis, request.app.state.xivapi


@app.get("/api/items/search", response_model=ItemSearchResponse)
async def search_items(
    request: Request,
    q: str = Query(min_length=1, max_length=80),
) -> ItemSearchResponse:
    _, xivapi = clients(request)
    query = q.strip()
    if not query:
        raise HTTPException(status_code=422, detail="q must not be blank")
    return ItemSearchResponse(results=await xivapi.search(query))


@app.get("/api/items/{item_id}", response_model=Item)
async def get_item(item_id: int, request: Request) -> Item:
    if item_id < 1:
        raise HTTPException(status_code=422, detail="item_id must be positive")
    _, xivapi = clients(request)
    return await xivapi.item(item_id)


@app.get("/api/market/{item_id}/compare", response_model=ComparisonResponse)
async def compare_markets(
    item_id: int,
    request: Request,
    worlds: list[str] = Query(min_length=1, max_length=16),
    refresh: bool = False,
) -> ComparisonResponse:
    if item_id < 1:
        raise HTTPException(status_code=422, detail="item_id must be positive")
    universalis, _ = clients(request)
    markets = await asyncio.gather(
        *(
            universalis.market(
                item_id,
                world,
                refresh=refresh,
                listings=0,
                entries=0,
            )
            for world in dict.fromkeys(worlds)
        )
    )
    return ComparisonResponse(item_id=item_id, markets=markets)


@app.get("/api/market/{item_id}/history", response_model=HistoryResponse)
async def get_history(
    item_id: int,
    request: Request,
    world: str = Query(min_length=1, max_length=80),
    entries: int = Query(default=100, ge=1, le=100),
    refresh: bool = False,
) -> HistoryResponse:
    if item_id < 1:
        raise HTTPException(status_code=422, detail="item_id must be positive")
    universalis, _ = clients(request)
    market = await universalis.market(
        item_id,
        world,
        refresh=refresh,
        listings=0,
        entries=entries,
    )
    return HistoryResponse(item_id=item_id, world=world, sales=market.recent_history[:entries])


@app.get("/api/market/{item_id}/{world}", response_model=MarketData)
async def get_market(
    item_id: int,
    world: str,
    request: Request,
    refresh: bool = False,
) -> MarketData:
    if item_id < 1:
        raise HTTPException(status_code=422, detail="item_id must be positive")
    universalis, _ = clients(request)
    return await universalis.market(item_id, world, refresh=refresh)


@app.get("/api/dashboard", response_model=DashboardSummary)
async def get_dashboard(
    request: Request,
    world: str = Query(min_length=1, max_length=80),
    item_ids: list[int] = Query(min_length=1, max_length=25),
    active_item_id: int | None = None,
    refresh: bool = False,
) -> DashboardSummary:
    if any(item_id < 1 for item_id in item_ids):
        raise HTTPException(status_code=422, detail="item_ids must be positive")
    if active_item_id is not None and active_item_id not in item_ids:
        raise HTTPException(status_code=422, detail="active_item_id must be in item_ids")
    universalis, xivapi = clients(request)
    unique_ids = list(dict.fromkeys(item_ids))

    async def load_item(item_id: int) -> DashboardItem:
        item, market = await asyncio.gather(
            xivapi.item(item_id),
            universalis.market(item_id, world, refresh=refresh),
        )
        if item_id != active_item_id:
            market = market.model_copy(update={"listings": [], "recent_history": []})
        return DashboardItem(item=item, market=market)

    items = await asyncio.gather(*(load_item(item_id) for item_id in unique_ids))
    prices = [
        item.market.average_price
        for item in items
        if item.market.average_price is not None
    ]
    minimum_prices = [
        item.market.min_price
        for item in items
        if item.market.min_price is not None
    ]
    upload_times = [
        item.market.last_upload_time
        for item in items
        if item.market.last_upload_time is not None
    ]
    highest_volume_item = max(items, key=lambda row: row.market.units_sold, default=None)
    return DashboardSummary(
        world=world,
        min_price=min(minimum_prices, default=None),
        average_price=mean(prices) if prices else None,
        listing_count=sum(item.market.listings_count for item in items),
        sold_count=sum(item.market.units_sold for item in items),
        highest_volume_item=highest_volume_item,
        last_updated=max(upload_times, default=None),
        items=items,
    )


@app.get("/api/worlds", response_model=list[World])
async def get_worlds(request: Request) -> list[World]:
    universalis, _ = clients(request)
    return await universalis.worlds()


@app.get("/api/datacenters", response_model=list[DataCenter])
async def get_data_centers(request: Request) -> list[DataCenter]:
    universalis, _ = clients(request)
    return await universalis.data_centers()
