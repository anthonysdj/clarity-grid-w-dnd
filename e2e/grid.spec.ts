import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_API } from '../playwright.config';
import { settled } from './settled';

/*
 * Browser tests of the Tasks demo (1,000 tasks): sorting, "All" (virtual scrolling), filters,
 * bulk actions, saving. They read what's on screen, through the helpers below.
 */

const grid = (page: Page) => page.locator('dg-data-grid');
/** "Showing X of Y" above the grid. */
const total = (page: Page) => page.locator('.dg-filter-total-text');
const rows = (page: Page) => page.locator('.datagrid-rows clr-dg-row:not(.datagrid-row-loading)');

/** Header labels, left to right (the first line of each header: the rest is Clarity's screen-reader hint). */
async function headerLabels(page: Page): Promise<string[]> {
  const texts = await page
    .locator('.datagrid-header .datagrid-row-scrollable > clr-dg-column:not(.cdk-drag-preview, .cdk-drag-placeholder)')
    .allInnerTexts();
  return texts.map(t => t.split('\n')[0].trim());
}

/** The text of one column in the drawn rows, top to bottom (first line of each cell). */
async function column(page: Page, label: string): Promise<string[]> {
  const index = (await headerLabels(page)).indexOf(label);
  expect(index, `column ${label}`).toBeGreaterThanOrEqual(0);
  return rows(page).evaluateAll(
    (list, i) =>
      list.map(row => {
        const cell = row.querySelectorAll(':scope .datagrid-scrolling-cells > clr-dg-cell')[i] as HTMLElement | undefined;
        return (cell?.innerText ?? '').split('\n')[0].trim();
      }),
    index,
  );
}

/** Clicks a header to sort: once ascending, twice descending. Waits for the rows to settle. */
async function sortBy(page: Page, label: string, times = 1): Promise<void> {
  const header = page.locator('.datagrid-header clr-dg-column').filter({ hasText: label }).first();
  for (let i = 0; i < times; i++) {
    const before = (await header.getAttribute('aria-sort')) ?? '';
    await header.locator('button.datagrid-column-title').click();
    await expect(header).not.toHaveAttribute('aria-sort', before);
  }
  await settled(page);
}

async function pageSize(page: Page, label: string): Promise<void> {
  await page.locator('select.clr-page-size-select').selectOption({ label });
  if (label === 'All') await expect(grid(page)).toHaveClass(/dg-virtual/);
  else await expect(grid(page)).not.toHaveClass(/dg-virtual/);
  await settled(page);
}

async function lastPage(page: Page): Promise<void> {
  const button = page.locator('button.pagination-last');
  await button.click();
  await expect(button).toBeDisabled();
  await settled(page);
}

/** Virtual scrolling: scrolls the rows box to the bottom, again if drawing the last rows made it longer. */
async function scrollToBottom(page: Page): Promise<void> {
  const box = page.locator('.datagrid-content-virtual');
  await expect(async () => {
    await box.evaluate(el => (el.scrollTop = el.scrollHeight));
    await settled(page);
    expect(await box.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(1);
  }).toPass();
}

const numbers = (texts: string[]) => texts.map(Number);
const ascending = (list: number[]) => list.every((n, i) => i === 0 || list[i - 1] <= n);
const descending = (list: number[]) => list.every((n, i) => i === 0 || list[i - 1] >= n);

async function open(page: Page): Promise<void> {
  await page.goto('/tasks');
  await expect(rows(page).first()).toBeVisible();
}

/** The test API's saved settings for the Tasks screen, emptied: every test starts from the defaults. */
async function clearSavedSettings(request: APIRequestContext): Promise<void> {
  const response = await request.put(`${E2E_API}/api/context`, {
    data: { contextType: 'taskScreen', contextValue: '{}' },
  });
  expect(response.ok()).toBe(true);
}

test.beforeEach(async ({ page, request }) => {
  await clearSavedSettings(request);
  await open(page);
});

test.describe('sorting', () => {
  test('sorts every row, not just the page: page 1 has the smallest, the last page the largest', async ({ page }) => {
    await sortBy(page, 'Est. (h)');
    const first = numbers(await column(page, 'Est. (h)'));
    expect(ascending(first)).toBe(true);
    await lastPage(page);
    const last = numbers(await column(page, 'Est. (h)'));
    expect(ascending(last)).toBe(true);
    expect(Math.max(...first)).toBeLessThanOrEqual(Math.min(...last));
  });

  test('sorts descending on a second click', async ({ page }) => {
    await sortBy(page, 'Est. (h)', 2);
    expect(descending(numbers(await column(page, 'Est. (h)')))).toBe(true);
  });

  test('a click on another header sorts by that column at once', async ({ page }) => {
    await sortBy(page, 'Est. (h)');
    await sortBy(page, 'ID');
    const header = (label: string) => page.locator('.datagrid-header clr-dg-column').filter({ hasText: label }).first();
    await expect(header('ID')).toHaveAttribute('aria-sort', 'ascending');
    await expect(header('Est. (h)')).toHaveAttribute('aria-sort', 'none');
  });

  test('a third click brings back the original order, in pages and in All', async ({ page }) => {
    const original = await column(page, 'ID');
    await sortBy(page, 'Est. (h)', 3);
    expect(await column(page, 'ID')).toEqual(original);
    await pageSize(page, 'All');
    const all = (await column(page, 'ID')).slice(0, 10);
    await sortBy(page, 'Est. (h)', 3);
    expect((await column(page, 'ID')).slice(0, 10)).toEqual(all);
  });

  test('sorts people by name, the same in pages and in All', async ({ page }) => {
    await sortBy(page, 'Assigned to');
    const paged = await column(page, 'ID');
    const names = await column(page, 'Assigned to');
    expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);
    await pageSize(page, 'All');
    expect((await column(page, 'ID')).slice(0, 10)).toEqual(paged.slice(0, 10));
  });

  test('keeps empty values at the bottom both ways', async ({ page }) => {
    for (const times of [1, 2]) {
      await open(page);
      await sortBy(page, 'Status', times);
      expect((await column(page, 'Status'))[0]).not.toBe('No status');
      await lastPage(page);
      const statuses = await column(page, 'Status');
      expect(statuses.at(-1)).toBe('No status');
    }
  });

  test('keeps empty values at the bottom in All too', async ({ page }) => {
    await pageSize(page, 'All');
    for (const times of [1, 1]) {
      await sortBy(page, 'Status', times);
      await scrollToBottom(page);
      expect((await column(page, 'Status')).at(-1)).toBe('No status');
    }
  });
});

test.describe('All (virtual scrolling)', () => {
  test('switches to virtual scrolling and back to pages, keeping the sort', async ({ page }) => {
    await sortBy(page, 'Est. (h)');
    await pageSize(page, 'All');
    await expect(grid(page)).toHaveClass(/dg-virtual/);
    expect(ascending(numbers(await column(page, 'Est. (h)')))).toBe(true);

    await pageSize(page, '25');
    await expect(grid(page)).not.toHaveClass(/dg-virtual/);
    await expect(rows(page)).toHaveCount(25);
    expect(ascending(numbers(await column(page, 'Est. (h)')))).toBe(true);
  });

  test('draws only the rows on screen, all equally tall, without gaps or overlap', async ({ page }) => {
    await pageSize(page, 'All');
    expect(await rows(page).count()).toBeLessThan(200);
    for (const where of ['top', 'bottom']) {
      if (where === 'bottom') await scrollToBottom(page);
      const boxes = await rows(page).evaluateAll(list =>
        list.map(r => r.getBoundingClientRect()).map(b => ({ top: b.top, height: b.height })),
      );
      // Every row but the first has a 1px top border: they're 1px taller, and all alike.
      const heights = new Set(boxes.slice(1).map(b => Math.round(b.height)));
      expect(heights.size, `${where}: row heights ${[...heights].join(', ')}`).toBe(1);
      for (let i = 1; i < boxes.length; i++) {
        expect(Math.abs(boxes[i].top - (boxes[i - 1].top + boxes[i - 1].height)), `${where}: row ${i}`).toBeLessThan(2);
      }
    }
  });

  test('shows subtitles and multi-line cells', async ({ page }) => {
    await pageSize(page, 'All');
    const title = rows(page).first().locator('.datagrid-scrolling-cells > clr-dg-cell').nth(1);
    await expect(title.locator('.content-cell-subtext')).toBeVisible();
    const labels = rows(page).first().locator('.datagrid-scrolling-cells > clr-dg-cell').nth(8);
    const lines = await labels.locator('.content-cell-link').count();
    if (lines > 1) await expect(labels.locator('.content-cell-link').nth(lines - 1)).toBeVisible();
  });

  test('the scroll area fits every row, and the last one is fully visible at the bottom', async ({ page }) => {
    await pageSize(page, 'All');
    const rowHeight = await rows(page).nth(1).evaluate(r => r.getBoundingClientRect().height);
    const spacer = await page.locator('.datagrid-content-virtual-spacer').evaluate(s => s.getBoundingClientRect().height);
    expect(spacer).toBeGreaterThanOrEqual(1000 * Math.round(rowHeight) - 1);
    await scrollToBottom(page);
    await expect(rows(page).last().locator('.datagrid-scrolling-cells > clr-dg-cell').first()).toBeVisible();
    const box = await page.locator('.datagrid-content-virtual').boundingBox();
    const last = await rows(page).last().boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(box!.y + box!.height + 1);
  });

  test('the Actions header sits over its cells', async ({ page }) => {
    await pageSize(page, 'All');
    const header = await page.locator('.datagrid-header clr-dg-column.dg-actions-column').boundingBox();
    const cell = await rows(page).first().locator('clr-dg-cell:has(dg-row-actions)').boundingBox();
    expect(Math.abs(header!.x - cell!.x)).toBeLessThan(2);
    expect(Math.abs(header!.width - cell!.width)).toBeLessThan(2);
  });

  test('columns line up with their headers', async ({ page }) => {
    await pageSize(page, 'All');
    const headers = await page
      .locator('.datagrid-header .datagrid-row-scrollable > clr-dg-column')
      .evaluateAll(list => list.map(h => Math.round(h.getBoundingClientRect().left)));
    const cells = await rows(page)
      .first()
      .locator('.datagrid-scrolling-cells > clr-dg-cell')
      .evaluateAll(list => list.map(c => Math.round(c.getBoundingClientRect().left)));
    expect(cells).toHaveLength(headers.length);
    cells.forEach((left, i) => expect(Math.abs(left - headers[i]), `column ${i}`).toBeLessThan(2));
  });

  test('resizing a column shows the dotted line over the rows, and hides it after', async ({ page }) => {
    await pageSize(page, 'All');
    const handle = page.locator('.datagrid-header clr-dg-column').nth(2).locator('.datagrid-column-handle');
    const at = (await handle.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x + 40, at.y + at.height / 2, { steps: 5 });
    // Clarity's own line is clipped to the header in virtual mode: the grid draws a copy over the rows.
    const line = page.locator('.dg-resize-line');
    await expect(line).toBeVisible();
    const box = (await line.boundingBox())!;
    const rowsBox = (await page.locator('.datagrid-content-virtual').boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan(rowsBox.y + rowsBox.height - 2);
    expect(Math.abs(box.x - (at.x + 40 - at.width / 2))).toBeLessThan(at.width);
    await page.mouse.up();
    await expect(line).toBeHidden();
  });

  test('a small table scrolls virtually too', async ({ page }) => {
    await page.locator('.dg-pill').filter({ hasText: 'No status' }).click();
    await expect(total(page)).toHaveText('Showing 27 of 1000');
    await pageSize(page, 'All');
    await expect(grid(page)).toHaveClass(/dg-virtual/);
    await expect(rows(page)).toHaveCount(27);
  });
});

/** Drags the second header past the fourth, and checks it moved and left nothing behind. */
async function dragSecondHeader(page: Page): Promise<void> {
  const headers = page.locator('.datagrid-header .datagrid-row-scrollable > clr-dg-column');
  const before = await headerLabels(page);
  const from = (await headers.nth(1).boundingBox())!;
  const to = (await headers.nth(3).boundingBox())!;
  const x = from.x + from.width / 2;
  const y = from.y + 4;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y, { steps: 4 });
  await page.mouse.move(to.x + to.width - 10, y, { steps: 10 });
  await expect(page.locator('.datagrid-header .cdk-drag-placeholder')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator('.cdk-drag-preview, .cdk-drag-placeholder, body > clr-dg-column')).toHaveCount(0);
  await settled(page);
  const after = await headerLabels(page);
  expect(after).not.toEqual(before);
  expect(new Set(after)).toEqual(new Set(before));
}

test.describe('dragging headers after a switch between All and pages', () => {
  let errors: string[];
  test.beforeEach(({ page }) => {
    errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
  });
  test.afterEach(() => expect(errors).toEqual([]));

  test('Reset to defaults from All', async ({ page }) => {
    await pageSize(page, 'All');
    await dragSecondHeader(page);
    await page.locator('.dg-toolbar-actions button:has(cds-icon[shape="cog"])').click();
    await page.getByRole('button', { name: 'Reset to defaults' }).click();
    await expect(grid(page)).not.toHaveClass(/dg-virtual/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.dg-column-menu')).toHaveCount(0);
    await settled(page);
    await dragSecondHeader(page);
  });

  test('by the page size', async ({ page }) => {
    await dragSecondHeader(page);
    await pageSize(page, 'All');
    await dragSecondHeader(page);
    await pageSize(page, '50');
    await dragSecondHeader(page);
  });
});

test.describe('filters', () => {
  for (const size of ['25', 'All']) {
    test(`a pill narrows and widens the rows (${size})`, async ({ page }) => {
      if (size === 'All') await pageSize(page, 'All');
      const pill = page.locator('.dg-pill').filter({ hasText: 'Completed' });
      await pill.click();
      await expect(total(page)).toHaveText('Showing 400 of 1000');
      expect(new Set(await column(page, 'Status'))).toEqual(new Set(['Completed']));
      await pill.click();
      await expect(total(page)).toHaveText('Showing 1000 of 1000');
      expect(new Set(await column(page, 'Status')).size).toBeGreaterThan(1);
    });
  }

  test('picking a team member shows their rows, and removing the chip brings the rest back', async ({ page }) => {
    await page.getByRole('button', { name: 'Team member', exact: true }).click();
    const list = page.getByRole('dialog', { name: 'Team member' });
    await list.getByRole('searchbox').fill('Gabriel Kim');
    const option = list.locator('.dg-member-option');
    await expect(option).toHaveCount(1);
    const count = await option.locator('.dg-member-count').innerText();
    await option.getByRole('checkbox').check();
    await expect(total(page)).toHaveText(`Showing ${count} of 1000`);
    await list.getByRole('button', { name: 'Remove Gabriel Kim' }).click();
    await expect(total(page)).toHaveText('Showing 1000 of 1000');
  });

  test('a click on the search icon or a keyword goes to the input, and keeps the keywords', async ({ page }) => {
    const input = page.getByRole('searchbox', { name: 'Search rows' });
    const keywords = page.locator('.dg-search-keyword');
    for (const word of ['task', 'a']) {
      await input.fill(word);
      await input.press('Enter');
    }
    for (const part of [page.locator('.dg-search-icon'), keywords.first().locator('> span')]) {
      await input.blur();
      await part.click();
      await expect(input).toBeFocused();
      await expect(keywords).toHaveCount(2);
    }
    await page.getByRole('button', { name: 'Remove keyword a', exact: true }).click();
    await expect(keywords).toHaveText(['task']);
  });

  test('the search finds rows and the total follows', async ({ page }) => {
    await page.getByPlaceholder('Search').fill('Gabriel Kim');
    await expect(total(page)).not.toHaveText('Showing 1000 of 1000');
    // Every row shown mentions him: as author, or among the people assigned (a cell lists them one a line).
    const texts = await rows(page).allInnerTexts();
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every(t => t.includes('Gabriel Kim'))).toBe(true);
  });
});

test.describe('right-click menu', () => {
  const menu = (page: Page) => page.locator('.dg-row-menu');
  const highlighted = (page: Page) => page.locator('clr-dg-row.dg-context-row');
  /** The row's ID cell: where the tests right-click. */
  const idCell = (page: Page, index: number) => rows(page).nth(index).locator('.datagrid-scrolling-cells > clr-dg-cell').first();

  test("opens at the pointer with the row's actions, and Delete removes that row", async ({ page }) => {
    const cell = idCell(page, 2);
    const id = (await cell.innerText()).trim();
    const box = (await cell.boundingBox())!;
    const at = { x: box.x + 20, y: box.y + box.height / 2 };
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await expect(menu(page)).toBeVisible();
    await expect(menu(page)).toBeVisible();
    expect(await menu(page).getAttribute('aria-label')).toContain(`Actions for ${id} `);
    await expect(menu(page).getByRole('menuitem')).toHaveText(['View', 'Edit', 'Delete']);
    await expect(highlighted(page)).toHaveCount(1);
    const panel = (await menu(page).boundingBox())!;
    expect(Math.abs(panel.x - at.x)).toBeLessThan(2);
    expect(Math.abs(panel.y - at.y)).toBeLessThan(2);
    await menu(page).getByRole('menuitem', { name: 'Delete' }).click();
    await expect(menu(page)).toBeHidden();
    await expect(highlighted(page)).toHaveCount(0);
    await expect(total(page)).toHaveText('Showing 999 of 999');
    expect(await column(page, 'ID')).not.toContain(id);
  });

  test("the row's outline is drawn over its sticky cells, the checkbox and Actions ones too", async ({ page }) => {
    await idCell(page, 1).click({ button: 'right' });
    await expect(highlighted(page)).toHaveCount(1);
    // The outline ignores the pointer, and the open menu has a backdrop: let only the row's own layers be hit.
    await page.addStyleTag({
      content: '.cdk-overlay-container { display: none !important; } .dg-context-row::after { pointer-events: auto !important; }',
    });
    const onTop = await highlighted(page).evaluate(row => {
      const bottom = row.getBoundingClientRect().bottom - 0.5;
      const sticky = [row.querySelector('.datagrid-row-sticky')!, row.querySelector('clr-dg-cell:has(dg-row-actions)')!];
      return sticky.map(cell => {
        const { left, width } = cell.getBoundingClientRect();
        // The outline belongs to the row, so a hit on it gives the row itself, not a cell.
        return document.elementFromPoint(left + width / 2, bottom) === row;
      });
    });
    expect(onTop).toEqual([true, true]);
  });

  test('stays on screen near the bottom right corner', async ({ page }) => {
    const viewport = page.viewportSize()!;
    // The bottom right corner of the last row's Actions cell: the right edge of the grid.
    const actions = rows(page).last().locator('clr-dg-cell:has(dg-row-actions)');
    await actions.scrollIntoViewIfNeeded();
    const box = (await actions.boundingBox())!;
    const at = { x: box.x + box.width - 3, y: box.y + box.height - 3 };
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await expect(menu(page)).toBeVisible();
    const panel = (await menu(page).boundingBox())!;
    expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width);
    expect(panel.y + panel.height).toBeLessThanOrEqual(viewport.height);
    // No room on the right: it opens to the left of the pointer.
    expect(panel.x + panel.width).toBeLessThanOrEqual(at.x + 2);
  });

  test('the keyboard opens it, moves through it and closes it', async ({ page }) => {
    const cell = idCell(page, 0);
    await cell.evaluate(el => {
      (el as HTMLElement).tabIndex = -1;
      (el as HTMLElement).focus();
    });
    await page.keyboard.press('Shift+F10');
    await expect(menu(page).getByRole('menuitem', { name: 'View' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(menu(page).getByRole('menuitem', { name: 'Delete' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect(cell).toBeFocused();
    // Opened and closed at once, without moving: one Escape (user's NVDA test needed two).
    await page.keyboard.press('Shift+F10');
    await expect(menu(page).getByRole('menuitem', { name: 'View' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect(cell).toBeFocused();
  });

  test('in All, finds the right row after scrolling, and scrolling closes it', async ({ page }) => {
    await pageSize(page, 'All');
    const box = page.locator('.datagrid-content-virtual');
    await box.evaluate(el => (el.scrollTop = el.scrollHeight / 2));
    await settled(page);
    const cell = idCell(page, 3);
    const id = (await cell.innerText()).trim();
    await cell.click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    expect(await menu(page).getAttribute('aria-label')).toContain(`Actions for ${id} `);
    await box.evaluate(el => (el.scrollTop += 100));
    await expect(menu(page)).toBeHidden();
    await expect(highlighted(page)).toHaveCount(0);
  });

  test("Shift+right-click and links keep the browser's menu, and the selection stays", async ({ page }) => {
    await rows(page).nth(0).locator('input[type=checkbox]').check({ force: true });
    const selectedRows = page.locator('clr-dg-row.datagrid-selected');
    await expect(selectedRows).toHaveCount(1);
    const prevented = (target: ReturnType<typeof idCell>, shiftKey: boolean) =>
      target.evaluate((el, shift) => {
        const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, shiftKey: shift });
        el.dispatchEvent(event);
        return event.defaultPrevented;
      }, shiftKey);
    expect(await prevented(idCell(page, 1), true)).toBe(false);
    expect(await prevented(rows(page).nth(1).locator('a[href^="mailto:"]').first(), false)).toBe(false);
    await expect(menu(page)).toBeHidden();
    expect(await prevented(idCell(page, 1), false)).toBe(true);
    await expect(menu(page)).toBeVisible();
    await expect(selectedRows).toHaveCount(1);
  });
});

test('Back to top appears once scrolled down and brings the first row back, in pages and in All', async ({ page }) => {
  const backToTop = page.getByRole('button', { name: 'Back to top' });
  for (const size of ['100', 'All']) {
    await pageSize(page, size);
    await expect(backToTop).toBeHidden();
    const box = page.locator(size === 'All' ? '.datagrid-content-virtual' : '.datagrid');
    await box.evaluate(el => (el.scrollTop = 1500));
    await expect(backToTop).toBeVisible();
    // Above the footer.
    const button = (await backToTop.boundingBox())!;
    const footer = (await page.locator('.datagrid-footer').boundingBox())!;
    expect(button.y + button.height).toBeLessThan(footer.y);
    await backToTop.click();
    await expect.poll(() => box.evaluate(el => el.scrollTop)).toBe(0);
    await expect(backToTop).toBeHidden();
  }
});

test('Back to top leaves room under the last row, so it never covers it', async ({ page }) => {
  await pageSize(page, '100');
  const box = page.locator('.datagrid');
  const backToTop = page.getByRole('button', { name: 'Back to top' });
  await box.evaluate(el => (el.scrollTop = el.scrollHeight));
  await expect(backToTop).toBeVisible();
  // The room comes with the button: scroll to the new bottom.
  await box.evaluate(el => (el.scrollTop = el.scrollHeight));
  await settled(page);
  const last = (await rows(page).last().boundingBox())!;
  const button = (await backToTop.boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(button.y);
});

test('screen readers hear the rows a new page shows', async ({ page }) => {
  await pageSize(page, '100');
  await expect(page.locator('.cdk-live-announcer-element')).toHaveText(/^Rows 1 to 100 of \d+$/);
});

test('the grid has a name for screen readers', async ({ page }) => {
  await expect(page.getByRole('grid', { name: 'Tasks' })).toHaveCount(1);
});

test('resizing a column leaves the other headers in place and the grid unscrolled', async ({ page }) => {
  // Narrow, so the grid scrolls sideways: dragged as an item of appfx's header list, the handle used to scroll it.
  await page.setViewportSize({ width: 900, height: 700 });
  const headers = page.locator('.datagrid-header clr-dg-column');
  const lefts = () => headers.evaluateAll(list => list.map(h => Math.round(h.getBoundingClientRect().left)));
  const scrollLeft = () => page.locator('.datagrid').evaluate(el => el.scrollLeft);
  const header = headers.nth(2);
  const width = (await header.boundingBox())!.width;
  const before = await lefts();
  const at = (await header.locator('.datagrid-column-handle').boundingBox())!;
  const y = at.y + at.height / 2;
  const edge = (await page.locator('.datagrid').boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, y);
  await page.mouse.down();
  // Over the next headers, to the grid's right edge, and a little more there.
  await page.mouse.move(edge.x + edge.width - 6, y, { steps: 20 });
  await page.mouse.move(edge.x + edge.width - 3, y, { steps: 10 });
  expect(await lefts()).toEqual(before);
  expect(await scrollLeft()).toBe(0);
  await expect(header).toBeVisible();
  await page.mouse.up();
  await settled(page);
  expect((await header.boundingBox())!.width).toBeGreaterThan(width);
});

test.describe('keyboard (WAI-ARIA grid pattern)', () => {
  /** Whether the focus is in the grid: its cells, or its scroll boxes (which wrap the grid's role element). */
  const inGrid = (page: Page) =>
    page.evaluate(() => !!document.activeElement?.closest('[role="grid"], .datagrid, .datagrid-content-virtual'));

  test('the grid is one Tab stop: the arrows go cell to cell, Tab leaves and comes back', async ({ page }) => {
    await feature(page, 'Pin rows to the top', true);
    const row = rows(page).first();
    // The focus stays on the cells, not their controls: screen readers keep their interactive mode there.
    const checkboxCell = row.locator('.datagrid-select');
    const pinCell = row.locator('clr-dg-cell:has(dg-pin-cell)');
    const idCell = row.locator('.datagrid-scrolling-cells > clr-dg-cell').nth(1);
    await idCell.click();
    await page.keyboard.press('ArrowLeft');
    await expect(pinCell).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(checkboxCell).toBeFocused();
    // Space on the checkbox's cell ticks it, and again unticks it; the focus stays on the cell.
    await page.keyboard.press('Space');
    await expect(row.locator('input[type=checkbox]')).toBeChecked();
    await page.keyboard.press('Space');
    await expect(row.locator('input[type=checkbox]')).not.toBeChecked();
    await expect(checkboxCell).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(idCell).toBeFocused();
    // Out of the grid in one press, and back to the same cell.
    await page.keyboard.press('Tab');
    expect(await inGrid(page)).toBe(false);
    await page.keyboard.press('Shift+Tab');
    await expect(idCell).toBeFocused();
    // Shift+Space selects the row.
    await page.keyboard.press('Shift+Space');
    await expect(rows(page).first()).toHaveClass(/datagrid-selected/);
  });

  for (const size of ['100', 'All']) {
    test(`Tab still reaches the grid after a filter takes out the row last used (${size})`, async ({ page }) => {
      await pageSize(page, size);
      // Seen from the first row's status: a pill for another one filters that row out.
      const status = (await column(page, 'Status'))[0];
      await rows(page).first().locator('.datagrid-scrolling-cells > clr-dg-cell').first().click();
      const other = status === 'Completed' ? 'Not Started' : 'Completed';
      await page.locator('.dg-pill').filter({ hasText: other }).click();
      await settled(page);
      await page.locator('.dg-settings-trigger').focus();
      await page.keyboard.press('Tab');
      expect(await inGrid(page)).toBe(true);
    });
  }

  test('Tab from the cog lands on the select-all cell, with a focus ring; Space ticks it', async ({ page }) => {
    await page.locator('.dg-settings-trigger').focus();
    await page.keyboard.press('Tab');
    const selectAll = page.locator('.datagrid-header .datagrid-select');
    await expect(selectAll).toBeFocused();
    expect(await selectAll.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');
    await page.keyboard.press('Space');
    await expect(selectAll.locator('input')).toBeChecked();
  });

  for (const size of ['100', 'All']) {
    test(`Tab from the grid's stop leaves the grid, not into its scroll box (${size})`, async ({ page }) => {
      await pageSize(page, size);
      // Its stop at first: the header's select-all cell.
      const stop = page.locator('.datagrid-header [role="columnheader"]').first();
      await stop.focus();
      await page.keyboard.press('Shift+Tab');
      expect(await inGrid(page)).toBe(false);
      await page.keyboard.press('Tab');
      await expect(stop).toBeFocused();
      await page.keyboard.press('Tab');
      expect(await inGrid(page)).toBe(false);
    });
  }

  for (const size of ['100', 'All']) {
    test(`Arrow Down goes on past the rows first drawn, keeping the focus (${size})`, async ({ page }) => {
      await pageSize(page, size);
      const focusedRow = () =>
        page.evaluate(() => {
          const cell = document.activeElement?.closest('[role="gridcell"]');
          return cell ? Number(cell.closest('[role="row"]')?.getAttribute('aria-rowindex')) : null;
        });
      await rows(page).first().locator('.datagrid-scrolling-cells > clr-dg-cell').first().click();
      const start = await focusedRow();
      expect(start).toBeGreaterThan(0);
      // Past what was drawn (in All, past the virtual scroller's first rows): focus lost after ~40 (user's report).
      for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowDown');
      await expect.poll(focusedRow).toBe(start! + 80);
    });
  }

  test('a cell with several links: Enter goes in, the arrows move between them, Escape comes out', async ({ page }) => {
    const cells = page.locator('clr-dg-row .datagrid-scrolling-cells > clr-dg-cell');
    const index = await cells.evaluateAll(list => list.findIndex(c => c.querySelectorAll('a[href]').length > 1));
    expect(index).toBeGreaterThan(0);
    const cell = cells.nth(index);
    const links = cell.locator('a[href]');
    await cells.nth(index - 1).click({ position: { x: 3, y: 3 } });
    await page.keyboard.press('ArrowRight');
    await expect(cell).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(links.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(links.nth(1)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(cell).toBeFocused();
  });

  test('a header: Enter sorts and the focus stays; F2 goes in, Tab to the filter, Escape out', async ({ page }) => {
    const id = page.locator('.datagrid-header clr-dg-column').filter({ hasText: 'ID' }).first();
    await rows(page).first().locator('.datagrid-scrolling-cells > clr-dg-cell').first().click();
    await page.keyboard.press('ArrowUp');
    await expect(id).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(id).toHaveAttribute('aria-sort', 'ascending');
    await expect(id).toBeFocused();
    await page.keyboard.press('F2');
    await expect(id.locator('button.datagrid-column-title')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(id.locator('.datagrid-filter-toggle')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(id).toBeFocused();
  });
});

test('a link reached from the keyboard shows where the focus is', async ({ page }) => {
  const link = rows(page).first().locator('dg-content-cell a[href]').first();
  const cell = link.locator('xpath=ancestor::clr-dg-cell[1]');
  const before = cell.locator('xpath=preceding-sibling::clr-dg-cell[1]');
  await before.click({ position: { x: 3, y: 3 } });
  await page.keyboard.press('ArrowRight');
  await expect(cell).toBeFocused();
  // F2 goes into the cell (Enter would follow the link).
  await page.keyboard.press('F2');
  await expect(link).toBeFocused();
  const look = await link.evaluate(a => {
    const style = getComputedStyle(a);
    return { outline: style.outlineStyle, underline: style.textDecorationLine };
  });
  expect(look).toEqual({ outline: 'solid', underline: 'underline' });
});

test('the total, Refresh and the cog are evenly apart', async ({ page }) => {
  // Without a search, the total shares the line with the buttons; without bulk actions and Save, Refresh is
  // the total's neighbour.
  await feature(page, 'Search', false);
  await feature(page, 'Bulk actions', false);
  await feature(page, 'Manual save (Save / Discard)', false);
  const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
  const totalText = await box('.dg-filter-total-text');
  const refreshIcon = await box('.dg-refresh-button cds-icon');
  const refreshLabel = await box('.dg-refresh-button .dg-refresh-label');
  const cogIcon = await box('.dg-settings-trigger cds-icon');
  const before = refreshIcon.x - (totalText.x + totalText.width);
  const after = cogIcon.x - (refreshLabel.x + refreshLabel.width);
  expect(Math.abs(before - after)).toBeLessThanOrEqual(2);
});

test('a click in a cell leaves no focus outline', async ({ page }) => {
  const cell = rows(page).nth(1).locator('.datagrid-scrolling-cells > clr-dg-cell').nth(2);
  const outline = () =>
    page.evaluate(() => {
      const focused = document.activeElement?.closest('.datagrid-cell');
      return focused ? getComputedStyle(focused).outlineStyle : null;
    });
  await cell.click();
  expect(await outline()).toBe('none');
  // The arrow keys move the focus with the outline back.
  await page.keyboard.press('ArrowRight');
  await expect.poll(outline).not.toBe('none');
  expect(await outline()).not.toBeNull();
});

test.describe('saving', () => {
  test('a saved sort comes back after a reload', async ({ page }) => {
    await sortBy(page, 'Est. (h)', 2);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await page.reload();
    await expect(rows(page).first()).toBeVisible();
    expect(descending(numbers(await column(page, 'Est. (h)')))).toBe(true);
  });
});

test('a narrow window keeps the footer on screen', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await pageSize(page, 'All');
  const footer = await page.locator('clr-dg-footer').boundingBox();
  expect(footer!.y + footer!.height).toBeLessThanOrEqual(700);
});

/** Where the header's loading bar (its ::after) really is: a stand-in with the same position, laid out in its place. */
async function loadingBarBottom(page: Page): Promise<{ bar: number; header: number }> {
  return page.locator('.datagrid-header').evaluate(header => {
    const after = getComputedStyle(header, '::after');
    const probe = document.createElement('div');
    probe.style.cssText = `position: ${after.position}; inset: ${after.inset}; height: ${after.height}`;
    header.appendChild(probe);
    const bar = probe.getBoundingClientRect().bottom;
    probe.remove();
    return { bar, header: header.getBoundingClientRect().bottom };
  });
}

test.describe('Refresh', () => {
  for (const size of ['25', 'All']) {
    test(`the loading bar runs along the bottom of the header (${size})`, async ({ page }) => {
      await pageSize(page, size);
      await page.getByRole('button', { name: 'Refresh' }).click();
      await expect(grid(page)).toHaveClass(/dg-loading/);
      const { bar, header } = await loadingBarBottom(page);
      expect(Math.abs(bar - header)).toBeLessThan(1);
      await expect(grid(page)).not.toHaveClass(/dg-loading/);
    });
  }
});

/**
 * Opens the demo's Features panel. It pushes the grid down (and can add a page scrollbar, narrowing the grid):
 * open it before measuring anything that's compared after a switch.
 */
async function openFeatures(page: Page): Promise<void> {
  const panel = page.locator('details.features');
  if (!(await panel.evaluate(d => (d as HTMLDetailsElement).open))) await panel.locator('summary').click();
  await settled(page);
}

/** Switches a feature in the demo's Features panel (kept in the browser's localStorage). */
async function feature(page: Page, label: string, on: boolean): Promise<void> {
  await openFeatures(page);
  const box = page.locator('details.features').getByLabel(label, { exact: true });
  if (on) await box.check();
  else await box.uncheck();
  await settled(page);
}

/** The left edge of each header, and of each cell in the first row. */
async function columnEdges(page: Page): Promise<{ headers: number[]; cells: number[] }> {
  const headers = await page
    .locator('.datagrid-header .datagrid-row-scrollable > clr-dg-column:not(.cdk-drag-preview, .cdk-drag-placeholder)')
    .evaluateAll(list => list.map(h => Math.round(h.getBoundingClientRect().left)));
  const cells = await rows(page)
    .first()
    .locator('.datagrid-scrolling-cells > clr-dg-cell')
    .evaluateAll(list => list.map(c => Math.round(c.getBoundingClientRect().left)));
  return { headers, cells };
}

test.describe('loading more tasks', () => {
  const button = (page: Page, name: string) => page.locator('dg-load-bar').getByRole('button', { name, exact: true });

  test('Load more, Load all and Stop fetch the rest while the rows stay in use', async ({ page }) => {
    await expect(total(page)).toHaveText(/of 1,?000\b/);
    await button(page, 'Load more').click();
    await expect(total(page)).toHaveText(/of 2,?000\b/);
    await button(page, 'Load all').click();
    await expect(grid(page)).not.toHaveClass(/dg-loading/);
    await button(page, 'Stop').click();
    await expect(total(page)).toHaveText(/of 3,?000\b/);
    await button(page, 'Load all').click();
    await expect(total(page)).toHaveText(/of 4,?400\b/);
    await expect(page.locator('dg-load-bar')).toContainText(/All 4,?400 rows loaded/);
    await expect(page.locator('dg-load-bar button')).toHaveCount(0);
  });

  test('in virtual scrolling, more rows make the list longer and leave the scroll position alone', async ({ page }) => {
    await pageSize(page, 'All');
    const box = page.locator('.datagrid-content-virtual');
    await scrollToBottom(page);
    const before = await box.evaluate(el => ({ top: el.scrollTop, height: el.scrollHeight }));
    await button(page, 'Load more').click();
    await expect(total(page)).toHaveText(/of 2,?000\b/);
    await settled(page);
    const after = await box.evaluate(el => ({ top: el.scrollTop, height: el.scrollHeight }));
    expect(after.height).toBeGreaterThan(before.height * 1.9);
    expect(Math.abs(after.top - before.top)).toBeLessThan(2);
  });

  test('in one request, every task is there and the buttons are gone; switched off, 1,000 and the buttons', async ({ page }) => {
    await feature(page, 'Load all tasks in one request', true);
    await expect(total(page)).toHaveText(/of 4,?400\b/);
    await expect(page.locator('dg-load-bar')).toHaveCount(0);
    await feature(page, 'Load all tasks in one request', false);
    await expect(total(page)).toHaveText(/of 1,?000\b/);
    await expect(button(page, 'Load more')).toBeVisible();
  });

  test('the buttons can be switched off', async ({ page }) => {
    await expect(button(page, 'Load more')).toBeVisible();
    await feature(page, 'Load more / Load all buttons', false);
    await expect(page.locator('dg-load-bar')).toHaveCount(0);
  });

  test('"Always load all tasks" loads them by itself, also after a reload', async ({ page }) => {
    await feature(page, 'Always load all tasks', true);
    await expect(total(page)).toHaveText(/of 4,?400\b/);
    await page.reload();
    await expect(total(page)).toHaveText(/of 4,?400\b/);
  });
});

test('the columns fit beside the rows\' scrollbar, and still do in a slightly narrower window', async ({ page }) => {
  // The header's right edges: the last column's should meet the sticky Actions column, not run under it.
  const overlap = () =>
    page
      .locator('.datagrid-header .datagrid-row-scrollable > clr-dg-column')
      .evaluateAll(list => list.at(-2)!.getBoundingClientRect().right - list.at(-1)!.getBoundingClientRect().left);
  await settled(page);
  expect(Math.abs(await overlap())).toBeLessThan(2);
  await page.setViewportSize({ width: 1580, height: 900 });
  await expect(async () => expect(Math.abs(await overlap())).toBeLessThan(2)).toPass();
  await settled(page);
  const { headers, cells } = await columnEdges(page);
  cells.forEach((left, i) => expect(Math.abs(left - headers[i]), `column ${i}`).toBeLessThan(2));
});

test.describe('feature switches', () => {
  test('without column resizing there are no handles to drag or tab to, and they come back', async ({ page }) => {
    const handles = page.locator('.datagrid-header clr-dg-column .datagrid-column-handle');
    await openFeatures(page);
    expect(await handles.count()).toBeGreaterThan(0);
    await expect(handles.first()).toBeVisible();

    await feature(page, 'Column resizing', false);
    await expect(grid(page)).toHaveClass(/dg-no-resize/);
    // Hidden (display: none), so neither the pointer nor Tab reaches them. Not a drag on the header edge:
    // without a handle, that's a drag of the header itself, which reorders the columns.
    await expect(page.locator('.datagrid-header .datagrid-column-handle:visible')).toHaveCount(0);

    await feature(page, 'Column resizing', true);
    await expect(handles.first()).toBeVisible();
  });

  test('pinned rows go to the top, line up with the header, and stay pinned after a reload and in All', async ({
    page,
  }) => {
    // Narrow enough for the columns to scroll sideways.
    await page.setViewportSize({ width: 900, height: 700 });
    await feature(page, 'Pin rows to the top', true);
    const pinHeader = page.locator('.datagrid-header clr-dg-column.dg-pin-column');
    await expect(pinHeader).toHaveCount(1);
    expect((await pinHeader.boundingBox())!.width).toBeLessThan(48);
    const pins = page.locator('.dg-pin-button');
    // Faint until the row is hovered.
    await expect(pins.nth(2)).toHaveCSS('opacity', '0');
    await rows(page).nth(2).hover();
    await expect(pins.nth(2)).toHaveCSS('opacity', '1');
    const id = (await column(page, 'ID'))[2];
    await pins.nth(2).click();
    await settled(page);
    expect((await column(page, 'ID'))[0]).toBe(id);
    await expect(rows(page).first()).toHaveAttribute('data-dg-pinned', '');
    await expect(page.locator('clr-dg-row[data-dg-pinned]')).toHaveCount(1);
    const edges = await columnEdges(page);
    expect(edges.cells).toEqual(edges.headers);
    // Pressed, the pin cell takes the row's colour, like Clarity's own checkbox cell.
    const pressed = rows(page).nth(3);
    await pressed.locator('.datagrid-scrolling-cells > clr-dg-cell').nth(2).hover();
    await page.mouse.down();
    const colours = await pressed.evaluate(row =>
      [row.querySelector('clr-dg-cell:has(dg-pin-cell)'), row.querySelector('.datagrid-row-sticky')].map(el =>
        el ? getComputedStyle(el).backgroundColor : null,
      ),
    );
    await page.mouse.up();
    expect(colours[0]).not.toBeNull();
    expect(colours[0]).toBe(colours[1]);
    // Its header shows a pin (drawn by CSS: appfx headers hold only text).
    expect(await pinHeader.evaluate(h => getComputedStyle(h, '::after').maskImage)).toContain('data:image/svg+xml');
    // Solid while rows are pinned.
    await expect(grid(page)).toHaveClass(/dg-has-pins/);
    // Scrolled sideways, the pins stay in view, just after the selection checkboxes, header and rows alike.
    const pinLeft = async () => ({
      header: Math.round((await pinHeader.boundingBox())!.x),
      cell: Math.round((await rows(page).first().locator('clr-dg-cell:has(dg-pin-cell)').boundingBox())!.x),
      checkbox: Math.round(
        await rows(page)
          .first()
          .locator('.datagrid-row-sticky')
          .first()
          .evaluate(el => el.getBoundingClientRect().right),
      ),
    });
    const before = await pinLeft();
    await page.locator('.datagrid').evaluate(el => (el.scrollLeft = 400));
    await settled(page);
    expect(await page.locator('.datagrid').evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    const after = await pinLeft();
    expect(after).toEqual(before);
    // A shadow to its right while scrolled, so the cells slide under it.
    await expect(grid(page)).toHaveClass(/dg-scrolled-x/);
    expect(await pinHeader.evaluate(h => getComputedStyle(h).boxShadow)).not.toBe('none');
    expect(Math.abs(after.cell - after.checkbox)).toBeLessThanOrEqual(1);
    await expect(pins.first()).toBeVisible();
    await page.locator('.datagrid').evaluate(el => (el.scrollLeft = 0));
    await expect(grid(page)).not.toHaveClass(/dg-scrolled-x/);
    // Sorting keeps it on top.
    await sortBy(page, 'ID', 2);
    expect((await column(page, 'ID'))[0]).toBe(id);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.reload();
    await expect(rows(page).first()).toBeVisible();
    await settled(page);
    expect((await column(page, 'ID'))[0]).toBe(id);
    await pageSize(page, 'All');
    expect((await column(page, 'ID'))[0]).toBe(id);
    // One name pinned or not ("Pin to top: …"); pressed tells which.
    await page.getByRole('button', { name: /^Pin to top/, pressed: true }).first().click();
    await settled(page);
    await expect(page.locator('clr-dg-row[data-dg-pinned]')).toHaveCount(0);
  });

  test('without vertical borders the lines between cells go, the header keeps its lines, and the columns stay in line', async ({
    page,
  }) => {
    const cell = rows(page).first().locator('.datagrid-scrolling-cells > clr-dg-cell').nth(1);
    const separator = page.locator('.datagrid-header clr-dg-column').nth(1).locator('.datagrid-column-separator');
    const lines = async () => ({
      cell: await cell.evaluate(c => getComputedStyle(c).borderRightColor),
      header: await separator.evaluate(s => getComputedStyle(s, '::after').backgroundColor),
    });
    const transparent = 'rgba(0, 0, 0, 0)';
    await openFeatures(page);
    const shown = await lines();
    expect(shown.cell).not.toBe(transparent);
    expect(shown.header).not.toBe(transparent);
    const before = await columnEdges(page);

    await feature(page, 'Vertical cell borders', false);
    await expect(grid(page)).toHaveClass(/dg-no-vertical-borders/);
    // The header keeps its lines: they guide reordering and resizing.
    expect(await lines()).toEqual({ cell: transparent, header: shown.header });
    // Transparent, not removed: nothing moves.
    const after = await columnEdges(page);
    expect(after).toEqual(before);
    after.cells.forEach((left, i) => expect(Math.abs(left - after.headers[i]), `column ${i}`).toBeLessThan(2));

    await feature(page, 'Vertical cell borders', true);
    expect(await lines()).toEqual(shown);
  });

  test('virtual scrolling builds the grid again with the saved sort and picks, and stays on after a reload', async ({
    page,
  }) => {
    await sortBy(page, 'Est. (h)', 2);
    await page.locator('.dg-pill').filter({ hasText: 'No status' }).click();
    await expect(total(page)).toHaveText('Showing 27 of 1000');
    // The demo saves by hand: building the grid again brings back what's saved.
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();

    await feature(page, 'Virtual scrolling (no pages)', true);
    await expect(grid(page)).toHaveClass(/dg-virtual/);
    await expect(page.locator('select.clr-page-size-select')).toHaveCount(0);
    await expect(total(page)).toHaveText('Showing 27 of 1000');
    await expect(rows(page)).toHaveCount(27);
    expect(descending(numbers(await column(page, 'Est. (h)')))).toBe(true);

    await page.reload();
    await expect(rows(page).first()).toBeVisible();
    await expect(grid(page)).toHaveClass(/dg-virtual/);
    await expect(rows(page)).toHaveCount(27);

    await feature(page, 'Virtual scrolling (no pages)', false);
    await expect(grid(page)).not.toHaveClass(/dg-virtual/);
    await expect(page.locator('select.clr-page-size-select')).toBeVisible();
    expect(descending(numbers(await column(page, 'Est. (h)')))).toBe(true);
  });
});

test.describe('save as', () => {
  const trigger = (page: Page) => page.locator('.dg-view-trigger');
  const panel = (page: Page) => page.locator('.dg-view-menu');

  test('saves views under names, switches between them, and comes back to the one in use', async ({ page }) => {
    await feature(page, 'Save as (named views)', true);
    await expect(trigger(page)).toHaveAccessibleName('View: Default');
    const original = await column(page, 'ID');
    await sortBy(page, 'Est. (h)');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    // The name field has the focus: type and press Enter.
    await expect(panel(page).getByLabel('Name')).toBeFocused();
    await page.keyboard.type('By effort');
    await page.keyboard.press('Enter');
    await expect(panel(page)).toBeHidden();
    await expect(trigger(page)).toHaveAccessibleName('View: By effort');
    await expect(trigger(page)).toBeFocused();
    const byEffort = await column(page, 'ID');

    await trigger(page).click();
    await panel(page).getByRole('button', { name: 'Default', exact: true }).click();
    await settled(page);
    expect(await column(page, 'ID')).toEqual(original);

    await trigger(page).click();
    await panel(page).getByRole('button', { name: 'By effort', exact: true }).click();
    await settled(page);
    expect(await column(page, 'ID')).toEqual(byEffort);
    await page.reload();
    await expect(rows(page).first()).toBeVisible();
    await expect(trigger(page)).toHaveAccessibleName('View: By effort');
    await settled(page);
    expect(await column(page, 'ID')).toEqual(byEffort);
  });

  test('Escape closes the question about unsaved changes and changes nothing', async ({ page }) => {
    await feature(page, 'Save as (named views)', true);
    await page.getByRole('button', { name: 'Save as…' }).click();
    await page.keyboard.type('Mine');
    await page.keyboard.press('Enter');
    await sortBy(page, 'Est. (h)');
    await trigger(page).click();
    await panel(page).getByRole('button', { name: 'Default', exact: true }).click();
    await expect(panel(page).getByRole('button', { name: 'Save', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(trigger(page)).toHaveAccessibleName('View: Mine');
    await expect(page.getByRole('button', { name: 'Discard' })).toBeVisible();
  });
});
