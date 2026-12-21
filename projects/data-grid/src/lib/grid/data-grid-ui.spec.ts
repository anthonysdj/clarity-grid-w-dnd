import { PagedItems, pagedItems } from '../data/paged-items';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DataGridStore, provideDataGridStorage, SavedGridState } from '../settings/grid-storage';
import { DataGrid } from './data-grid';
import {
  GridBulkAction,
  GridBulkActionEvent,
  GridColumn,
  GridRowAction,
  GridRowActionEvent,
  GridRowColor,
} from './data-grid.types';

// The grid as its users work it: through its buttons, menus and headers. Anything that depends on sizes,
// scrolling or dragging is in the browser tests (e2e/).

interface Person {
  id: number;
  name: string;
  startYear: number | null;
  isNew?: boolean;
}

@Component({
  imports: [DataGrid],
  template: `
    <dg-data-grid
      ariaLabel="People"
      [items]="rows()"
      [columns]="columns()"
      trackBy="id"
      storageKey="people"
      [saveMode]="saveMode()"
      [saveAs]="saveAs()"
      [(extraState)]="extra"
      [rowActions]="rowActions()"
      [rowLabel]="rowLabel"
      [rowContextMenu]="rowContextMenu()"
      [pinnable]="pinnable()"
      [scrollTopButton]="scrollTopButton()"
      [(pinned)]="pinned"
      [pages]="pages()"
      [allItemsLoaded]="allItemsLoaded()"
      [rowColor]="rowColor()"
      (rowAction)="rowEvents.push($event)"
      selection="multi"
      [(selected)]="selected"
      [bulkActions]="bulkActions()"
      (bulkAction)="bulkEvents.push($event)"
      refreshButton
      [loading]="loading()"
      (refresh)="refreshes = refreshes + 1"
      [resizableColumns]="resizable()"
      [fontSizeControl]="fontSizeControl()"
      [verticalBorders]="verticalBorders()"
    />
  `,
})
class Host {
  readonly rows = signal<Person[]>([
    { id: 1, name: 'Ben', startYear: 2020, isNew: true },
    { id: 2, name: 'Ana', startYear: null },
    { id: 3, name: 'Cy', startYear: 2019 },
  ]);
  readonly columns = signal<GridColumn<Person>[]>([{ field: 'name' }, { field: 'startYear' }, { field: 'id', label: 'No.' }]);
  readonly saveMode = signal<'auto' | 'manual'>('auto');
  readonly saveAs = signal(false);
  readonly extra = signal<unknown>(undefined);
  readonly rowActions = signal<GridRowAction<Person>[]>([]);
  readonly rowColor = signal<((item: Person) => GridRowColor | false | undefined) | undefined>(undefined);
  readonly rowLabel = (item: Person) => item.name;
  readonly rowContextMenu = signal(false);
  readonly pinnable = signal(false);
  readonly scrollTopButton = signal(true);
  readonly pinned = signal<(string | number)[]>([]);
  readonly pages = signal<PagedItems<Person> | undefined>(undefined);
  readonly allItemsLoaded = signal(false);
  readonly rowEvents: GridRowActionEvent<Person>[] = [];
  readonly selected = signal<Person[]>([]);
  readonly bulkActions = signal<GridBulkAction<Person>[]>([]);
  readonly bulkEvents: GridBulkActionEvent<Person>[] = [];
  readonly loading = signal(false);
  readonly resizable = signal(true);
  readonly fontSizeControl = signal(true);
  readonly verticalBorders = signal(true);
  refreshes = 0;
}

describe('DataGrid on screen', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;
  let data: Map<string, string>;

  async function setUp(set: (host: Host) => void = () => {}, settings?: SavedGridState) {
    data = new Map(settings ? [['people', JSON.stringify(settings)]] : []);
    const storage: DataGridStore = {
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => {
        data.set(key, value);
      },
      removeItem: key => {
        data.delete(key);
      },
    };
    TestBed.configureTestingModule({ providers: [provideDataGridStorage({ storage })] });
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    document.body.appendChild(element);
    set(host);
    await settle();
  }

  /** Clarity works in timeouts, some outside Angular. */
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 20));
    fixture.detectChanges();
  }

  const clean = (e: Element) => e.textContent.replace(/\s+/g, ' ').trim();
  /** The button with this accessible name or text, in the grid or a menu. */
  const findButton = (name: string) =>
    Array.from(document.querySelectorAll('button')).find(b => (b.getAttribute('aria-label') ?? clean(b)) === name);
  function button(name: string): HTMLButtonElement {
    const found = findButton(name);
    if (!found) throw new Error(`No button "${name}"`);
    return found;
  }
  async function click(target: string | HTMLElement) {
    (typeof target === 'string' ? button(target) : target).click();
    await settle();
  }

  const saved = () => JSON.parse(data.get('people') ?? 'null') as SavedGridState | null;
  const headers = () => Array.from(element.querySelectorAll('clr-dg-column .datagrid-column-title')).map(clean);
  const sortBy = (index: number) =>
    click(element.querySelectorAll<HTMLElement>('clr-dg-column button.datagrid-column-title')[index]);
  const rowElements = () => Array.from(element.querySelectorAll<HTMLElement>('clr-dg-row'));
  /** The text of each row's first cell. */
  const names = () => rowElements().map(row => clean(row.querySelector('clr-dg-cell')!));
  const message = () => element.querySelector('.dg-empty-message');

  describe('cog menu', () => {
    const checkbox = (label: string) => {
      const labels = Array.from(document.querySelectorAll<HTMLLabelElement>('.dg-column-menu label'));
      return document.getElementById(labels.find(l => clean(l) === label)!.htmlFor) as HTMLInputElement;
    };

    it('hides and shows columns, but never the last one', async () => {
      await setUp();
      expect(headers()).toEqual(['Name', 'Start year', 'No.']);
      await click('Grid settings');
      await click(checkbox('Start year'));
      await click(checkbox('No.'));
      expect(headers()).toEqual(['Name']);
      expect(checkbox('Name').disabled).toBe(true);
      expect(saved()?.hidden).toEqual(['startYear', 'id']);
      await click('Show all columns');
      expect(headers()).toEqual(['Name', 'Start year', 'No.']);
    });

    it('a sorted column hidden and shown again keeps its sort, by its checkbox or Show all', async () => {
      await setUp();
      const ariaSort = () => element.querySelectorAll('clr-dg-column')[1].getAttribute('aria-sort');
      await sortBy(1);
      await click('Grid settings');
      for (const show of [() => click(checkbox('Start year')), () => click('Show all columns')]) {
        await click(checkbox('Start year'));
        expect(headers()).toEqual(['Name', 'No.']);
        await show();
        expect(headers()).toEqual(['Name', 'Start year', 'No.']);
        expect(ariaSort()).toBe('ascending');
        expect(names()).toEqual(['Cy', 'Ben', 'Ana']);
        expect(saved()?.sort).toEqual({ column: 'startYear', order: 1 });
      }
    });

    it('moves a column with the arrow keys on its handle, keeping the focus there', async () => {
      await setUp();
      await click('Grid settings');
      const press = async (name: string, key: string) => {
        const handle = button(`Move ${name}, use the arrow keys`);
        handle.focus();
        handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await settle();
      };
      await press('Name', 'ArrowDown');
      expect(headers()).toEqual(['Start year', 'Name', 'No.']);
      expect(document.activeElement).toBe(button('Move Name, use the arrow keys'));
      expect(saved()?.order).toEqual(['startYear', 'name', 'id']);
      // Already first: nowhere to go.
      await press('Start year', 'ArrowUp');
      expect(headers()).toEqual(['Start year', 'Name', 'No.']);
    });

    it('previews the font size while the slider moves, and saves it on release', async () => {
      await setUp();
      await click('Grid settings');
      const slider = document.querySelector<HTMLInputElement>('input[type=range]')!;
      const size = () => element.querySelector<HTMLElement>('dg-data-grid')!.style.getPropertyValue('--dg-font-size');
      slider.value = '18';
      slider.dispatchEvent(new Event('input'));
      await settle();
      expect(size()).toBe('18px');
      expect(saved()).toBeNull();
      slider.dispatchEvent(new Event('change'));
      await settle();
      expect(saved()?.fontSize).toBe(18);
      await click('Reset font size');
      expect(size()).toBe('');
      expect(saved()).toBeNull();
    });

    it('without fontSizeControl, has no slider and neither restores nor saves a font size', async () => {
      await setUp(h => h.fontSizeControl.set(false), { version: 1, fontSize: 18 });
      await click('Grid settings');
      expect(document.querySelector('input[type=range]')).toBeNull();
      expect(element.querySelector<HTMLElement>('dg-data-grid')!.style.getPropertyValue('--dg-font-size')).toBe('');
      await click(checkbox('Name'));
      expect(saved()?.hidden).toEqual(['name']);
      expect(saved()?.fontSize).toBeUndefined();
    });

    it('offers Reset to defaults only when there is something to reset', async () => {
      await setUp();
      await click('Grid settings');
      expect(button('Reset to defaults').disabled).toBe(true);
      await click(checkbox('Name'));
      expect(button('Reset to defaults').disabled).toBe(false);
      await click('Reset to defaults');
      expect(headers()).toEqual(['Name', 'Start year', 'No.']);
      expect(button('Reset to defaults').disabled).toBe(true);
    });
  });

  it('without resizableColumns, has no resize handles and neither restores nor saves widths', async () => {
    await setUp(h => h.resizable.set(false), { version: 1, widths: { name: '200px' } });
    const grid = element.querySelector('dg-data-grid')!;
    expect(grid.classList).toContain('dg-no-resize');
    expect(grid.querySelector<HTMLElement>('clr-dg-column')!.style.width).not.toBe('200px');
    await sortBy(0);
    expect(saved()?.widths).toBeUndefined();
    expect(saved()?.sort).toBeDefined();
  });

  it('drops the lines between columns without verticalBorders, and brings them back', async () => {
    await setUp(h => h.verticalBorders.set(false));
    const grid = element.querySelector('dg-data-grid')!;
    expect(grid.classList).toContain('dg-no-vertical-borders');
    host.verticalBorders.set(true);
    await settle();
    expect(grid.classList).not.toContain('dg-no-vertical-borders');
  });

  it('runs a row action on its row and reports it, by id or else label', async () => {
    const run = vi.fn();
    await setUp(h => h.rowActions.set([{ label: 'Edit', id: 'edit', run }, { label: 'Delete', separatorBefore: true }]));
    await click('Actions for Ana');
    await click('Edit');
    expect(run).toHaveBeenCalledExactlyOnceWith(host.rows()[1]);
    await click('Actions for Cy');
    // Each entry's place in the whole menu: Chrome would count the part after the divider apart.
    const places = Array.from(document.querySelectorAll('.row-action-item')).map(
      item => `${item.getAttribute('aria-posinset')}/${item.getAttribute('aria-setsize')}`,
    );
    expect(places).toEqual(['1/2', '2/2']);
    await click('Delete');
    expect(host.rowEvents).toEqual([
      { action: 'edit', item: host.rows()[1] },
      { action: 'Delete', item: host.rows()[2] },
    ]);
  });

  describe('right-click menu', () => {
    const edit = vi.fn();
    const withMenu = (on = true) =>
      setUp(h => {
        h.rowContextMenu.set(on);
        h.rowActions.set([{ label: 'Edit', id: 'edit', run: edit }, { label: 'Delete', separatorBefore: true }]);
      });
    const cellOf = (name: string) => rowElements().find(row => clean(row.querySelector('clr-dg-cell')!) === name)!.querySelector('clr-dg-cell')!;
    const rowMenu = () => document.querySelector<HTMLElement>('.dg-row-menu');
    const menuEntries = () => Array.from(rowMenu()?.querySelectorAll('[role="menuitem"]') ?? []).map(clean);
    const highlighted = () => rowElements().filter(row => row.classList.contains('dg-context-row')).map(row => clean(row.querySelector('clr-dg-cell')!));
    async function rightClick(target: Element, init: MouseEventInit = {}) {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 40, clientY: 50, ...init });
      target.dispatchEvent(event);
      await settle();
      return event;
    }
    async function press(target: Element, key: string, init: KeyboardEventInit = {}) {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
      await settle();
    }

    beforeEach(() => edit.mockClear());
    afterEach(() => document.getSelection()?.removeAllRanges());

    it("opens a row's actions at the pointer, runs the pick on that row, and marks the row meanwhile", async () => {
      await withMenu();
      const event = await rightClick(cellOf('Ana'));
      expect(event.defaultPrevented).toBe(true);
      expect(rowMenu()!.getAttribute('aria-label')).toBe('Actions for Ana');
      expect(clean(rowMenu()!.querySelector('.dg-row-menu-title')!)).toBe('Ana');
      expect(menuEntries()).toEqual(['Edit', 'Delete']);
      expect(rowMenu()!.querySelectorAll('[role="separator"]')).toHaveLength(1);
      expect(document.activeElement).toBe(rowMenu()!.querySelector('[role="menuitem"]'));
      expect(highlighted()).toEqual(['Ana']);
      // Another row's right-click moves the menu there.
      await rightClick(cellOf('Cy'));
      expect(rowMenu()!.getAttribute('aria-label')).toBe('Actions for Cy');
      expect(highlighted()).toEqual(['Cy']);
      await click('Edit');
      expect(edit).toHaveBeenCalledExactlyOnceWith(host.rows()[2]);
      expect(host.rowEvents).toEqual([{ action: 'edit', item: host.rows()[2] }]);
      expect(rowMenu()).toBeNull();
      expect(highlighted()).toEqual([]);
    });

    it('is off unless asked for', async () => {
      await withMenu(false);
      await rightClick(cellOf('Ana'));
      expect(rowMenu()).toBeNull();
    });

    it("keeps the selection: appfx's own right-click would replace it with the clicked row", async () => {
      await withMenu();
      host.selected.set([host.rows()[0]]);
      await settle();
      await rightClick(cellOf('Ana'));
      expect(rowMenu()).not.toBeNull();
      expect(host.selected()).toEqual([host.rows()[0]]);
    });

    it("leaves the browser's menu alone with Shift, on a link and on selected text", async () => {
      await withMenu();
      expect((await rightClick(cellOf('Ana'), { shiftKey: true })).defaultPrevented).toBe(false);
      const link = cellOf('Ana').appendChild(document.createElement('a'));
      link.href = 'https://example.com/';
      expect((await rightClick(link)).defaultPrevented).toBe(false);
      link.remove();
      const range = document.createRange();
      range.selectNodeContents(cellOf('Ana'));
      document.getSelection()!.addRange(range);
      expect((await rightClick(cellOf('Ana'))).defaultPrevented).toBe(false);
      // Text selected in another row doesn't count.
      expect((await rightClick(cellOf('Cy'))).defaultPrevented).toBe(true);
      expect(rowMenu()).not.toBeNull();
    });

    it('opens from the keyboard, moves with the arrows, and Escape puts the focus back', async () => {
      await withMenu();
      const cell = cellOf('Ben') as HTMLElement;
      cell.tabIndex = -1;
      cell.focus();
      await press(cell, 'F10', { shiftKey: true });
      expect(rowMenu()!.getAttribute('aria-label')).toBe('Actions for Ben');
      const items = Array.from(rowMenu()!.querySelectorAll<HTMLElement>('[role="menuitem"]'));
      expect(document.activeElement).toBe(items[0]);
      await press(items[0], 'ArrowDown');
      expect(document.activeElement).toBe(items[1]);
      await press(items[1], 'ArrowDown');
      expect(document.activeElement).toBe(items[0]);
      await press(items[0], 'End');
      expect(document.activeElement).toBe(items[1]);
      await press(items[1], 'Escape');
      expect(rowMenu()).toBeNull();
      expect(document.activeElement).toBe(cell);
      await press(cell, 'ContextMenu');
      expect(rowMenu()).not.toBeNull();
    });

    it('closes when the rows scroll or on a click elsewhere', async () => {
      await withMenu();
      await rightClick(cellOf('Ana'));
      element.querySelector('.datagrid')!.dispatchEvent(new Event('scroll'));
      await settle();
      expect(rowMenu()).toBeNull();
      await rightClick(cellOf('Ana'));
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle();
      expect(rowMenu()).toBeNull();
      expect(highlighted()).toEqual([]);
    });
  });

  describe('bulk actions', () => {
    it('run on the selected rows, and Clear selection deselects them', async () => {
      const run = vi.fn();
      await setUp(h => h.bulkActions.set([{ label: 'Archive', id: 'archive', run }]));
      expect(button('Bulk actions').disabled).toBe(true);
      for (const row of rowElements().slice(0, 2)) await click(row.querySelector<HTMLElement>('input[type=checkbox]')!);
      const picked = host.rows().slice(0, 2);
      expect(host.selected()).toEqual(picked);
      await click('Bulk actions, 2 selected');
      await click('Archive');
      expect(run).toHaveBeenCalledExactlyOnceWith(picked);
      expect(host.bulkEvents).toEqual([{ action: 'archive', items: picked }]);
      await click('Bulk actions, 2 selected');
      await click('Clear selection');
      expect(host.selected()).toEqual([]);
      expect(button('Bulk actions').disabled).toBe(true);
    });

    it("don't run while disabled for these rows", async () => {
      const run = vi.fn();
      await setUp(h => {
        h.bulkActions.set([{ label: 'Mark as read', run, disabled: items => items.every(i => !i.isNew) }]);
        h.selected.set([h.rows()[1]]);
      });
      await click('Bulk actions, 1 selected');
      await click('Mark as read');
      expect(run).not.toHaveBeenCalled();
      expect(host.bulkEvents).toEqual([]);
    });
  });

  it('sorts by a header click, empty values last both ways, and saves the sort', async () => {
    await setUp();
    await sortBy(1);
    expect(names()).toEqual(['Cy', 'Ben', 'Ana']);
    await sortBy(1);
    expect(names()).toEqual(['Ben', 'Cy', 'Ana']);
    expect(saved()?.sort).toEqual({ column: 'startYear', order: -1 });
  });

  it('a click on another header sorts by that column at once, ascending', async () => {
    await setUp();
    const ariaSorts = () => Array.from(element.querySelectorAll('clr-dg-column')).map(c => c.getAttribute('aria-sort'));
    await sortBy(0);
    await sortBy(1);
    expect(ariaSorts()).toEqual(['none', 'ascending', 'none']);
    expect(names()).toEqual(['Cy', 'Ben', 'Ana']);
    expect(saved()?.sort).toEqual({ column: 'startYear', order: 1 });
    // New column definitions from the app: still the sorted column, so the next click is descending.
    host.columns.update(columns => columns.map(c => ({ ...c })));
    await settle();
    await sortBy(1);
    expect(ariaSorts()).toEqual(['none', 'descending', 'none']);
    expect(names()).toEqual(['Ben', 'Cy', 'Ana']);
  });

  it('an ascending sort stays ascending when a header filter is cleared, and on Discard', async () => {
    await setUp(h => h.saveMode.set('manual'), {
      version: 1,
      order: ['name', 'startYear', 'id'],
      sort: { column: 'startYear', order: 1 },
      filters: { name: 'n' },
    });
    expect(names()).toEqual(['Ben', 'Ana']);
    await click('Clear filters');
    expect(names()).toEqual(['Cy', 'Ben', 'Ana']);
    await click('Discard');
    expect(names()).toEqual(['Ben', 'Ana']);
    await sortBy(0);
    await click('Discard');
    expect(names()).toEqual(['Ben', 'Ana']);
    expect(element.querySelectorAll('clr-dg-column')[1].getAttribute('aria-sort')).toBe('ascending');
  });

  it("a third click takes the sort off: the app's own order, and nothing saved", async () => {
    await setUp();
    const ariaSort = () => element.querySelectorAll('clr-dg-column')[1].getAttribute('aria-sort');
    const seen = [ariaSort()];
    for (let i = 0; i < 4; i++) {
      await sortBy(1);
      seen.push(ariaSort());
      if (i === 2) {
        expect(names()).toEqual(['Ben', 'Ana', 'Cy']);
        expect(saved()?.sort).toBeUndefined();
      }
    }
    expect(seen).toEqual(['none', 'ascending', 'descending', 'none', 'ascending']);
    expect(names()).toEqual(['Cy', 'Ben', 'Ana']);
  });

  it('sorts and filters each column only where allowed, and ignores a saved sort or filter it no longer has', async () => {
    await setUp(
      h => h.columns.set([{ field: 'name', sortable: false }, { field: 'startYear', filterable: false }, { field: 'id' }]),
      { version: 1, sort: { column: 'name', order: -1 }, filters: { startYear: '2019' } },
    );
    const header = (i: number) => element.querySelectorAll('clr-dg-column')[i];
    const sorts = (i: number) => !!header(i).querySelector('button.datagrid-column-title');
    const filters = (i: number) => !!header(i).querySelector('.datagrid-filter-toggle');
    expect([sorts(0), filters(0)]).toEqual([false, true]);
    expect([sorts(1), filters(1)]).toEqual([true, false]);
    expect([sorts(2), filters(2)]).toEqual([true, true]);
    expect(names()).toEqual(['Ben', 'Ana', 'Cy']);
    // The first sort button is Start year's now: it sorts by its field without a filter.
    await sortBy(0);
    expect(names()).toEqual(['Cy', 'Ben', 'Ana']);
  });

  it('filters by a header filter, shows it as a chip with the total, and × clears it', async () => {
    await setUp();
    await click(element.querySelector<HTMLElement>('clr-dg-column .datagrid-filter-toggle')!);
    const input = document.querySelector<HTMLInputElement>('.datagrid-filter input')!;
    input.value = 'an';
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'n', bubbles: true })); // what appfx's filter listens to
    await settle();
    expect(names()).toEqual(['Ana']);
    expect(clean(element.querySelector('.dg-column-filter-chip')!)).toContain('Name:');
    expect(clean(element.querySelector('.dg-filter-total-text')!)).toBe('Showing 1 of 3');
    expect(saved()?.filters).toEqual({ name: 'an' });
    await click('Clear the Name filter');
    expect(names()).toEqual(['Ben', 'Ana', 'Cy']);
    expect(element.querySelector('.dg-column-filter-chip')).toBeNull();
    expect(saved()).toBeNull();
  });

  it('says so when no row matches, with a way out', async () => {
    await setUp(undefined, { version: 1, order: ['name', 'startYear', 'id'], filters: { name: 'zzz' } });
    expect(clean(message()!)).toContain('No rows match these filters.');
    await click(message()!.querySelector('button')!);
    expect(message()).toBeNull();
    expect(names()).toEqual(['Ben', 'Ana', 'Cy']);
  });

  it('says so when there are no rows, or that they load (without Clarity\'s spinner, which covers the header)', async () => {
    await setUp(h => {
      h.rows.set([]);
      h.loading.set(true);
    });
    expect(clean(message()!)).toBe('Loading…');
    expect(element.querySelector('.datagrid-spinner')).toBeNull();
    host.loading.set(false);
    await settle();
    expect(clean(message()!)).toBe('Nothing to show yet.');
  });

  it('asks the app to refresh, and not again while it loads', async () => {
    await setUp();
    await click('Refresh');
    expect(host.refreshes).toBe(1);
    host.loading.set(true);
    await settle();
    await click('Refresh');
    expect(host.refreshes).toBe(1);
  });

  describe('Back to top', () => {
    /** Scrolls Clarity's rows box to `top` (jsdom has no layout: the position is set by hand). */
    async function scrollRows(top: number) {
      const box = element.querySelector<HTMLElement>('.datagrid')!;
      Object.defineProperty(box, 'scrollTop', { value: top, configurable: true });
      box.dispatchEvent(new Event('scroll'));
      await settle();
      return box;
    }

    it('shows once scrolled down, and scrolls back up', async () => {
      await setUp();
      await scrollRows(100);
      expect(findButton('Back to top')).toBeUndefined();
      const box = await scrollRows(500);
      const scrollTo = vi.fn();
      box.scrollTo = scrollTo;
      await click('Back to top');
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'smooth' });
      expect(findButton('Back to top')).toBeUndefined();
    });

    it('can be turned off', async () => {
      await setUp(h => h.scrollTopButton.set(false));
      await scrollRows(500);
      expect(findButton('Back to top')).toBeUndefined();
    });
  });

  describe('Load more and Load all', () => {
    const status = () => clean(element.querySelector('.dg-load-status')!);

    it('are in the grid only with pages, show the progress and go once everything is loaded', async () => {
      await setUp();
      expect(element.querySelector('.dg-load-bar')).toBeNull();

      const answers: (() => void)[] = [];
      const load = (page: number) =>
        new Promise<Person[]>(resolve => {
          answers.push(() => resolve(page < 4 ? [{ id: page, name: `P${page}`, startYear: null }] : []));
        });
      const answer = async () => {
        answers.shift()!();
        await settle();
      };
      host.pages.set(TestBed.runInInjectionContext(() => pagedItems<Person>({ load, pageSize: 1, trackBy: 'id' })));
      await settle();
      await answer();
      expect(status()).toBe('1 row loaded');
      await click('Load more');
      expect(status()).toBe('Loading… 1 rows');
      expect(button('Load more').getAttribute('aria-disabled')).toBe('true');
      await answer();
      expect(status()).toBe('2 rows loaded');

      button('Load all').focus();
      await click('Load all');
      // The same button: the focus stays on it.
      expect(document.activeElement).toBe(button('Stop'));
      await answer();
      await answer();
      expect(status()).toBe('All 3 rows loaded');
      expect(findButton('Load more')).toBeUndefined();
      expect(document.activeElement).toBe(element.querySelector('.dg-load-status'));
    });
  });

  describe('pinned rows', () => {
    /** The text of each row's name cell (the second: the pin column comes first). */
    const pinnedNames = () => rowElements().map(row => clean(row.querySelectorAll('clr-dg-cell')[1]));
    const pinnedRows = () =>
      rowElements()
        .filter(row => row.hasAttribute('data-dg-pinned'))
        .map(row => clean(row.querySelectorAll('clr-dg-cell')[1]));

    it('pins rows to the top in the sort, saves them by id, and unpins', async () => {
      await setUp(h => h.pinnable.set(true));
      expect(pinnedNames()).toEqual(['Ben', 'Ana', 'Cy']);
      await click('Pin to top: Cy');
      // From the keyboard (a click without a pointer), the focus follows the pin to the row's new place, on its
      // cell (focus stays on cells: see followGridPattern).
      expect(document.activeElement).toBe(button('Pin to top: Cy').closest('[role="gridcell"]'));
      await click('Pin to top: Ana');
      // In the current order (none: the rows' own), not the order they were pinned in.
      expect(pinnedNames()).toEqual(['Ana', 'Cy', 'Ben']);
      expect(pinnedRows()).toEqual(['Ana', 'Cy']);
      // One name either way; the state is aria-pressed, and the tooltip says what a click does.
      expect(button('Pin to top: Ana').getAttribute('aria-pressed')).toBe('true');
      expect(button('Pin to top: Ana').title).toBe('Unpin');
      expect(button('Pin to top: Ben').getAttribute('aria-pressed')).toBe('false');
      expect(button('Pin to top: Ben').title).toBe('Pin to top');
      expect(host.pinned()).toEqual([3, 2]);
      expect(saved()?.pinned).toEqual([3, 2]);
      // Name, descending (only sortable headers have a sort button).
      await sortBy(0);
      await sortBy(0);
      expect(pinnedNames()).toEqual(['Cy', 'Ana', 'Ben']);
      await click('Pin to top: Cy');
      expect(pinnedNames()).toEqual(['Ana', 'Cy', 'Ben']);
      expect(pinnedRows()).toEqual(['Ana']);
      expect(saved()?.pinned).toEqual([2]);
    });

    it('come back from the saved settings, stay through Reset to defaults, and leave the cog menu alone', async () => {
      await setUp(h => h.pinnable.set(true), { version: 1, pinned: [3] });
      expect(pinnedNames()).toEqual(['Cy', 'Ben', 'Ana']);
      await sortBy(0);
      expect(pinnedNames()).toEqual(['Cy', 'Ana', 'Ben']);
      await click('Grid settings');
      const labels = Array.from(document.querySelectorAll('.dg-column-menu label')).map(clean);
      expect(labels).toEqual(['Name', 'Start year', 'No.']);
      await click('Reset to defaults');
      expect(pinnedNames()).toEqual(['Cy', 'Ben', 'Ana']);
      expect(saved()?.pinned).toEqual([3]);
    });

    it('keep the pin of a row that left the items: pinned again when it comes back; the header pin follows', async () => {
      await setUp(h => h.pinnable.set(true), { version: 1, pinned: [3] });
      const all = host.rows();
      const solidPin = () => element.querySelector('.dg-has-pins') !== null;
      expect(solidPin()).toBe(true);
      host.rows.set(all.filter(row => row.id !== 3));
      await settle();
      expect(solidPin()).toBe(false);
      // Saved for another reason: the row may just not be loaded, so its pin stays.
      await sortBy(0);
      expect(saved()).toMatchObject({ sort: { column: 'name' }, pinned: [3] });
      host.rows.set(all);
      await settle();
      expect(pinnedRows()).toEqual(['Cy']);
      expect(solidPin()).toBe(true);
    });

    it('with allItemsLoaded, lose the pin of a deleted row at the next save, not while loading or empty', async () => {
      await setUp(
        h => {
          h.pinnable.set(true);
          h.allItemsLoaded.set(true);
        },
        { version: 1, pinned: [3, 2] },
      );
      const left = host.rows().filter(row => row.id !== 3);
      host.rows.set([]);
      await settle();
      await sortBy(0);
      expect(saved()?.pinned).toEqual([3, 2]);
      host.loading.set(true);
      host.rows.set(left);
      await settle();
      await sortBy(0);
      expect(saved()?.pinned).toEqual([3, 2]);
      // Loaded, without the row: nothing is saved for that alone.
      host.loading.set(false);
      await settle();
      expect(saved()?.pinned).toEqual([3, 2]);
      await sortBy(1);
      expect(saved()?.pinned).toEqual([2]);
      expect(host.pinned()).toEqual([2]);
    });

    it('are off unless asked for, and then neither restored nor saved', async () => {
      await setUp(undefined, { version: 1, pinned: [3] });
      expect(findButton('Pin to top: Cy')).toBeUndefined();
      expect(names()).toEqual(['Ben', 'Ana', 'Cy']);
      host.pinned.set([2]);
      await settle();
      expect(names()).toEqual(['Ben', 'Ana', 'Cy']);
    });
  });

  describe('keyboard (WAI-ARIA grid pattern)', () => {
    const press = (target: Element, key: string, init: KeyboardEventInit = {}) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    const header = (label: string) =>
      Array.from(element.querySelectorAll<HTMLElement>('[role="columnheader"]')).find(h => clean(h).startsWith(label))!;

    it('is one Tab stop: no control in a cell or a header is a Tab stop of its own', async () => {
      await setUp(h => {
        h.pinnable.set(true);
        h.rowActions.set([{ label: 'Edit' }]);
      });
      const controls = Array.from(
        element.querySelectorAll<HTMLElement>(':is([role="gridcell"], [role="columnheader"]) :is(a[href], button, input)'),
      );
      expect(controls.length).toBeGreaterThan(0);
      expect(controls.filter(control => control.tabIndex !== -1)).toEqual([]);
      // One Tab stop in all: a cell, here the first (Clarity's start), the select-all one.
      const stops = Array.from(element.querySelectorAll<HTMLElement>('[role="grid"] *')).filter(el => el.tabIndex >= 0);
      expect(stops).toEqual([element.querySelector('.datagrid-header .datagrid-select')]);
      // Nor the rows' scroll box: Chrome makes one with nothing tabbable inside a Tab stop of its own.
      expect(element.querySelector('.datagrid')?.getAttribute('tabindex')).toBe('-1');
    });

    it('stays a Tab stop when the row that held it is filtered out', async () => {
      await setUp();
      const stops = () => Array.from(element.querySelectorAll<HTMLElement>('[role="grid"] *')).filter(el => el.tabIndex >= 0);
      const all = host.rows();
      const cell = rowElements()[0].querySelector<HTMLElement>('.datagrid-select')!;
      cell.querySelector('input')!.focus();
      expect(stops()).toEqual([cell]);
      host.rows.set(all.slice(1));
      await settle();
      const first = element.querySelector('.datagrid-header .datagrid-select');
      expect(stops()).toEqual([first]);
      host.rows.set([]);
      await settle();
      expect(stops()).toEqual([first]);
    });

    it('keeps the focus on the cell, not its control: screen readers stay in their interactive mode', async () => {
      await setUp();
      const cell = rowElements()[0].querySelector<HTMLElement>('.datagrid-select')!;
      // As Clarity's arrow keys do: the cell's control gets the focus.
      cell.querySelector('input')!.focus();
      expect(document.activeElement).toBe(cell);
      expect(cell.tabIndex).toBe(0);
    });

    it('flips a checkbox or the pin with Space or Enter on its cell, and keeps the focus there', async () => {
      await setUp(h => h.pinnable.set(true));
      const select = rowElements()[0].querySelector<HTMLElement>('.datagrid-select')!;
      select.focus();
      press(select, ' ');
      await settle();
      expect(host.selected().map(p => p.name)).toEqual(['Ben']);
      expect(document.activeElement).toBe(select);
      const pinCell = button('Pin to top: Cy').closest<HTMLElement>('[role="gridcell"]')!;
      pinCell.focus();
      press(pinCell, 'Enter');
      await settle();
      expect(button('Pin to top: Cy').getAttribute('aria-pressed')).toBe('true');
      expect(document.activeElement).toBe(button('Pin to top: Cy').closest('[role="gridcell"]'));
    });

    it('opens the Actions menu with Enter, and puts the focus back on the cell when it closes', async () => {
      await setUp(h => h.rowActions.set([{ label: 'Edit' }]));
      const trigger = button('Actions for Ana');
      const cell = trigger.closest<HTMLElement>('[role="gridcell"]')!;
      cell.focus();
      press(cell, 'Enter');
      await settle();
      expect(document.querySelectorAll('.row-action-item')).toHaveLength(1);
      // Closing, the menu gives the focus back to its button: it goes on to the cell.
      trigger.focus();
      expect(document.activeElement).toBe(cell);
    });

    it('leaves a resize handle with Enter too (with a screen reader, Escape can take two presses)', async () => {
      await setUp();
      const name = header('Name');
      name.focus();
      press(name, 'F2');
      const handle = name.querySelector<HTMLElement>('.datagrid-column-handle')!;
      handle.focus();
      press(handle, 'Enter');
      expect(document.activeElement).toBe(name);
    });

    it('goes into a one-control cell with F2, and back out with Escape', async () => {
      await setUp(h => h.pinnable.set(true));
      const pinCell = button('Pin to top: Cy').closest<HTMLElement>('[role="gridcell"]')!;
      pinCell.focus();
      press(pinCell, 'F2');
      expect(document.activeElement).toBe(button('Pin to top: Cy'));
      press(button('Pin to top: Cy'), 'Escape');
      expect(document.activeElement).toBe(pinCell);
    });

    it('lets Shift+Tab leave the grid from inside a cell with several controls (no keyboard trap)', async () => {
      await setUp();
      const name = header('Name');
      name.focus();
      press(name, 'F2');
      const sort = document.activeElement as HTMLElement;
      expect(name.tabIndex).toBe(0);
      press(sort, 'Tab', { shiftKey: true });
      // Not a stop for this move, so the browser goes past it; a stop again right after.
      expect(name.tabIndex).toBe(-1);
      await new Promise(resolve => setTimeout(resolve));
      expect(name.tabIndex).toBe(0);
    });

    it('sorts with Enter on a header, keeping the focus on the header', async () => {
      await setUp();
      const name = header('Name');
      name.focus();
      press(name, 'Enter');
      await settle();
      expect(names()).toEqual(['Ana', 'Ben', 'Cy']);
      expect(document.activeElement).toBe(header('Name'));
    });

    it('goes into a header with F2, moves with the arrows, and comes out with Escape', async () => {
      await setUp();
      const name = header('Name');
      name.focus();
      expect(document.activeElement).toBe(name);
      press(name, 'F2');
      const sort = name.querySelector('button.datagrid-column-title');
      expect(document.activeElement).toBe(sort);
      press(sort!, 'ArrowRight');
      expect(document.activeElement).not.toBe(sort);
      expect(name.contains(document.activeElement)).toBe(true);
      press(document.activeElement!, 'Escape');
      expect(document.activeElement).toBe(name);
    });

    it('selects a row with Shift+Space, and tells screen readers which rows are selected', async () => {
      await setUp();
      const ariaRow = (index: number) => rowElements()[index].querySelector(':scope > [role="row"]')!;
      expect(ariaRow(0).getAttribute('aria-selected')).toBe('false');
      press(rowElements()[0].querySelector('clr-dg-cell')!, ' ', { shiftKey: true });
      await settle();
      expect(host.selected().map(p => p.name)).toEqual(['Ben']);
      expect(ariaRow(0).getAttribute('aria-selected')).toBe('true');
    });

    it('gives the rows their place in the whole list, header row first', async () => {
      await setUp();
      expect(element.querySelector('[role="grid"]')?.getAttribute('aria-rowcount')).toBe('4');
      const indexes = rowElements().map(row => row.querySelector(':scope > [role="row"]')?.getAttribute('aria-rowindex'));
      expect(indexes).toEqual(['2', '3', '4']);
    });
  });

  describe('for screen readers', () => {
    let messages: string[];
    async function setUpAnnouncer(set?: (host: Host) => void, settings?: SavedGridState) {
      await setUp(set, settings);
      messages = [];
      vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockImplementation(message => {
        messages.push(message as string);
        return Promise.resolve();
      });
    }
    const said = () => messages;

    it('names the grid', async () => {
      await setUp();
      expect(element.querySelector('[role="grid"]')?.getAttribute('aria-label')).toBe('People');
    });

    it('says when a row is pinned or unpinned', async () => {
      await setUpAnnouncer(h => h.pinnable.set(true));
      await click('Pin to top: Cy');
      await click('Pin to top: Cy');
      expect(said()).toEqual(['Cy pinned to the top', 'Cy unpinned']);
    });

    it('says where a column moved with the arrow keys', async () => {
      await setUpAnnouncer();
      await click('Grid settings');
      button('Move Name, use the arrow keys').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
      await settle();
      expect(said()).toEqual(['Name moved to position 2 of 3']);
    });

    it('says when no row matches, but not what shows on opening', async () => {
      await setUpAnnouncer(undefined, { version: 1, order: ['name', 'startYear', 'id'], filters: { name: 'zzz' } });
      expect(said()).toEqual([]);
      await click(message()!.querySelector('button')!);
      host.rows.set([]);
      await settle();
      expect(said()).toEqual(['Nothing to show yet.']);
    });

    it('names the header controls after their column, and select-all after the grid', async () => {
      await setUp();
      const labels = (selector: string) =>
        Array.from(element.querySelectorAll(`clr-dg-column ${selector}`)).map(el => el.getAttribute('aria-label'));
      // The header itself: only its column's name, not its controls' names and instructions too.
      const headerNames = Array.from(element.querySelectorAll('clr-dg-column')).map(h => h.getAttribute('aria-label'));
      expect(headerNames).toEqual(['Name', 'Start year', 'No.']);
      expect(labels('.datagrid-column-handle')).toEqual(['Name width', 'Start year width', 'No. width']);
      // A slider, so screen readers pass ←/→ on to it (on a button NVDA read text with them).
      const handle = element.querySelector('clr-dg-column .datagrid-column-handle')!;
      expect(handle.getAttribute('role')).toBe('slider');
      expect(handle.getAttribute('aria-valuetext')).toMatch(/^\d+ pixels$/);
      expect(labels('.datagrid-filter-toggle')).toEqual(['Name filter', 'Start year filter', 'No. filter']);
      const selectAll = element.querySelector('.datagrid-header .datagrid-select input');
      expect(selectAll?.getAttribute('aria-label')).toBe('Select all People');
      // Header cells are reused as columns move: the names follow the columns.
      await click('Grid settings');
      button('Move Name, use the arrow keys').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
      await settle();
      expect(headers()).toEqual(['Start year', 'Name', 'No.']);
      expect(labels('.datagrid-filter-toggle')).toEqual(['Start year filter', 'Name filter', 'No. filter']);
    });

    it('names each row checkbox after its row, also with the pin column first', async () => {
      await setUp(h => h.pinnable.set(true));
      const names = rowElements().map(row => row.querySelector('.datagrid-select input')?.getAttribute('aria-label'));
      expect(names).toEqual(['Select Ben', 'Select Ana', 'Select Cy']);
      // Clarity's own label (the first column's value) is hidden: screen readers read all of the focused cell.
      const label = rowElements()[0].querySelector('.datagrid-select label');
      expect(label?.getAttribute('aria-hidden')).toBe('true');
    });

    it('says when loading starts and ends, and how many rows are selected', async () => {
      await setUpAnnouncer();
      host.loading.set(true);
      await settle();
      host.loading.set(false);
      await settle();
      const box = (index: number) => rowElements()[index].querySelector<HTMLElement>('input[type=checkbox]')!;
      for (const index of [0, 1, 0, 1]) await click(box(index));
      expect(said()).toEqual(['Loading', 'Loaded', '1 selected', '2 selected', '1 selected', 'No rows selected']);
    });

    it('leaves every step of a sort to aria-sort: screen readers say it, "not sorted" too', async () => {
      await setUpAnnouncer();
      for (let i = 0; i < 3; i++) await sortBy(0);
      expect(said()).toEqual([]);
    });

    it('says when there are unsaved changes, and when they are saved', async () => {
      await setUpAnnouncer(h => h.saveMode.set('manual'));
      await sortBy(0);
      expect(said()).toEqual(['Unsaved changes']);
      await click('Save');
      expect(said()).toEqual(['Unsaved changes', 'Settings saved']);
    });
  });

  it('in manual mode, offers Save and Discard only once something changed', async () => {
    await setUp(h => h.saveMode.set('manual'));
    expect(button('Saved').disabled).toBe(true);
    expect(findButton('Discard')).toBeUndefined();
    await sortBy(0);
    expect(findButton('Discard')).toBeDefined();
    expect(saved()).toBeNull();
    await click('Save');
    expect(saved()?.sort).toEqual({ column: 'name', order: 1 });
    expect(button('Saved').disabled).toBe(true);
    expect(findButton('Discard')).toBeUndefined();
  });

  describe('save as', () => {
    interface Views {
      active: string | null;
      views: { name: string; settings: SavedGridState }[];
    }
    const stored = () => JSON.parse(data.get('people-views') ?? 'null') as Views | null;
    const sortOf = (name: string) => stored()?.views.find(v => v.name === name)?.settings.sort;
    const current = () => element.querySelector('.dg-view-trigger .dg-view-name')!.textContent;
    const panel = () => document.querySelector('.dg-view-menu');
    const ariaSorts = () => Array.from(element.querySelectorAll('clr-dg-column')).map(c => c.getAttribute('aria-sort'));
    const inPanel = (text: string) =>
      Array.from(panel()!.querySelectorAll('button')).find(b => (b.getAttribute('aria-label') ?? clean(b)) === text)!;
    async function typeName(name: string) {
      panel()!.querySelector('input')!.value = name;
      panel()!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await settle();
    }
    async function saveAs(name: string) {
      await click('Save as…');
      await typeName(name);
    }
    async function pick(name: string) {
      await click(element.querySelector<HTMLElement>('.dg-view-trigger')!);
      await click(inPanel(name));
    }
    const turnOn = (h: Host) => h.saveAs.set(true);

    it('is off by default: no picker, no Save as', async () => {
      await setUp(h => h.saveMode.set('manual'));
      expect(element.querySelector('.dg-view-trigger')).toBeNull();
      expect(findButton('Save as…')).toBeUndefined();
    });

    it('Save asks for a name the first time, then saves into that view', async () => {
      await setUp(turnOn);
      expect(current()).toBe('Default');
      await sortBy(0);
      // Never on its own, also with saveMode auto.
      expect(stored()).toBeNull();
      await click('Save');
      await typeName(' By name ');
      expect(panel()).toBeNull();
      expect(current()).toBe('By name');
      expect(sortOf('By name')).toEqual({ column: 'name', order: 1 });
      expect(button('Saved').disabled).toBe(true);
      // Save is disabled now: the focus goes to the picker, not nowhere.
      expect(document.activeElement).toBe(element.querySelector('.dg-view-trigger'));
      await sortBy(0);
      await click('Save');
      expect(panel()).toBeNull();
      expect(sortOf('By name')).toEqual({ column: 'name', order: -1 });
      // The plain entry is left alone.
      expect(saved()).toBeNull();
    });

    it('Save as leaves the view it started from as saved; picking a view puts it on the grid', async () => {
      await setUp(turnOn);
      await sortBy(0);
      await saveAs('By name');
      await sortBy(1);
      await saveAs('By year');
      expect(stored()?.views.map(v => v.name)).toEqual(['By name', 'By year']);
      // Each way: Clarity reports a sort taken off one column and put on another apart.
      for (const [name, sorts, rows] of [
        ['By name', ['ascending', 'none', 'none'], ['Ana', 'Ben', 'Cy']],
        ['By year', ['none', 'ascending', 'none'], ['Cy', 'Ben', 'Ana']],
        ['Default', ['none', 'none', 'none'], ['Ben', 'Ana', 'Cy']],
        ['By year', ['none', 'ascending', 'none'], ['Cy', 'Ben', 'Ana']],
        ['By name', ['ascending', 'none', 'none'], ['Ana', 'Ben', 'Cy']],
      ] as const) {
        await pick(name);
        expect([name, current(), ariaSorts(), names()]).toEqual([name, name, sorts, rows]);
        expect(findButton('Discard')).toBeUndefined();
      }
      expect(stored()?.active).toBe('By name');
    });

    it('Discard goes back to the view as saved; Reset to defaults then Save keeps the view', async () => {
      await setUp(turnOn);
      await sortBy(0);
      await saveAs('Mine');
      await sortBy(1);
      await click('Discard');
      expect(names()).toEqual(['Ana', 'Ben', 'Cy']);
      await click('Grid settings');
      await click('Reset to defaults');
      await click('Save');
      expect(stored()?.views.map(v => v.name)).toEqual(['Mine']);
      expect(sortOf('Mine')).toBeUndefined();
      expect(current()).toBe('Mine');
    });

    it('asks about unsaved changes before another view replaces them', async () => {
      await setUp(turnOn);
      await sortBy(0);
      await saveAs('A');
      await sortBy(0);
      await pick('Default');
      await click(inPanel('Cancel'));
      expect([current(), names()]).toEqual(['A', ['Cy', 'Ben', 'Ana']]);
      await pick('Default');
      await click(inPanel('Discard'));
      expect([current(), names()]).toEqual(['Default', ['Ben', 'Ana', 'Cy']]);
      expect(sortOf('A')).toEqual({ column: 'name', order: 1 });
      // From Default, Save needs a name, then goes on to the picked view.
      await sortBy(1);
      await pick('A');
      await click(inPanel('Save'));
      await typeName('B');
      expect([current(), names()]).toEqual(['A', ['Ana', 'Ben', 'Cy']]);
      expect(sortOf('B')).toEqual({ column: 'startYear', order: 1 });
      // From a view, Save goes into it.
      await sortBy(0);
      await pick('B');
      await click(inPanel('Save'));
      expect(current()).toBe('B');
      expect(sortOf('A')).toEqual({ column: 'name', order: -1 });
    });

    it('refuses an empty or used name, and says why', async () => {
      await setUp(turnOn);
      await saveAs('Mine');
      const error = () => panel()?.querySelector('.dg-view-error')?.textContent;
      await saveAs('  ');
      expect(error()).toBe('Enter a name.');
      await typeName('default');
      expect(error()).toContain('already exists');
      await typeName('MINE');
      expect(error()).toContain('already exists');
      expect(panel()!.querySelector('input')!.getAttribute('aria-invalid')).toBe('true');
      expect(stored()?.views).toHaveLength(1);
    });

    it('renames and deletes views; deleting the one in use goes to Default', async () => {
      await setUp(turnOn);
      await sortBy(0);
      await saveAs('Mien');
      await pick('Rename Mien');
      expect(panel()!.querySelector('input')!.value).toBe('Mien');
      await typeName('Mine');
      expect([current(), stored()?.active]).toEqual(['Mine', 'Mine']);
      await pick('Delete Mine');
      await click(inPanel('Cancel'));
      expect(current()).toBe('Mine');
      await pick('Delete Mine');
      await click(inPanel('Delete'));
      expect([current(), stored()?.views, names()]).toEqual(['Default', [], ['Ben', 'Ana', 'Cy']]);
    });

    it('starts with the view in use, and shows settings saved before as My settings', async () => {
      const settings: SavedGridState = { version: 1, order: ['name', 'startYear', 'id'], sort: { column: 'name', order: 1 } };
      await setUp(turnOn, settings);
      expect([current(), names()]).toEqual(['My settings', ['Ana', 'Ben', 'Cy']]);
      await sortBy(0);
      await click('Save');
      expect(sortOf('My settings')).toEqual({ column: 'name', order: -1 });
      // Off again: the plain settings, untouched.
      host.saveAs.set(false);
      await settle();
      expect(names()).toEqual(['Ana', 'Ben', 'Cy']);
      expect(saved()).toEqual(settings);
      host.saveAs.set(true);
      await settle();
      expect([current(), names()]).toEqual(['My settings', ['Cy', 'Ben', 'Ana']]);
    });

    it("keeps each view's extraState and pins apart; Default goes back to the app's own", async () => {
      await setUp(h => {
        turnOn(h);
        h.pinnable.set(true);
        h.extra.set('start');
      });
      host.extra.set('mine');
      host.pinned.set([3]);
      await settle();
      await saveAs('Mine');
      await pick('Default');
      expect([host.extra(), host.pinned()]).toEqual(['start', []]);
      expect(findButton('Discard')).toBeUndefined();
      await pick('Mine');
      expect([host.extra(), host.pinned()]).toEqual(['mine', [3]]);
    });
  });

  it('tints rows by their data, following changed rows and a hidden first column', async () => {
    await setUp(h => h.rowColor.set(person => person.isNew && 'blue'));
    const colors = () => rowElements().map(row => row.getAttribute('data-dg-row-color'));
    const onlyNew = (id: number) => host.rows.update(rows => rows.map(row => ({ ...row, isNew: row.id === id })));
    expect(colors()).toEqual(['blue', null, null]);
    onlyNew(3);
    await settle();
    expect(colors()).toEqual([null, null, 'blue']);
    // The first column's cells did the tinting: without them, the next column's do.
    await click('Grid settings');
    await click(document.querySelector<HTMLElement>('.dg-column-menu input[type=checkbox]')!);
    expect(headers()).toEqual(['Start year', 'No.']);
    onlyNew(2);
    await settle();
    expect(colors()).toEqual([null, 'blue', null]);
  });

  it('shows cell content: links, labelled icons, pills and extra lines', async () => {
    await setUp(h =>
      h.columns.set([
        { field: 'name', link: () => 'https://example.com/', icon: { shape: 'user', label: 'Person' }, subtext: () => 'Editor' },
        { field: 'startYear', tag: () => 'green', empty: 'Unknown' },
      ]),
    );
    const [first, second] = rowElements();
    const link = first.querySelector('a')!;
    expect(link.textContent).toBe('Ben');
    // A new tab can't reach back into the app.
    expect([link.target, link.rel]).toEqual(['_blank', 'noopener noreferrer']);
    expect(first.querySelector('.content-cell-icon [role=img]')!.getAttribute('aria-label')).toBe('Person');
    expect(clean(first.querySelector('.content-cell-subtext')!)).toBe('Editor');
    expect(clean(first.querySelector('.content-cell-tag')!)).toBe('2020');
    expect(clean(second.querySelector('.content-cell-tag')!)).toBe('Unknown');
  });

  it('gives a short header its full label for screen readers and in the cog menu', async () => {
    await setUp(h => h.columns.set([{ field: 'startYear', label: 'Employment start year', shortLabel: 'Start…' }]));
    expect(headers()).toEqual(['Start…']);
    const title = element.querySelector('clr-dg-column .datagrid-column-title')!;
    expect(title.getAttribute('aria-label')).toBe('Employment start year');
    await click('Grid settings');
    expect(findButton('Move Employment start year, use the arrow keys')).toBeDefined();
  });
});
