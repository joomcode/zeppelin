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

const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const compact = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });

export function formatChartValue(value: unknown): string {
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) {
    return String(value);
  }
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return String(value);
  }
  for (const [scale, suffix] of largeUnits) {
    if (Math.abs(number) >= scale) {
      return compact.format(number / scale) + suffix;
    }
  }
  return grouped.format(number);
}

const largeUnits: Array<[number, string]> = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M']
];
