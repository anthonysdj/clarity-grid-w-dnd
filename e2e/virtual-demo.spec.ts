import { expect, test } from '@playwright/test';
import { settled } from './settled';

/** Counts the `clr-dg-row` elements the page creates, drawn or not (window.__rowsBuilt). */
async function countRowsBuilt(page: import('@playwright/test').Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __rowsBuilt: number };
    w.__rowsBuilt = 0;
    const create = document.createElement.bind(document);
    document.createElement = ((tag: string, options?: ElementCreationOptions) => {
      if (tag.toLowerCase() === 'clr-dg-row') w.__rowsBuilt++;
      return create(tag, options);
    }) as typeof document.createElement;
  });
}

const rowsBuilt = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __rowsBuilt: number }).__rowsBuilt);

test('the Virtual scrolling tab opens 50,000 tasks quickly, building only the rows on screen', async ({ page }) => {
  await countRowsBuilt(page);
  await page.goto('/virtual');
  const rows = page.locator('.datagrid-rows clr-dg-row');
  await expect(rows.first()).toBeVisible();
  await expect(page.locator('dg-data-grid')).toHaveClass(/dg-virtual/);
  // Only the rows on screen and the buffer, never all of them: appfx used to build every row through its
  // paged template before switching to virtual (gridItems set before serverDrivenDatagrid).
  expect(await rowsBuilt(page)).toBeLessThan(200);

  await page.locator('.dg-pill').filter({ hasText: 'Completed' }).click();
  await expect(page.locator('.dg-filter-total-text')).toHaveText(/Showing \d+ of 50000/);
  expect(await rowsBuilt(page)).toBeLessThan(400);
});

test('picking All on the Tasks page builds only the rows on screen', async ({ page }) => {
  await countRowsBuilt(page);
  await page.goto('/tasks');
  await expect(page.locator('.datagrid-rows clr-dg-row').first()).toBeVisible();
  const before = await rowsBuilt(page);
  await page.locator('select.clr-page-size-select').selectOption({ label: 'All' });
  await expect(page.locator('dg-data-grid')).toHaveClass(/dg-virtual/);
  await settled(page);
  expect((await rowsBuilt(page)) - before).toBeLessThan(200);
});
