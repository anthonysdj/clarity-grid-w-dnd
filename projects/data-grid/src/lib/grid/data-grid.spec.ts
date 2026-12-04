import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DataGrid } from './data-grid';
import { GridColumn } from './data-grid.types';
import { DataGridStore, provideDataGridStorage } from './grid-storage';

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
Element.prototype.scrollIntoView ??= function () {};
Element.prototype.getAnimations ??= () => [];
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
})) as typeof window.matchMedia;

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
    setItem: vi.fn((key: string, value: string) => void data.set(key, value)),
    removeItem: vi.fn((key: string) => void data.delete(key)),
  };
  return store;
}

@Component({
  imports: [DataGrid],
  template: `
    <dg-data-grid [items]="rows" [columns]="columns" storageKey="grid" [saveMode]="saveMode()" />
  `,
})
class Host {
  readonly rows: Row[] = [
    { id: 1, name: 'Ana', status: 'done' },
    { id: 2, name: 'Ben', status: 'todo' },
  ];
  readonly columns: GridColumn<Row>[] = [{ field: 'id' }, { field: 'name' }, { field: 'status' }];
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

  async function setUp(saved: Record<string, unknown> = {}, mode: 'auto' | 'manual' = 'auto') {
    store = memoryStore(saved);
    TestBed.configureTestingModule({
      providers: [provideDataGridStorage({ prefix: 'test:', storage: store })],
    });
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.saveMode.set(mode);
    fixture.detectChanges();
    await fixture.whenStable();
    grid = fixture.debugElement.query(By.directive(DataGrid)).componentInstance;
  }

  async function hide(id: string) {
    const internals = grid as unknown as GridInternals;
    const column = internals.managedColumns().find(c => c.uid === id);
    internals.toggleColumn(column, false);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const saved = () => JSON.parse(store.data.get(KEY) ?? 'null');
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
});
