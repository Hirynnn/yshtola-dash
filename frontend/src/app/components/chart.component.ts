import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import * as echarts from 'echarts';
import { EChartsOption } from 'echarts';

@Component({
  selector: 'app-chart',
  standalone: true,
  template: '<div #chart class="chart-canvas" role="img"></div>',
  styles: [':host{display:block;width:100%;height:100%;min-height:220px}.chart-canvas{width:100%;height:100%;min-height:220px}']
})
export class ChartComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input({ required: true }) options!: EChartsOption;
  @ViewChild('chart', { static: true }) private chartElement!: ElementRef<HTMLDivElement>;

  private chart?: echarts.ECharts;
  private readonly resizeObserver: ResizeObserver;

  constructor() {
    this.resizeObserver = new ResizeObserver(() => this.chart?.resize());
  }

  ngAfterViewInit(): void {
    this.chart = echarts.init(this.chartElement.nativeElement, undefined, { renderer: 'canvas' });
    this.resizeObserver.observe(this.chartElement.nativeElement);
    this.chart.setOption(this.options);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['options'] && this.chart) {
      this.chart.setOption(this.options, true);
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver.disconnect();
    this.chart?.dispose();
  }
}
