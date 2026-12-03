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

import { expect, test } from '@playwright/test';
import { HomePage } from '../../models/home-page';
import { addPageAnnotationBeforeEach, performLoginIfRequired, waitForZeppelinReady, PAGES } from '../../utils';

addPageAnnotationBeforeEach(PAGES.WORKSPACE.HOME);

test.describe('Home Page Notebook Actions', () => {
  let homePage: HomePage;

  test.beforeEach(async ({ page }) => {
    homePage = new HomePage(page);
    await page.goto('/#/');
    await waitForZeppelinReady(page);
    await performLoginIfRequired(page);
  });

  test.describe('Given notebook list is displayed', () => {
    test('When refresh button is clicked Then should keep refresh icon visible', async ({ page }) => {
      const refreshButton = page.locator('a.refresh-note');
      const refreshIcon = page.locator('a.refresh-note i[nz-icon]');

      await expect(refreshButton).toBeVisible();
      await expect(refreshIcon).toBeVisible();

      await homePage.clickRefreshNotes();
      await homePage.waitForRefreshToComplete();

      await expect(refreshIcon).toBeVisible();
    });

    test('filters by full path and distinguishes notebooks with the same title', async ({ page }) => {
      const paths = ['/Team/First/Report', '/Team/Second/Report', '/Other/Report [20%]'];
      await page.routeWebSocket('**/ws', client => {
        const server = client.connectToServer();
        server.onMessage(message => {
          const reply = JSON.parse(message.toString());
          if (reply.op === 'NOTES_INFO') {
            reply.data.notes = paths.map((path, id) => ({ id: String(id), path }));
            client.send(JSON.stringify(reply));
          } else {
            client.send(message);
          }
        });
      });
      await page.reload();
      const list = page.locator('zeppelin-node-list');
      await expect(list.getByText('Other', { exact: true })).toBeVisible();

      await homePage.filterNotes('/TEAM/');
      const links = list.locator('.file a[href]');
      await expect(links).toHaveText(paths.slice(0, 2));
      await expect(links.nth(0)).toHaveAttribute('href', /#\/notebook\/0$/);
      await expect(links.nth(1)).toHaveAttribute('href', /#\/notebook\/1$/);
      await expect(list.locator('.folder')).toHaveCount(0);

      await homePage.filterNotes('[20%]');
      await expect(links).toHaveText([paths[2]]);
      await homePage.filterNotes('#missing');
      await expect(links).toHaveCount(0);

      await homePage.filterNotes('');
      await expect(list.getByText('Other', { exact: true })).toBeVisible();
    });

    test('When filter input receives special characters Then page should not crash', async ({ page }) => {
      // Given: The filter input is visible
      await expect(homePage.nodeList.filterInput).toBeVisible();

      // When: User types special characters that could break regex or URL encoding
      for (const specialInput of ['[test]', '*.note', '/folder/sub', 'a?b=c']) {
        await homePage.nodeList.filterInput.fill(specialInput);
        // Then: The page must still render without crashing — no blank screen, input remains editable.
        // Note: nz-tree may be hidden when the filter returns 0 results; that is valid behavior.
        await expect(page.locator('zeppelin-node-list')).toBeVisible();
        await expect(homePage.nodeList.filterInput).toBeEditable();
        await expect(homePage.nodeList.filterInput).toHaveValue(specialInput);
        await expect(page.locator('zeppelin-header')).toBeVisible();
      }

      // Clean up: clear the filter so other tests start fresh
      await homePage.nodeList.filterInput.fill('');
    });
  });
});
