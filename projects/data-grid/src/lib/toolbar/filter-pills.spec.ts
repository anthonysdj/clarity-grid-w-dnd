import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DataGrid } from './data-grid';
import { FilterPills, GridPillFilter, GridPillSelection } from './filter-pills';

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

/** What FilterPills uses of the grid, with the rows the toolbar filters let through. */
function fakeGrid(saved: Record<string, unknown> = {}) {
  const rowFilters = signal<Record<string, (item: unknown) => boolean>>({});
  return {
    items: signal(tasks),
    toolbarState: signal(saved),
    toolbarFilterCount: signal(0),
    toolbarResets: signal(0),
    rowsWithout: () => tasks,
    setToolbarFilter(key: string, filter: ((item: unknown) => boolean) | null) {
      rowFilters.update(({ [key]: _old, ...rest }) => (filter ? { ...rest, [key]: filter } : rest));
    },
    setToolbarState: vi.fn(),
    shownIds: () => tasks.filter(t => Object.values(rowFilters()).every(f => f(t))).map(t => t.id),
  };
}

@Component({
  imports: [FilterPills],
  template: `<dg-filter-pills [filters]="filters" [(selected)]="selected" />`,
})
class Host {
  readonly filters: GridPillFilter<Task>[] = [
    { field: 'type', label: 'Type', options: ['element', 'instance'] },
    { field: 'status', label: 'Status', options: ['done', 'doing', 'todo'] },
  ];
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
    expect(grid.setToolbarState).toHaveBeenLastCalledWith('pills', { status: ['done'] });
    await pick({});
    expect(grid.setToolbarState).toHaveBeenLastCalledWith('pills', undefined);
  });

  it('starts with the picks the grid restored', async () => {
    await setUp({ pills: { status: ['todo'] } });
    expect(fixture.componentInstance.selected()).toEqual({ status: ['todo'] });
    expect(grid.shownIds()).toEqual([3, 5]);
  });

  it("clears its picks on the grid's Reset all", async () => {
    await setUp();
    await pick({ type: ['instance'] });
    grid.toolbarResets.update(n => n + 1);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.selected()).toEqual({});
    expect(grid.shownIds()).toEqual([1, 2, 3, 4, 5]);
  });
});
