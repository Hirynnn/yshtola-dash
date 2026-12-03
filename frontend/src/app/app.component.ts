import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, HostListener, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EChartsOption } from 'echarts';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  forkJoin,
  of,
  switchMap,
  tap
} from 'rxjs';
import { ChartComponent } from './components/chart.component';
import {
  DashboardItem,
  DashboardSummary,
  DataCenter,
  Item,
  Listing,
  MarketData,
  Sale,
  World
} from './models';
import { MarketApiService } from './services/market-api.service';

type SortKey = 'name' | 'minPrice' | 'averagePrice' | 'listingsCount' | 'unitsSold';

const chartText = '#a5a0ad';
const chartGrid = 'rgba(255,255,255,.065)';
const violet = '#a98bff';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, ChartComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent implements OnInit {
  private readonly api = inject(MarketApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly searchTerms = new Subject<string>();
  @ViewChild('searchInput') private searchInput!: ElementRef<HTMLInputElement>;

  readonly datacenters = signal<DataCenter[]>([]);
  readonly worlds = signal<World[]>([]);
  readonly selectedRegion = signal('North-America');
  readonly selectedDataCenter = signal('');
  readonly selectedWorld = signal('');
  readonly selectedComparisonWorlds = signal<string[]>([]);
  readonly showWorldPicker = signal(false);
  readonly query = signal('');
  readonly searchResults = signal<Item[]>([]);
  readonly selectedItems = signal<Item[]>([]);
  readonly activeItemId = signal<number | null>(null);
  readonly dashboard = signal<DashboardSummary | null>(null);
  readonly comparison = signal<MarketData[]>([]);
  readonly loadingOptions = signal(true);
  readonly loading = signal(false);
  readonly searching = signal(false);
  readonly error = signal('');
  readonly searchError = signal('');
  readonly period = signal<'1d' | '7d' | '30d'>('7d');
  readonly sortKey = signal<SortKey>('minPrice');
  readonly sortDirection = signal<'asc' | 'desc'>('asc');
  readonly filterText = signal('');
  readonly optionsError = signal('');

  readonly regions = computed(() =>
    [...new Set(this.datacenters().map(center => center.region))].sort()
  );
  readonly availableDataCenters = computed(() =>
    this.datacenters().filter(center => center.region === this.selectedRegion())
  );
  readonly currentDataCenter = computed(() =>
    this.datacenters().find(center => center.name === this.selectedDataCenter()) ?? null
  );
  readonly availableWorlds = computed(() => {
    const worldIds = new Set(this.currentDataCenter()?.worlds ?? []);
    return this.worlds().filter(world => worldIds.has(world.id));
  });
  readonly availableComparisonWorlds = computed(() => this.availableWorlds());
  readonly activeRow = computed(() =>
    this.dashboard()?.items.find(row => row.item.id === this.activeItemId()) ?? null
  );
  readonly activeMarket = computed(() => this.activeRow()?.market ?? null);
  readonly activeItem = computed(() => this.activeRow()?.item ?? null);
  readonly filteredRows = computed(() => {
    const filter = this.filterText().trim().toLocaleLowerCase();
    const rows = (this.dashboard()?.items ?? []).filter(row =>
      `${row.item.name} ${row.item.id}`.toLocaleLowerCase().includes(filter)
    );
    const key = this.sortKey();
    const direction = this.sortDirection() === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const left = this.sortValue(a, key);
      const right = this.sortValue(b, key);
      if (typeof left === 'string' && typeof right === 'string') {
        return left.localeCompare(right) * direction;
      }
      return ((Number(left) || 0) - (Number(right) || 0)) * direction;
    });
  });
  readonly salesChart = computed(() => this.makeSalesChart(this.activeMarket()?.recentHistory ?? []));
  readonly comparisonChart = computed(() => this.makeComparisonChart(this.comparison()));
  readonly volumeChart = computed(() => this.makeVolumeChart(this.dashboard()?.items ?? []));
  readonly listingsChart = computed(() => this.makeListingsChart(this.activeMarket()?.listings ?? []));

  constructor() {
    this.searchTerms.pipe(
      debounceTime(250),
      distinctUntilChanged(),
      tap(term => {
        this.searchError.set('');
        this.searchResults.set([]);
        this.searching.set(term.length > 0);
      }),
      switchMap(term => term
        ? this.api.searchItems(term).pipe(
            catchError(error => {
              this.searchError.set(this.errorMessage(error));
              return of({ results: [] });
            })
          )
        : of({ results: [] })),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(response => {
      this.searchResults.set(response.results);
      this.searching.set(false);
    });
  }

  ngOnInit(): void {
    forkJoin({
      centers: this.api.dataCenters(),
      worlds: this.api.worlds()
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ centers, worlds }) => {
        this.datacenters.set(centers);
        this.worlds.set(worlds);
        const preferredRegion = centers.some(center => center.region === this.selectedRegion())
          ? this.selectedRegion()
          : centers[0]?.region ?? '';
        this.selectedRegion.set(preferredRegion);
        const firstCenter = centers.find(center => center.region === preferredRegion);
        if (firstCenter) {
          this.selectDataCenter(firstCenter.name);
        }
        this.loadingOptions.set(false);
      },
      error: error => {
        this.optionsError.set(this.errorMessage(error));
        this.loadingOptions.set(false);
      }
    });
  }

  onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    this.searchTerms.next(value.trim());
  }

  @HostListener('document:keydown', ['$event'])
  focusSearchOnShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.searchInput.nativeElement.focus();
    }
  }

  selectSearchResult(item: Item): void {
    const existing = this.selectedItems().some(selected => selected.id === item.id);
    if (!existing && this.selectedItems().length >= 25) {
      this.error.set('O limite de comparação é de 25 itens.');
      return;
    }
    this.selectedItems.update(items => existing ? items : [...items, item]);
    this.activeItemId.set(item.id);
    this.query.set('');
    this.searchResults.set([]);
    this.searchError.set('');
    this.loadDashboard();
  }

  selectFirstSearchResult(): void {
    const item = this.searchResults()[0];
    if (item) {
      this.selectSearchResult(item);
    }
  }

  removeItem(id: number, event?: Event): void {
    event?.stopPropagation();
    const remaining = this.selectedItems().filter(item => item.id !== id);
    this.selectedItems.set(remaining);
    if (this.activeItemId() === id) {
      this.activeItemId.set(remaining[0]?.id ?? null);
    }
    if (remaining.length) {
      this.loadDashboard();
    } else {
      this.dashboard.set(null);
      this.comparison.set([]);
      this.error.set('');
    }
  }

  activateItem(id: number): void {
    if (id === this.activeItemId()) {
      return;
    }
    this.activeItemId.set(id);
    this.loadDashboard();
  }

  changeRegion(region: string): void {
    this.selectedRegion.set(region);
    const nextCenter = this.datacenters().find(center => center.region === region);
    if (nextCenter) {
      this.selectDataCenter(nextCenter.name);
    }
  }

  changeDataCenter(name: string): void {
    this.selectDataCenter(name);
  }

  changeWorld(world: string): void {
    this.selectedWorld.set(world);
    this.loadDashboard();
  }

  toggleWorldPicker(): void {
    this.showWorldPicker.update(open => !open);
  }

  setComparisonWorld(world: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.selectedComparisonWorlds.update(selected => {
      if (checked && !selected.includes(world)) {
        return [...selected, world];
      }
      return selected.filter(name => name !== world);
    });
    const itemId = this.activeItemId();
    const selectedWorlds = this.selectedComparisonWorlds();
    if (!itemId || !selectedWorlds.length) {
      this.comparison.set([]);
      return;
    }
    this.api.compare(itemId, selectedWorlds).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: response => this.comparison.set(response.markets),
      error: error => this.error.set(this.errorMessage(error))
    });
  }

  refresh(): void {
    this.loadDashboard(true);
  }

  setPeriod(period: '1d' | '7d' | '30d'): void {
    this.period.set(period);
  }

  setFilter(event: Event): void {
    this.filterText.set((event.target as HTMLInputElement).value);
  }

  sortBy(key: SortKey): void {
    if (this.sortKey() === key) {
      this.sortDirection.update(direction => direction === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortKey.set(key);
      this.sortDirection.set(key === 'name' ? 'asc' : 'desc');
    }
  }

  formatGil(value: number | null | undefined): string {
    return value == null
      ? '—'
      : `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value)} gil`;
  }

  formatCount(value: number | null | undefined): string {
    return value == null ? '—' : new Intl.NumberFormat('pt-BR').format(value);
  }

  trackItem(_: number, row: DashboardItem): number {
    return row.item.id;
  }

  trackWorld(_: number, world: World): number {
    return world.id;
  }

  private selectDataCenter(name: string): void {
    this.selectedDataCenter.set(name);
    const center = this.datacenters().find(candidate => candidate.name === name);
    const worlds = this.worlds().filter(world => center?.worlds.includes(world.id));
    const firstWorld = worlds[0];
    this.selectedWorld.set(firstWorld?.name ?? '');
    this.selectedComparisonWorlds.set(worlds.map(world => world.name));
    this.loadDashboard();
  }

  private loadDashboard(refresh = false): void {
    const world = this.selectedWorld();
    const itemIds = this.selectedItems().map(item => item.id);
    if (!world || itemIds.length === 0) {
      this.dashboard.set(null);
      this.comparison.set([]);
      return;
    }

    const activeId = this.activeItemId() ?? itemIds[0];
    const compareWorlds = this.selectedComparisonWorlds().length
      ? this.selectedComparisonWorlds()
      : [world];

    this.loading.set(true);
    this.error.set('');
    forkJoin({
      dashboard: this.api.dashboard(world, itemIds, activeId, refresh),
      comparison: this.api.compare(activeId, compareWorlds, refresh)
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ dashboard, comparison }) => {
        this.dashboard.set(dashboard);
        this.comparison.set(comparison.markets);
        this.loading.set(false);
      },
      error: error => {
        this.error.set(this.errorMessage(error));
        this.loading.set(false);
      }
    });
  }

  private sortValue(row: DashboardItem, key: SortKey): string | number {
    switch (key) {
      case 'name': return row.item.name;
      case 'minPrice': return row.market.minPrice ?? -1;
      case 'averagePrice': return row.market.averagePrice ?? -1;
      case 'listingsCount': return row.market.listingsCount;
      case 'unitsSold': return row.market.unitsSold;
    }
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const detail = error.error?.detail;
      if (typeof detail === 'string') {
        return detail;
      }
      return error.status
        ? `Não foi possível consultar os dados (HTTP ${error.status}).`
        : 'Não foi possível conectar à API. Verifique se o backend está em execução.';
    }
    return 'Ocorreu um erro inesperado ao consultar o mercado.';
  }

  private makeSalesChart(sales: Sale[]): EChartsOption {
    const cutoff = Date.now() - this.periodMilliseconds();
    const data = [...sales]
      .filter(sale => sale.timestamp * 1000 >= cutoff)
      .sort((a, b) => a.timestamp - b.timestamp);
    return {
      animationDuration: 450,
      grid: { top: 24, right: 38, bottom: 32, left: 52 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#211e28',
        borderColor: '#393443',
        textStyle: { color: '#f5f2fb' },
        valueFormatter: value => `${Number(value).toLocaleString('pt-BR')} gil`
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: chartText, fontSize: 10 },
        itemWidth: 9,
        itemHeight: 9
      },
      xAxis: {
        type: 'time',
        axisLabel: { color: chartText, fontSize: 10 },
        axisLine: { lineStyle: { color: chartGrid } },
        splitLine: { show: false }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Preço',
          nameTextStyle: { color: chartText, fontSize: 10 },
          axisLabel: { color: chartText, fontSize: 10 },
          splitLine: { lineStyle: { color: chartGrid } }
        },
        {
          type: 'value',
          name: 'Unidades',
          nameTextStyle: { color: chartText, fontSize: 10 },
          axisLabel: { color: chartText, fontSize: 10 },
          splitLine: { show: false }
        }
      ],
      series: [
        {
          name: 'Preço vendido',
          type: 'line',
          smooth: true,
          showSymbol: false,
          data: data.map(sale => [sale.timestamp * 1000, sale.pricePerUnit]),
          lineStyle: { color: violet, width: 2 },
          itemStyle: { color: violet },
          areaStyle: { color: 'rgba(169,139,255,.12)' }
        },
        {
          name: 'Unidades',
          type: 'bar',
          yAxisIndex: 1,
          data: data.map(sale => [sale.timestamp * 1000, sale.quantity]),
          itemStyle: { color: 'rgba(104,168,255,.65)', borderRadius: [3, 3, 0, 0] },
          barMaxWidth: 14
        }
      ]
    };
  }

  private makeComparisonChart(markets: MarketData[]): EChartsOption {
    const sorted = [...markets].sort((a, b) =>
      (a.minPrice ?? Number.MAX_VALUE) - (b.minPrice ?? Number.MAX_VALUE)
    );
    return {
      grid: { top: 18, right: 22, bottom: 45, left: 60 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#211e28',
        borderColor: '#393443',
        textStyle: { color: '#f5f2fb' },
        valueFormatter: value => value == null
          ? 'Sem dados'
          : `${Number(value).toLocaleString('pt-BR')} gil`
      },
      legend: { top: 0, textStyle: { color: chartText, fontSize: 10 } },
      xAxis: {
        type: 'category',
        data: sorted.map(market => market.world),
        axisLabel: { color: chartText, rotate: 28, fontSize: 9 },
        axisLine: { lineStyle: { color: chartGrid } },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: chartText, fontSize: 10 },
        splitLine: { lineStyle: { color: chartGrid } }
      },
      series: [
        {
          name: 'Menor anúncio',
          type: 'bar',
          data: sorted.map(market => market.minPrice),
          barMaxWidth: 20,
          itemStyle: { color: violet, borderRadius: [4, 4, 0, 0] }
        },
        {
          name: 'Média atual',
          type: 'line',
          data: sorted.map(market => market.currentAveragePrice),
          smooth: true,
          lineStyle: { color: '#62b5f9', width: 2 },
          itemStyle: { color: '#62b5f9' }
        }
      ]
    };
  }

  private makeVolumeChart(items: DashboardItem[]): EChartsOption {
    const sorted = [...items].sort((a, b) => b.market.unitsSold - a.market.unitsSold);
    return {
      grid: { top: 8, right: 18, bottom: 25, left: 96 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#211e28',
        borderColor: '#393443',
        textStyle: { color: '#f5f2fb' },
        valueFormatter: value => `${Number(value).toLocaleString('pt-BR')} unidades`
      },
      xAxis: {
        type: 'value',
        axisLabel: { color: chartText, fontSize: 10 },
        splitLine: { lineStyle: { color: chartGrid } }
      },
      yAxis: {
        type: 'category',
        data: sorted.map(row => row.item.name),
        axisLabel: { color: chartText, width: 88, overflow: 'truncate', fontSize: 10 },
        axisLine: { show: false },
        axisTick: { show: false }
      },
      series: [{
        name: 'Unidades vendidas',
        type: 'bar',
        data: sorted.map(row => row.market.unitsSold),
        barMaxWidth: 18,
        itemStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 1,
            y2: 0,
            colorStops: [{ offset: 0, color: '#7658ce' }, { offset: 1, color: '#bb9eff' }]
          },
          borderRadius: [0, 5, 5, 0]
        }
      }]
    };
  }

  private makeListingsChart(listings: Listing[]): EChartsOption {
    const ranges = [
      { label: 'Até 1 mil', min: 0, max: 1_000 },
      { label: '1 mil – 10 mil', min: 1_000, max: 10_000 },
      { label: '10 mil – 100 mil', min: 10_000, max: 100_000 },
      { label: 'Acima de 100 mil', min: 100_000, max: Infinity }
    ];
    const quantities = ranges.map(range =>
      listings.reduce(
        (total, listing) => total + (
          listing.pricePerUnit >= range.min && listing.pricePerUnit < range.max
            ? listing.quantity
            : 0
        ),
        0
      )
    );
    return {
      grid: { top: 15, right: 20, bottom: 40, left: 44 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#211e28',
        borderColor: '#393443',
        textStyle: { color: '#f5f2fb' },
        valueFormatter: value => `${Number(value).toLocaleString('pt-BR')} unidades`
      },
      xAxis: {
        type: 'category',
        data: ranges.map(range => range.label),
        axisLabel: { color: chartText, rotate: 18, fontSize: 9 },
        axisLine: { lineStyle: { color: chartGrid } },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: chartText, fontSize: 10 },
        splitLine: { lineStyle: { color: chartGrid } }
      },
      series: [{
        name: 'Unidades anunciadas',
        type: 'bar',
        data: quantities,
        barMaxWidth: 34,
        itemStyle: { color: '#5e9fdb', borderRadius: [5, 5, 0, 0] }
      }]
    };
  }

  private periodMilliseconds(): number {
    switch (this.period()) {
      case '1d': return 24 * 60 * 60 * 1000;
      case '7d': return 7 * 24 * 60 * 60 * 1000;
      case '30d': return 30 * 24 * 60 * 60 * 1000;
    }
  }
}
