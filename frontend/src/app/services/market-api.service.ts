import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ComparisonResponse,
  DashboardSummary,
  DataCenter,
  Item,
  ItemSearchResponse,
  MarketData,
  World
} from '../models';

@Injectable({ providedIn: 'root' })
export class MarketApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api';

  searchItems(query: string): Observable<ItemSearchResponse> {
    return this.http.get<ItemSearchResponse>(`${this.baseUrl}/items/search`, {
      params: new HttpParams().set('q', query)
    });
  }

  worlds(): Observable<World[]> {
    return this.http.get<World[]>(`${this.baseUrl}/worlds`);
  }

  dataCenters(): Observable<DataCenter[]> {
    return this.http.get<DataCenter[]>(`${this.baseUrl}/datacenters`);
  }

  dashboard(
    world: string,
    itemIds: number[],
    activeItemId: number,
    refresh = false
  ): Observable<DashboardSummary> {
    let params = new HttpParams()
      .set('world', world)
      .set('active_item_id', activeItemId)
      .set('refresh', refresh);
    for (const id of itemIds) {
      params = params.append('item_ids', id);
    }
    return this.http.get<DashboardSummary>(`${this.baseUrl}/dashboard`, { params });
  }

  compare(itemId: number, worlds: string[], refresh = false): Observable<ComparisonResponse> {
    let params = new HttpParams().set('refresh', refresh);
    for (const world of worlds) {
      params = params.append('worlds', world);
    }
    return this.http.get<ComparisonResponse>(
      `${this.baseUrl}/market/${itemId}/compare`,
      { params }
    );
  }

}
