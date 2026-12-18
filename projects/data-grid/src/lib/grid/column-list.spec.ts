import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ColumnDefinition, DatagridComponent } from '@clr/addons/datagrid';
import { ColumnList } from './column-list';

const def = (uid: string): ColumnDefinition<unknown> => ({ uid, displayName: uid, field: uid });

function setUp(pin: ColumnDefinition<unknown> | null = null) {
  const actions = def('__actions');
  const [a, b, c] = [def('a'), def('b'), def('c')];
  const columns = signal([...(pin ? [pin] : []), a, b, c, actions]);
  // What appfx builds its headers from, each time it does.
  const built: { uid?: string; sort: unknown; filter: unknown }[][] = [];
  const datagrid = {
    rebuildColumnViews: (visible: ColumnDefinition<unknown>[]) =>
      built.push(visible.map(v => ({ uid: v.uid, sort: v.defaultSortOrder, filter: v.defaultFilterValue as unknown }))),
  } as unknown as DatagridComponent<unknown>;
  const list = TestBed.runInInjectionContext(
    () => new ColumnList(columns, { actions: () => actions, pin: () => pin, datagrid: () => datagrid }),
  );
  return { list, columns, actions, a, b, c, built };
}

const ids = (columns: ColumnDefinition<unknown>[]) => columns.map(col => col.uid);

describe('ColumnList', () => {
  it('keeps the actions column last after a header drag', () => {
    const { list, columns, actions, a, b, c } = setUp();
    list.adoptOrder([b, actions, a, c]);
    expect(ids(columns())).toEqual(['b', 'a', 'c', '__actions']);
  });

  it('keeps the pin column first, and out of the managed columns', () => {
    const pin = def('__pin');
    const { list, columns, actions, a, b, c } = setUp(pin);
    expect(ids(list.managed())).toEqual(['a', 'b', 'c']);
    list.adoptOrder([a, pin, b, c, actions]);
    expect(ids(columns())).toEqual(['__pin', 'a', 'b', 'c', '__actions']);
    list.move(1, 0);
    expect(ids(columns())).toEqual(['__pin', 'b', 'a', 'c', '__actions']);
  });

  it("keeps the grid's own array when the order is already right", () => {
    const { list, columns, actions, a, b, c } = setUp();
    const fromGrid = [c, a, b, actions];
    list.adoptOrder(fromGrid);
    expect(columns()).toBe(fromGrid);
  });

  it('moves columns in a new array, actions last', () => {
    const { list, columns } = setUp();
    const before = columns();
    list.move(0, 2);
    expect(ids(columns())).toEqual(['b', 'c', 'a', '__actions']);
    expect(columns()).not.toBe(before);
  });

  it('restores the defaults onto the definitions it already holds', () => {
    const { list, columns, a, b, c } = setUp();
    list.move(2, 0);
    b.hidden = true;
    b.width = '300px';
    list.restore([def('a'), { ...def('b'), width: '100px' }, def('c')]);
    expect(ids(columns())).toEqual(['a', 'b', 'c', '__actions']);
    // The same objects, so Clarity's per-column state stays in step.
    expect(columns().slice(0, 3)).toEqual([a, b, c]);
    expect(columns()[1]).toBe(b);
    expect(b.hidden).toBeFalsy();
    expect(b.width).toBe('100px');
  });

  it("clears one column's header filter, or all of them, in a new array", () => {
    const { list, columns, a, b } = setUp();
    a.defaultFilterValue = 'ana';
    b.defaultFilterValue = 'done';
    const before = columns();
    expect(list.clearFilters('a')).toBe(true);
    expect([a.defaultFilterValue, b.defaultFilterValue]).toEqual([undefined, 'done']);
    expect(columns()).not.toBe(before);
    expect(list.clearFilters()).toBe(true);
    expect(b.defaultFilterValue).toBeUndefined();
    expect(list.clearFilters()).toBe(false);
  });

  describe("rebuilding appfx's headers", () => {
    const ASC = 1;
    const DESC = -1;
    const sorted = (uid: string, order: number) =>
      ['a', 'b', 'c'].map(id => ({ ...def(id), defaultSortOrder: id === uid ? order : undefined }));
    /** What appfx does when the header sorted before reports its sort gone, in the render after a change. */
    const oldHeaderReports = (columns: ColumnDefinition<unknown>[]) => columns.forEach(c => (c.defaultSortOrder = 0));
    const sortsOf = (built: { uid?: string; sort: unknown }[]) => built.filter(v => v.sort).map(v => [v.uid, v.sort]);

    it("waits for the render, and keeps the restored sort through the old header's report", () => {
      const { list, columns, a, built } = setUp();
      a.defaultSortOrder = ASC;
      list.restore(sorted('b', DESC));
      expect(built).toEqual([]);
      oldHeaderReports(columns());
      TestBed.tick();
      expect(built.map(sortsOf)).toEqual([[['b', DESC]]]);
      expect(built[0].map(v => v.uid)).toEqual(['a', 'b', 'c', '__actions']);
      TestBed.tick();
      expect(built).toHaveLength(1);
    });

    it('rebuilds once for two quick restores, with the sort of the last', () => {
      const { list, columns, built } = setUp();
      list.restore(sorted('b', DESC));
      list.restore(sorted('c', ASC));
      oldHeaderReports(columns());
      TestBed.tick();
      expect(built.map(sortsOf)).toEqual([[['c', ASC]]]);
    });

    it('keeps the restored sort when the app passes new columns in the same render', () => {
      const { list, columns, actions, built } = setUp();
      list.restore(sorted('b', DESC));
      columns.set([def('a'), def('b'), def('c'), actions]);
      TestBed.tick();
      expect(built.map(sortsOf)).toEqual([[['b', DESC]]]);
    });

    it('rebuilds after a header filter is cleared, keeping the sort; not when there was none', () => {
      const { list, a, b, built } = setUp();
      list.clearFilters();
      TestBed.tick();
      expect(built).toEqual([]);
      a.defaultFilterValue = 'ana';
      b.defaultSortOrder = ASC;
      list.clearFilters('a');
      TestBed.tick();
      expect(built.map(sortsOf)).toEqual([[['b', ASC]]]);
      expect(built[0][0].filter).toBeUndefined();
    });

    it('rebuilds when a sorted column is shown again, keeping its sort; not for an unsorted one', () => {
      const { list, a, b, built } = setUp();
      a.hidden = true;
      list.setVisible(a, true);
      TestBed.tick();
      expect(built).toEqual([]);
      b.defaultSortOrder = ASC;
      list.setVisible(b, false);
      TestBed.tick();
      expect(built).toEqual([]);
      list.showAll();
      TestBed.tick();
      expect(built.map(sortsOf)).toEqual([[['b', ASC]]]);
      expect(built[0].map(v => v.uid)).toEqual(['a', 'b', 'c', '__actions']);
    });
  });
});
