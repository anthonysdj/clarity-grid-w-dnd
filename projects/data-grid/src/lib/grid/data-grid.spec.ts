import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ColumnDefinition } from '@clr/addons/datagrid';
import { DataGrid } from './data-grid';
import { FilterPills, GridPillFilter } from '../toolbar/filter-pills';
import { GridSearch } from '../toolbar/grid-search';
import { GridColumn } from './data-grid.types';
import { DataGridStore, provideDataGridStorage, SavedGridState } from '../settings/grid-storage';

// jsdom has no ResizeObserver, IntersectionObserver or matchMedia; the grid and Clarity only need them to
// exist here (nothing in these tests depends on sizes or visibility).
class NoopObserver {
  readonly root = null;
  readonly rootMargin = '';
  readonly thresholds: number[] = [];
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}
globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver;
globalThis.IntersectionObserver ??= NoopObserver as unknown as typeof IntersectionObserver;

/** Adds what `target` doesn't have yet. */
function polyfill(target: object, missing: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(missing)) {
    if (!(name in target)) Object.defineProperty(target, name, { value, configurable: true, writable: true });
  }
}
polyfill(Element.prototype, { scrollIntoView: () => {}, getAnimations: () => [] });
polyfill(window, {
  matchMedia: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

interface Row {
  id: number;
  name: string;
  status: string;
}

const KEY = 'test:grid';

/** Storage in memory, with every write recorded. */
function memoryStore(initial: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  const store: DataGridStore & { data: Map<string, string> } = {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(key);
    }),
  };
  return store;
}

@Component({
  imports: [DataGrid, GridSearch, FilterPills],
  // columnState() read above the grid, as an app's toolbar might (the demo does): the grid builds its columns
  // once before its own bindings are set.
  template: `
    <span>{{ grid.columnState().length }} columns</span>
    <dg-data-grid #grid [items]="rows" [columns]="columns()" storageKey="grid" [saveMode]="saveMode()">
      <!-- One element per @if: a block with several is projected whole, into the default slot. -->
      @if (withFilters()) {
        <dg-search />
      }
      @if (withFilters()) {
        <dg-filter-pills [filters]="pills" />
      }
    </dg-data-grid>
  `,
})
class Host {
  /** Adds a search box and status pills. Set before the first change detection. */
  readonly withFilters = signal(false);
  readonly rows: Row[] = [
    { id: 1, name: 'Ana', status: 'done' },
    { id: 2, name: 'Ben', status: 'todo' },
  ];
  readonly columns = signal<GridColumn<Row>[]>([{ field: 'id' }, { field: 'name' }, { field: 'status' }]);
  readonly pills: GridPillFilter<Row>[] = [{ field: 'status', label: 'Status', options: ['done', 'todo'] }];
  readonly saveMode = signal<'auto' | 'manual'>('auto');
}

/** The grid's protected members the tests drive, as the cog menu does. */
interface GridInternals {
  managedColumns: () => { uid?: string; hidden?: boolean }[];
  toggleColumn: (column: unknown, visible: boolean) => void;
}

describe('DataGrid saved settings', () => {
  let store: ReturnType<typeof memoryStore>;
  let fixture: ComponentFixture<Host>;
  let grid: DataGrid<Row>;

  async function setUp(saved: Record<string, unknown> = {}, mode: 'auto' | 'manual' = 'auto', withFilters = false) {
    store = memoryStore(saved);
    TestBed.configureTestingModule({
      providers: [provideDataGridStorage({ prefix: 'test:', storage: store })],
    });
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.saveMode.set(mode);
    fixture.componentInstance.withFilters.set(withFilters);
    fixture.detectChanges();
    await fixture.whenStable();
    grid = fixture.debugElement.query(By.directive(DataGrid)).componentInstance as DataGrid<Row>;
  }

  async function hide(id: string) {
    const internals = grid as unknown as GridInternals;
    const column = internals.managedColumns().find(c => c.uid === id);
    internals.toggleColumn(column, false);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const saved = () => JSON.parse(store.data.get(KEY) ?? 'null') as SavedGridState;
  const ids = () => grid.columnState().map(c => c.id);
  const hidden = () => grid.columnState().filter(c => c.hidden).map(c => c.id);

  it('writes nothing while it loads with nothing saved', async () => {
    await setUp();
    expect(store.setItem).not.toHaveBeenCalled();
    expect(store.removeItem).not.toHaveBeenCalled();
  });

  it('restores saved settings, and writes nothing back while loading', async () => {
    await setUp({ [KEY]: { version: 1, order: ['status', 'name', 'id'], hidden: ['id'] } });
    expect(ids()).toEqual(['status', 'name', 'id']);
    expect(hidden()).toEqual(['id']);
    expect(store.setItem).not.toHaveBeenCalled();
  });

  it('restores sort, filter text and dragged widths', async () => {
    await setUp({
      [KEY]: {
        version: 1,
        order: ['id', 'name', 'status'],
        widths: { name: '240px' },
        sort: { column: 'status', order: -1 },
        filters: { name: 'an' },
      },
    });
    const columns = (grid as unknown as { managedColumns: () => Record<string, unknown>[] }).managedColumns();
    const byId = new Map(columns.map(c => [c['uid'], c]));
    expect(byId.get('name')).toMatchObject({ width: '240px', defaultFilterValue: 'an' });
    expect(byId.get('status')).toMatchObject({ defaultSortOrder: -1 });
    expect(store.setItem).not.toHaveBeenCalled();
  });

  it('counts the toolbar filters on the rows the header filters let through', async () => {
    await setUp({ [KEY]: { version: 1, order: ['id', 'name', 'status'], filters: { name: 'an' } } });
    // "an" in the Name column: Ana, not Ben. Pills, member counts and "Showing X of Y" count these.
    expect(grid.toolbarFilters.shown().map(r => r.name)).toEqual(['Ana']);
  });

  it('sees rows changed in place after rowsChanged()', async () => {
    await setUp({ [KEY]: { version: 1, order: ['id', 'name', 'status'], filters: { name: 'an' } } });
    expect(grid.toolbarFilters.shown().map(r => r.id)).toEqual([1]);
    // Changed in place, same array: the cached text is kept until the app says so.
    fixture.componentInstance.rows[1].name = 'Dan';
    expect(grid.toolbarFilters.shown().map(r => r.id)).toEqual([1]);
    grid.rowsChanged();
    expect(grid.toolbarFilters.shown().map(r => r.id)).toEqual([1, 2]);
  });

  it('saves a change straight away in auto mode', async () => {
    await setUp();
    await hide('status');
    expect(store.setItem).toHaveBeenCalledTimes(1);
    expect(saved()).toMatchObject({ order: ['id', 'name', 'status'], hidden: ['status'] });
  });

  it('in manual mode, waits for save()', async () => {
    await setUp({}, 'manual');
    await hide('status');
    expect(store.setItem).not.toHaveBeenCalled();
    expect(grid.unsavedChanges()).toBe(true);

    grid.save();
    expect(saved()).toMatchObject({ hidden: ['status'] });
    expect(grid.unsavedChanges()).toBe(false);
  });

  it('in manual mode, has nothing unsaved once a change is undone', async () => {
    await setUp({}, 'manual');
    await hide('status');
    const internals = grid as unknown as GridInternals;
    internals.toggleColumn(internals.managedColumns().find(c => c.uid === 'status'), true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(grid.unsavedChanges()).toBe(false);
  });

  it('Reset all goes back to the defaults and removes the saved entry', async () => {
    await setUp({ [KEY]: { version: 1, order: ['status', 'name', 'id'], hidden: ['id'], fontSize: 16 } });
    grid.reset();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(ids()).toEqual(['id', 'name', 'status']);
    expect(hidden()).toEqual([]);
    expect(grid.fontSize()).toBeNull();
    expect(store.data.has(KEY)).toBe(false);
  });

  it('Clear filters clears the toolbar filters and the header filters, and nothing else', async () => {
    await setUp({
      [KEY]: { version: 1, order: ['id', 'name', 'status'], hidden: ['id'], filters: { name: 'an' }, toolbar: { pills: { status: ['done'] } } },
    }, 'auto', true);
    expect(grid.toolbarFilters.shown().map(r => r.name)).toEqual(['Ana']);
    grid.clearFilters();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(grid.toolbarFilters.shown().map(r => r.name)).toEqual(['Ana', 'Ben']);
    expect(grid.toolbarFilters.picks()).toEqual({});
    expect(hidden()).toEqual(['id']);
    expect(saved()).toMatchObject({ hidden: ['id'] });
    expect(saved().filters ?? {}).toEqual({});
  });

  it('in manual mode, Discard goes back to the saved settings', async () => {
    await setUp({ [KEY]: { version: 1, order: ['id', 'name', 'status'], hidden: ['id'] } }, 'manual');
    await hide('name');
    expect(grid.unsavedChanges()).toBe(true);
    grid.discard();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(hidden()).toEqual(['id']);
    expect(grid.unsavedChanges()).toBe(false);
    expect(store.setItem).not.toHaveBeenCalled();
  });

  // The filters report their picks again as they start, in their own order (and each picks object in its own
  // key order). That once counted as a change: "Unsaved changes" right after a reload.
  const savedWithFilters = {
    [KEY]: {
      version: 1,
      order: ['id', 'name', 'status'],
      hidden: [],
      toolbar: { pills: { status: ['done'] }, search: { text: '', keywords: ['ana'] } },
    },
  };

  it('in manual mode, has nothing unsaved after a reload with saved filter picks', async () => {
    await setUp(savedWithFilters, 'manual', true);
    // Restored: the pick and keyword filter the rows.
    expect(grid.toolbarFilters.picks()).toEqual({ pills: { status: ['done'] }, search: { keywords: ['ana'], text: '' } });
    expect(grid.unsavedChanges()).toBe(false);
  });

  it('in auto mode, writes nothing back after a reload with saved filter picks', async () => {
    await setUp(savedWithFilters, 'auto', true);
    expect(store.setItem).not.toHaveBeenCalled();
    expect(store.removeItem).not.toHaveBeenCalled();
  });

  it('keeps unsaved column changes when the columns input changes', async () => {
    await setUp({ [KEY]: { version: 1, order: ['status', 'name', 'id'] } }, 'manual');
    await hide('name');
    // The app adds a column: the grid rebuilds its columns, but from what the user has now, not from storage.
    fixture.componentInstance.columns.update(columns => [...columns, { field: 'name', id: 'nickname' }]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(ids()).toEqual(['status', 'name', 'id', 'nickname']);
    expect(hidden()).toEqual(['name']);
    expect(grid.unsavedChanges()).toBe(true);
  });
});

/** Cells built for the Name column since the last reset: how much the grid draws. */
let builtCells = 0;

@Component({ template: '{{ item.name }}' })
class CountingCell {
  item!: Row;
  column!: ColumnDefinition<Row>;
  constructor() {
    builtCells++;
  }
}

@Component({
  imports: [DataGrid],
  template: `<dg-data-grid [items]="rows" [columns]="columns" [pageSize]="10" showAllOption />`,
})
class AllRowsHost {
  readonly rows: Row[] = Array.from({ length: 300 }, (_, id) => ({ id, name: `Name ${id}`, status: 'todo' }));
  readonly columns: GridColumn<Row>[] = [{ field: 'id' }, { field: 'name', renderer: CountingCell }, { field: 'status' }];
}

describe('DataGrid switching between All and pages', () => {
  let fixture: ComponentFixture<AllRowsHost>;
  let element: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(AllRowsHost);
    element = fixture.nativeElement as HTMLElement;
    document.body.appendChild(element);
    await settle();
  });

  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 20));
    fixture.detectChanges();
  }

  async function pickAll() {
    const select = element.querySelector<HTMLSelectElement>('select.clr-page-size-select')!;
    select.selectedIndex = select.options.length - 1;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(element.querySelector('.dg-virtual')).not.toBeNull();
  }

  async function reset() {
    (fixture.debugElement.query(By.directive(DataGrid)).componentInstance as DataGrid<Row>).reset();
    await settle();
    expect(element.querySelector('.dg-virtual')).toBeNull();
  }

  /** Picks up the first header and lets go: whether the drag started, and what's in the grid and left outside it. */
  async function dragHeader() {
    const header = element.querySelector('clr-dg-column')!;
    const mouse = (type: string, x: number, target: EventTarget) =>
      target.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true, buttons: 1, detail: 1, clientX: x, clientY: 1, screenX: x, screenY: 1 }),
      );
    mouse('mousedown', 1, header);
    mouse('mousemove', 20, document);
    mouse('mousemove', 30, document);
    const started = !!element.querySelector('.cdk-drag-placeholder');
    mouse('mouseup', 30, document);
    await settle();
    return {
      started,
      headers: element.querySelectorAll('clr-dg-column:not(.cdk-drag-preview, .cdk-drag-placeholder)').length,
      strays: document.querySelectorAll('body > clr-dg-column, .cdk-drag-preview, .cdk-drag-placeholder').length,
    };
  }
  const worked = { started: true, headers: 3, strays: 0 };

  // CDK remembers the drop list's scroll containers from the first drag, and appfx swaps the container when
  // virtual scrolling turns on or off: the next drag threw halfway, leaving the header outside the grid.
  it('headers can still be dragged after Reset all leaves All', async () => {
    await pickAll();
    expect(await dragHeader()).toEqual(worked);
    await reset();
    expect(await dragHeader()).toEqual(worked);
  });

  it('headers can still be dragged after picking All', async () => {
    expect(await dragHeader()).toEqual(worked);
    await pickAll();
    expect(await dragHeader()).toEqual(worked);
  });

  it('Reset all from All draws one page, not every row first', async () => {
    await pickAll();
    builtCells = 0;
    await reset();
    // One page, built again when the columns are.
    expect(builtCells).toBeLessThanOrEqual(30);
  });
});
