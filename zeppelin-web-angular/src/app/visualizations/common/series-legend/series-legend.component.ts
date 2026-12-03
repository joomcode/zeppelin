/*
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input } from '@angular/core';
import * as G2 from '@antv/g2';
import { seriesColors } from '../../g2.config';

@Component({
  selector: 'zeppelin-series-legend',
  templateUrl: './series-legend.component.html',
  styleUrls: ['./series-legend.component.less'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SeriesLegendComponent {
  @Input() label = '';
  series: string[] = [];
  colors: string[] = [];
  hiddenSeries = new Set<string>();
  private wasIsolatedBeforeClick = false;

  private repaint: () => void = () => {};

  constructor(private cdr: ChangeDetectorRef) {}

  configure(chart: G2.Chart, rows: Array<{ __key__: string }>, repaint: () => void = () => chart.repaint()): string[] {
    this.series = Array.from(new Set(rows.map(row => row.__key__)));
    this.hiddenSeries = new Set(this.series.filter(name => this.hiddenSeries.has(name)));
    this.colors = seriesColors(this.series.length);
    this.repaint = repaint;
    chart.legend(false);
    chart.scale('__key__', { type: 'cat', values: this.series });
    chart.filter('__key__', name => !this.hiddenSeries.has(String(name)));
    this.cdr.markForCheck();
    return this.colors;
  }

  toggleSeries(name: string, event: MouseEvent) {
    if (event.detail > 1) {
      return;
    }
    this.wasIsolatedBeforeClick = !this.hiddenSeries.has(name) && this.hiddenSeries.size === this.series.length - 1;
    if (!this.hiddenSeries.delete(name)) {
      this.hiddenSeries.add(name);
      if (this.hiddenSeries.size === this.series.length) {
        this.hiddenSeries.clear();
      }
    }
    this.repaint();
  }

  isolateSeries(name: string) {
    const others = this.series.filter(series => series !== name);
    this.hiddenSeries = this.wasIsolatedBeforeClick ? new Set() : new Set(others);
    this.repaint();
  }
}
