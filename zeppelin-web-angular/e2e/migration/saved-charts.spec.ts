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

import * as fs from 'fs';
import { expect, test } from '@playwright/test';

const base = (process.env.ZEPPELIN_REGRESSION_URL || 'http://127.0.0.1:18081/').replace(/\/?$/, '/');
const columns = ['Day', 'Source', 'Amount'].map((name, index) => ({ name, index, aggr: 'sum' }));
const table =
  'Day\tSource\tAmount\nMon\tNorth\tnull\nMon\tNorth\t5131\nMon\tSouth\t1234567\nTue\tNorth\t0\nTue\tSouth\t-9876.5';

function savedParagraph(mode: string, values = [columns[2]]) {
  const graph = {
    mode,
    keys: [columns[0]],
    groups: [columns[1]],
    values,
    setting: { lineChart: {}, stackedAreaChart: { style: 'stack' } }
  };
  return {
    id: 'paragraph_' + mode,
    text: '%md\n' + mode,
    status: 'FINISHED',
    config: { colWidth: 12, editorHide: true, results: { 0: { graph } } },
    settings: { params: {}, forms: {} },
    results: { code: 'SUCCESS', msg: [{ type: 'TABLE', data: table }] }
  };
}

test.beforeEach(async ({ page }) => {
  if (process.env.ZEPPELIN_REGRESSION_CREDENTIALS) {
    const { audit_owner } = JSON.parse(fs.readFileSync(process.env.ZEPPELIN_REGRESSION_CREDENTIALS, 'utf8'));
    const login = await page.request.post(base + 'api/login', {
      form: { userName: 'audit_owner', password: audit_owner.password }
    });
    expect(login.ok()).toBe(true);
  }
});

test('saved charts show numeric sums, isolated series and the linked paragraph source', async ({ page }) => {
  const uri = base + 'api/notebook/';
  const name = 'Saved chart regression ' + Date.now();
  const metrics = savedParagraph('lineChart', [columns[2], { ...columns[2], aggr: 'avg' }]);
  metrics.id = 'paragraph_compare';
  const created = await page.request.post(uri + 'import', {
    params: { notePath: '/' + name },
    data: {
      name,
      version: '0.12.1',
      paragraphs: [savedParagraph('lineChart'), savedParagraph('stackedAreaChart'), metrics]
    }
  });
  expect(created.ok()).toBe(true);
  const noteId = (await created.json()).body;
  try {
    const response = await page.request.get(uri + noteId);
    const { paragraphs } = (await response.json()).body;
    const url = base + '#/notebook/' + noteId + '/paragraph/';
    await page.goto(url + paragraphs[0].id);
    const series = page.locator('.series-legend button');
    await expect(series).toHaveText(['North', 'South']);
    const canvas = page.locator('canvas').first();
    const box = await canvas.boundingBox();
    if (!box) {
      throw new Error('Chart canvas is missing');
    }
    const tooltip = page.getByRole('tooltip').filter({ hasText: '5,131' });
    // The first category occupies the left half of this two-category chart.
    await canvas.hover({ position: { x: Math.round(box.width * 0.25), y: Math.round(box.height * 0.55) } });
    await expect(tooltip).toContainText('1.23M');
    const linked = page.getByTestId(paragraphs[0].id);
    await expect(page.locator('zeppelin-notebook-paragraph')).toHaveCount(1);
    await linked.locator('[nztooltiptitle="Show/hide the code"]').click();
    const editor = linked.getByRole('textbox', { name: /Editor content/ });
    await editor.click();
    await editor.press('ControlOrMeta+A');
    await page.keyboard.insertText('%md\nLinked paragraph saved');
    await expect
      .poll(async () => {
        const current = (await (await page.request.get(uri + noteId)).json()).body.paragraphs;
        return current.map((p: { text: string }) => p.text);
      })
      .toEqual(['%md\nLinked paragraph saved', paragraphs[1].text, paragraphs[2].text]);
    await page.reload();
    await expect(linked.locator('.view-lines')).toContainText('Linked paragraph saved');
    await linked.locator('.run-para').click();
    await expect(linked.getByTestId('paragraph-result')).toContainText('Linked paragraph saved');
    await expect(page).toHaveURL(url + paragraphs[0].id);

    await page.goto(base + '#/notebook/' + noteId);
    const chart = page.getByTestId(paragraphs[1].id);
    await chart.hover();
    await chart.locator('[nztooltiptitle="More"]').click();
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByText('Link this paragraph', { exact: true }).click()
    ]);
    const sharedSeries = popup.locator('.series-legend button');
    await expect(sharedSeries).toHaveText(['North', 'South']);
    const sharedUrl = new URL(popup.url());
    const [path, query] = sharedUrl.hash.split('?');
    expect(path).toBe('#/notebook/' + noteId + '/paragraph/' + paragraphs[1].id);
    expect(new URLSearchParams(query).has('asIframe')).toBe(true);
    await expect(popup.locator('zeppelin-notebook-paragraph')).toHaveCount(0);
    await sharedSeries.first().dblclick();
    await expect(sharedSeries.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(sharedSeries.last()).toHaveAttribute('aria-pressed', 'false');
    await sharedSeries.first().dblclick();
    await expect(sharedSeries.last()).toHaveAttribute('aria-pressed', 'true');
    await popup.close();

    await page.goto(url + paragraphs[2].id);
    await expect(series).toHaveText([
      'Amount(sum).North',
      'Amount(avg).North',
      'Amount(sum).South',
      'Amount(avg).South'
    ]);
    await canvas.hover({ position: { x: Math.round(box.width * 0.25), y: Math.round(box.height * 0.55) } });
    await expect(tooltip).toContainText('2,565.5');

    const host = base + 'chart-test-embed.html';
    await page.route(host, route =>
      route.fulfill({
        contentType: 'text/html',
        body: `<iframe title="Embedded chart" src="${url}${paragraphs[1].id}"></iframe>`
      })
    );
    await page.goto(host);
    const embedded = page.frameLocator('iframe');
    await expect(embedded.locator('.series-legend button')).toHaveCount(2);
    await expect(embedded.locator('zeppelin-notebook-paragraph')).toHaveCount(0);
  } finally {
    await page.goto('about:blank');
    expect((await page.request.delete(uri + noteId)).ok()).toBe(true);
  }
});

test('stacked areas preserve category labels and show colors and visible totals', async ({ page }) => {
  const fact = '1. units (actual)';
  const forecast = '1. units (forecast)';
  const data = [
    'Day\tSource\tAmount',
    `Mon\t${fact}\t7200`,
    `Mon\t${fact}\t34.56`,
    `Mon\t${forecast}\t1665.67`,
    `Tue\t${fact}\t10`,
    `Tue\t${forecast}\t20`
  ].join('\n');
  const paragraphs = ['stack', 'expand'].map(style => {
    const p = savedParagraph('stackedAreaChart');
    p.id = 'paragraph_' + style;
    p.results.msg[0].data = data;
    p.config.results[0].graph.setting.stackedAreaChart.style = style;
    return p;
  });
  const name = 'Area series regression ' + Date.now();
  const uri = base + 'api/notebook/';
  const created = await page.request.post(uri + 'import', {
    params: { notePath: '/' + name },
    data: { name, version: '0.12.1', paragraphs }
  });
  expect(created.ok()).toBe(true);
  const noteId = (await created.json()).body;
  try {
    for (const paragraph of paragraphs) {
      await page.goto(base + '#/notebook/' + noteId + '/paragraph/' + paragraph.id + '?asIframe');
      const legend = page.locator('.series-legend button');
      await expect(legend).toHaveText([fact, forecast]);
      const canvas = page.locator('canvas').first();
      const box = await canvas.boundingBox();
      if (!box) {
        throw new Error('Chart canvas is missing');
      }
      const hover = () => canvas.hover({ position: { x: Math.round(box.width / 4), y: Math.round(box.height / 2) } });
      await hover();
      const tip = page.getByRole('tooltip').filter({ hasText: 'TOTAL' });
      const total = tip.locator('.series-total b');
      await expect(total).toHaveText('8,900.23');
      for (const [label, amount] of [[fact, '7,234.56'], [forecast, '1,665.67']]) {
        const row = tip.locator('div').filter({ hasText: label });
        await expect(row.locator('b')).toContainText(amount);
        const swatch = legend.filter({ hasText: label }).locator('span');
        const color = await swatch.evaluate(el => getComputedStyle(el).backgroundColor);
        await expect(row.locator('.series-marker')).toHaveCSS('background-color', color);
      }
      await legend.filter({ hasText: forecast }).click();
      await hover();
      await expect(tip).not.toContainText(forecast);
      await expect(total).toHaveText('7,234.56');
    }
  } finally {
    await page.goto('about:blank');
    expect((await page.request.delete(uri + noteId)).ok()).toBe(true);
  }
});

test('compact paragraph displays the saved title and Classic text layout', async ({ page }, testInfo) => {
  const name = 'Published paragraph layout ' + Date.now();
  const output = 'Balloon linked paragraph verified 42';
  const paragraph = {
    id: 'paragraph_with_title',
    title: 'lineChart',
    text: '%spark',
    status: 'FINISHED',
    config: { title: true },
    results: { code: 'SUCCESS', msg: [{ type: 'TEXT', data: output + '\n' }] }
  };
  const uri = base + 'api/notebook/';
  const created = await page.request.post(uri + 'import', {
    params: { notePath: '/' + name },
    data: { name, version: '0.12.1', paragraphs: [paragraph, { ...paragraph, id: 'paragraph_hidden_title', config: { title: false } }] }
  });
  expect(created.ok()).toBe(true);
  const noteId = (await created.json()).body;
  try {
    const route = '#/notebook/' + noteId + '/paragraph/';
    await page.goto(base + route + paragraph.id + '?asIframe');
    const title = page.getByRole('heading', { name: paragraph.title });
    const text = page.getByText(output, { exact: true });
    await expect(title).toBeVisible();
    await expect(text).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.embedded')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(title).toHaveCSS('font-weight', '700');
    await expect(title).toHaveCSS('font-size', '17px');
    await expect(text).toHaveCSS('font-size', '12px');
    await expect(text).toHaveCSS('color', 'rgb(33, 33, 33)');
    const headingBox = await title.boundingBox();
    const textBox = await text.boundingBox();
    expect(headingBox).toMatchObject({ x: 20, y: 7 });
    expect(textBox?.x).toBe(20);
    expect(textBox?.y).toBeCloseTo(33.3, 0);
    await page.screenshot({ path: testInfo.outputPath('compact-paragraph.png'), clip: { x: 0, y: 0, width: 390, height: 85 } });

    await page.goto(base + route + 'paragraph_hidden_title?asIframe');
    await expect(text).toBeVisible();
    await expect(page.getByRole('heading')).toHaveCount(0);
  } finally {
    await page.goto('about:blank');
    expect((await page.request.delete(uri + noteId)).ok()).toBe(true);
  }
});
