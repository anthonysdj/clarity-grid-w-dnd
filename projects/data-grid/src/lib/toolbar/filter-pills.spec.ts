import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DataGrid } from '../grid/data-grid';
import { FilterPills, GridPillFilter, GridPillSelection } from './filter-pills';
import { ToolbarFilters } from './toolbar-filters';
import { RowTextCache } from '../shared/row-text';

interface Task {
  id: number;
  type: 'element' | 'instance';
  status: 'done' | 'doing' | 'todo';
}

const tasks: Task[] = [
  { id: 1, type: 'element', status: 'done' },
  { id: 2, type: 'element', status: 'doing' },
  { id: 3, type: 'element', status: 'todo' },
  { id: 4, type: 'instance', status: 'done' },
  { id: 5, type: 'instance', status: 'todo' },
];

/** What FilterPills uses of the grid: its rows, and the real toolbar filters module, with saved picks restored. */
function fakeGrid(saved: Record<string, unknown> = {}) {
  const toolbarFilters = new ToolbarFilters<Task>(() => tasks);
  toolbarFilters.restore(saved);
  return {
    items: signal(tasks),
    toolbarFilters,
    rowText: signal(new RowTextCache<Task>()),
    shownIds: () => toolbarFilters.shown().map(t => t.id),
  };
}

@Component({
  imports: [FilterPills],
  template: `<dg-filter-pills [filters]="filters()" [(selected)]="selected" />`,
})
class Host {
  readonly filters = signal<GridPillFilter<Task>[]>([
    { field: 'type', label: 'Type', options: ['element', 'instance'] },
    { field: 'status', label: 'Status', options: ['done', 'doing', 'todo'] },
  ]);
  readonly selected = signal<GridPillSelection>({});
}

interface GroupCounts {
  field: string;
  all: number;
  pills: { value: string; count: number }[];
}

describe('FilterPills', () => {
  let grid: ReturnType<typeof fakeGrid>;
  let fixture: ComponentFixture<Host>;

  async function setUp(saved: Record<string, unknown> = {}) {
    grid = fakeGrid(saved);
    TestBed.overrideComponent(Host, { set: { providers: [{ provide: DataGrid, useValue: grid }] } });
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function pick(selection: GridPillSelection) {
    fixture.componentInstance.selected.set(selection);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** Each group's pill counts, by value. */
  function counts(): Record<string, Record<string, number>> {
    const pills = fixture.debugElement.query(By.directive(FilterPills)).componentInstance as FilterPills;
    const groups = (pills as unknown as { groups: () => GroupCounts[] }).groups();
    return Object.fromEntries(groups.map(g => [g.field, Object.fromEntries(g.pills.map(p => [p.value, p.count]))]));
  }

  it('shows every row with nothing picked', async () => {
    await setUp();
    expect(grid.shownIds()).toEqual([1, 2, 3, 4, 5]);
  });

  it('matches any pick within a group, and all groups together', async () => {
    await setUp();
    await pick({ type: ['element'], status: ['done', 'doing'] });
    expect(grid.shownIds()).toEqual([1, 2]);
  });

  it("counts each group on the rows the other groups' picks let through", async () => {
    await setUp();
    await pick({ type: ['element'] });
    // Status counts follow the type pick; type counts don't change with their own pick.
    expect(counts()['status']).toEqual({ done: 1, doing: 1, todo: 1 });
    expect(counts()['type']).toEqual({ element: 3, instance: 2 });

    await pick({ type: ['element'], status: ['todo'] });
    expect(counts()['type']).toEqual({ element: 1, instance: 1 });
  });

  it('reports its picks to the grid to save, and nothing when none', async () => {
    await setUp();
    await pick({ status: ['done'] });
    expect(grid.toolbarFilters.picks()).toEqual({ pills: { status: ['done'] } });
    await pick({});
    expect(grid.toolbarFilters.picks()).toEqual({});
  });

  it('stops filtering by a group the app takes out, and filters again when it is back', async () => {
    await setUp();
    await pick({ type: ['element'], status: ['todo'] });
    expect(grid.shownIds()).toEqual([3]);
    const all = fixture.componentInstance.filters();
    fixture.componentInstance.filters.set([all[0]]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(grid.shownIds()).toEqual([1, 2, 3]);
    fixture.componentInstance.filters.set(all);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(grid.shownIds()).toEqual([3]);
  });

  it('starts with the picks the grid restored', async () => {
    await setUp({ pills: { status: ['todo'] } });
    expect(fixture.componentInstance.selected()).toEqual({ status: ['todo'] });
    expect(grid.shownIds()).toEqual([3, 5]);
  });

  it("clears its picks on the grid's Reset all", async () => {
    await setUp();
    await pick({ type: ['instance'] });
    grid.toolbarFilters.reset();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.selected()).toEqual({});
    expect(grid.shownIds()).toEqual([1, 2, 3, 4, 5]);
  });
});

interface Item {
  id: number;
  status?: string;
}
const items: Item[] = [{ id: 1, status: 'done' }, { id: 2, status: 'todo' }, { id: 3 }, { id: 4, status: '' }];

/** Rows with no status (missing and ''), for `empty`. */
@Component({
  imports: [FilterPills],
  template: `<dg-filter-pills [filters]="filters" [(selected)]="selected" />`,
})
class EmptyHost {
  filters: GridPillFilter<Item>[] = [];
  readonly selected = signal<GridPillSelection>({});
}

describe('FilterPills with rows that have no value', () => {
  let fixture: ComponentFixture<EmptyHost>;
  let toolbarFilters: ToolbarFilters<Item>;

  async function setUp(filter: GridPillFilter<Item>) {
    toolbarFilters = new ToolbarFilters<Item>(() => items);
    const grid = { items: signal(items), toolbarFilters, rowText: signal(new RowTextCache<Item>()) };
    TestBed.overrideComponent(EmptyHost, { set: { providers: [{ provide: DataGrid, useValue: grid }] } });
    fixture = TestBed.createComponent(EmptyHost);
    fixture.componentInstance.filters = [filter];
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function pick(values: string[]) {
    fixture.componentInstance.selected.set({ status: values });
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function pills(): { value: string; count: number }[] {
    const pills = fixture.debugElement.query(By.directive(FilterPills)).componentInstance as { groups: () => GroupCounts[] };
    return pills.groups()[0].pills.map(p => ({ value: p.value, count: p.count }));
  }

  const shownIds = () => toolbarFilters.shown().map(i => i.id);

  it('gives them a pill of their own, last, when `empty` is a new value', async () => {
    await setUp({ field: 'status', options: ['done', 'todo'], empty: 'No status' });
    expect(pills()).toEqual([
      { value: 'done', count: 1 },
      { value: 'todo', count: 1 },
      { value: 'No status', count: 2 },
    ]);
    await pick(['No status']);
    expect(shownIds()).toEqual([3, 4]);
  });

  it('counts them as that value when `empty` is one of the values', async () => {
    await setUp({ field: 'status', options: ['done', 'todo'], empty: 'todo' });
    expect(pills()).toEqual([
      { value: 'done', count: 1 },
      { value: 'todo', count: 3 },
    ]);
    await pick(['todo']);
    expect(shownIds()).toEqual([2, 3, 4]);
  });

  it('leaves them out of every pill without `empty`', async () => {
    await setUp({ field: 'status', options: ['done', 'todo'] });
    expect(pills().map(p => p.count)).toEqual([1, 1]);
  });

  /** Clicks the pill with this text (its count left out). */
  async function click(label: string) {
    const all = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.dg-pill'));
    all.find(pill => pill.firstChild!.textContent!.trim() === label)!.click();
    fixture.detectChanges();
    await fixture.whenStable();
  }
  const picked = () => fixture.componentInstance.selected()['status'];

  it('toggles pills by click, keeping the picks in pill order, and All clears them', async () => {
    await setUp({ field: 'status', options: ['done', { value: 'todo', label: 'To do' }] });
    await click('To do');
    await click('done');
    expect(picked()).toEqual(['done', 'todo']);
    expect(shownIds()).toEqual([1, 2]);
    await click('done');
    expect(picked()).toEqual(['todo']);
    await click('All');
    expect(picked()).toBeUndefined();
    expect(shownIds()).toEqual([1, 2, 3, 4]);
  });

  it('replaces the pick with `multiple: false`', async () => {
    await setUp({ field: 'status', options: ['done', 'todo'], multiple: false });
    await click('done');
    await click('todo');
    expect(picked()).toEqual(['todo']);
  });

  it('finds the values in the rows without `options`, and keeps a picked one that is gone, to unpick it', async () => {
    await setUp({ field: 'status', empty: { value: 'none', label: 'No status' } });
    const values = () => pills().map(p => p.value);
    await pick(['old']);
    expect(values()).toEqual(['done', 'old', 'todo', 'none']);
    expect(shownIds()).toEqual([]);
    await click('old');
    expect(values()).toEqual(['done', 'todo', 'none']);
    await click('No status');
    expect(shownIds()).toEqual([3, 4]);
  });

  it('ignores saved picks that are no longer an option', async () => {
    await setUp({ field: 'status', options: ['done', 'todo'] });
    await pick(['archived']);
    expect(shownIds()).toEqual([1, 2, 3, 4]);
  });
});
