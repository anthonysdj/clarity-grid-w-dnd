import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DataGrid } from '../grid/data-grid';
import { FilterPills, GridPillFilter, GridPillSelection } from './filter-pills';
import { ToolbarFilters } from './toolbar-filters';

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
    shownIds: () => toolbarFilters.shown().map(t => t.id),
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
    expect(grid.toolbarFilters.picks()).toEqual({ pills: { status: ['done'] } });
    await pick({});
    expect(grid.toolbarFilters.picks()).toEqual({});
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
