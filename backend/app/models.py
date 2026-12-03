from typing import Any

from pydantic import BaseModel, ConfigDict, Field


def to_camel(value: str) -> str:
    first, *rest = value.split("_")
    return first + "".join(part.capitalize() for part in rest)


class APIModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class Item(APIModel):
    id: int
    name: str
    icon_url: str | None = None


class World(APIModel):
    id: int
    name: str


class DataCenter(APIModel):
    name: str
    region: str
    worlds: list[int]


class Listing(APIModel):
    price_per_unit: int = Field(alias="pricePerUnit")
    quantity: int
    world_name: str | None = Field(default=None, alias="worldName")
    world_id: int | None = Field(default=None, alias="worldID")
    last_review_time: int | None = Field(default=None, alias="lastReviewTime")
    hq: bool = False


class Sale(APIModel):
    price_per_unit: int = Field(alias="pricePerUnit")
    quantity: int
    timestamp: int
    world_name: str | None = Field(default=None, alias="worldName")
    world_id: int | None = Field(default=None, alias="worldID")
    hq: bool = False


class MarketData(APIModel):
    item_id: int = Field(alias="itemID")
    last_upload_time: int | None = Field(default=None, alias="lastUploadTime")
    min_price: float | None = Field(default=None, alias="minPrice")
    average_price: float | None = Field(default=None, alias="currentAveragePrice")
    average_sale_price: float | None = Field(default=None, alias="averagePrice")
    listings_count: int = Field(default=0, alias="listingsCount")
    recent_history_count: int = Field(default=0, alias="recentHistoryCount")
    units_sold: int = Field(default=0, alias="unitsSold")
    listings: list[Listing] = Field(default_factory=list)
    recent_history: list[Sale] = Field(default_factory=list, alias="recentHistory")
    world_upload_times: dict[str, int] = Field(default_factory=dict, alias="worldUploadTimes")
    world: str
    dc_name: str | None = Field(default=None, alias="dcName")


class DashboardItem(APIModel):
    item: Item
    market: MarketData


class DashboardSummary(APIModel):
    world: str
    min_price: float | None = Field(alias="minPrice")
    average_price: float | None = Field(alias="averagePrice")
    listing_count: int = Field(alias="listingCount")
    sold_count: int = Field(alias="soldCount")
    highest_volume_item: DashboardItem | None = Field(alias="highestVolumeItem")
    last_updated: int | None = Field(alias="lastUpdated")
    items: list[DashboardItem]


class ItemSearchResponse(APIModel):
    results: list[Item]


class ComparisonResponse(APIModel):
    item_id: int = Field(alias="itemId")
    markets: list[MarketData]


class HistoryResponse(APIModel):
    item_id: int = Field(alias="itemId")
    world: str
    sales: list[Sale]


JSON = dict[str, Any]
