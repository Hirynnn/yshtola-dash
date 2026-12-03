export interface Item {
  id: number;
  name: string;
  iconUrl: string | null;
}

export interface World {
  id: number;
  name: string;
}

export interface DataCenter {
  name: string;
  region: string;
  worlds: number[];
}

export interface Listing {
  pricePerUnit: number;
  quantity: number;
  worldName: string | null;
  worldID: number | null;
  lastReviewTime: number | null;
  hq: boolean;
}

export interface Sale {
  pricePerUnit: number;
  quantity: number;
  timestamp: number;
  worldName: string | null;
  worldID: number | null;
  hq: boolean;
}

export interface MarketData {
  itemID: number;
  lastUploadTime: number | null;
  minPrice: number | null;
  currentAveragePrice: number | null;
  averagePrice: number | null;
  averageSalePrice: number | null;
  listingsCount: number;
  recentHistoryCount: number;
  unitsSold: number;
  listings: Listing[];
  recentHistory: Sale[];
  worldUploadTimes: Record<string, number>;
  world: string;
  dcName: string | null;
}

export interface DashboardItem {
  item: Item;
  market: MarketData;
}

export interface DashboardSummary {
  world: string;
  minPrice: number | null;
  averagePrice: number | null;
  listingCount: number;
  soldCount: number;
  highestVolumeItem: DashboardItem | null;
  lastUpdated: number | null;
  items: DashboardItem[];
}

export interface ItemSearchResponse {
  results: Item[];
}

export interface ComparisonResponse {
  itemId: number;
  markets: MarketData[];
}
