import { signal } from '@angular/core';
import { ColumnDefinition } from '@clr/addons/datagrid';
import { ColumnList } from './column-list';

const def = (uid: string): ColumnDefinition<unknown> => ({ uid, displayName: uid, field: uid });

function setUp() {
  const actions = def('__actions');
  const [a, b, c] = [def('a'), def('b'), def('c')];
  const columns = signal([a, b, c, actions]);
  return { list: new ColumnList(columns, () => actions), columns, actions, a, b, c };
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
    const actions = def('__actions');
    const [a, b] = [def('a'), def('b')];
    const columns = signal([pin, a, b, actions]);
    const list = new ColumnList(columns, () => actions, () => pin);
    expect(ids(list.managed())).toEqual(['a', 'b']);
    list.adoptOrder([a, pin, b, actions]);
    expect(ids(columns())).toEqual(['__pin', 'a', 'b', '__actions']);
    list.move(1, 0);
    expect(ids(columns())).toEqual(['__pin', 'b', 'a', '__actions']);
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
});
