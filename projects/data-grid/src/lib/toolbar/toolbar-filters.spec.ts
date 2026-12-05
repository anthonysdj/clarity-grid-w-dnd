import { DestroyRef } from '@angular/core';
import { ToolbarFilters } from './toolbar-filters';

const rows = [1, 2, 3, 4, 5, 6];

/** A DestroyRef the test destroys by hand. */
function lifetime() {
  const callbacks: (() => void)[] = [];
  const ref = { onDestroy: (fn: () => void) => (callbacks.push(fn), () => {}) } as unknown as DestroyRef;
  return { ref, destroy: () => callbacks.forEach(fn => fn()) };
}

describe('ToolbarFilters', () => {
  it('shows the rows every filter lets through, and counts each on the rows the others let through', () => {
    const filters = new ToolbarFilters(() => rows);
    const even = filters.register('even', lifetime().ref, () => {});
    const small = filters.register('small', lifetime().ref, () => {});
    even.update(n => n % 2 === 0, ['even']);
    small.update(n => n <= 4, ['small']);
    expect(filters.shown()).toEqual([2, 4]);
    expect(even.otherRows()).toEqual([1, 2, 3, 4]);
    expect(small.otherRows()).toEqual([2, 4, 6]);
  });

  it('hands each filter its restored picks, and drops empty ones', () => {
    const filters = new ToolbarFilters(() => rows);
    filters.restore({ pills: { status: ['done'] }, search: { keywords: [], text: '' } });
    expect(filters.picks()).toEqual({ pills: { status: ['done'] } });
    expect(filters.register('pills', lifetime().ref, () => {}).saved).toEqual({ status: ['done'] });
  });

  it('keeps a key in place when its picks change, so the saved order stays put', () => {
    const filters = new ToolbarFilters(() => rows);
    filters.restore({ a: ['1'], b: ['2'] });
    filters.register('a', lifetime().ref, () => {}).update(null, ['3']);
    expect(Object.keys(filters.picks())).toEqual(['a', 'b']);
  });

  it('clears every pick and tells every filter on Reset all', () => {
    const filters = new ToolbarFilters(() => rows);
    const onReset = vi.fn();
    filters.register('a', lifetime().ref, onReset).update(n => n > 3, ['x']);
    filters.reset();
    expect(filters.picks()).toEqual({});
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('hands every filter its picks back (Undo, Discard), and none to a filter left out', () => {
    const filters = new ToolbarFilters(() => rows);
    const onA = vi.fn();
    const onB = vi.fn();
    filters.register('a', lifetime().ref, onA);
    filters.register('b', lifetime().ref, onB);
    filters.apply({ a: ['x'], b: [] });
    expect(filters.picks()).toEqual({ a: ['x'] });
    expect(onA).toHaveBeenCalledWith(['x']);
    expect(onB).toHaveBeenCalledWith(undefined);
  });

  it('forgets a filter when it is destroyed', () => {
    const filters = new ToolbarFilters(() => rows);
    const life = lifetime();
    filters.register('a', life.ref, () => {}).update(n => n > 3, ['x']);
    expect(filters.any()).toBe(true);
    life.destroy();
    expect(filters.any()).toBe(false);
    expect(filters.shown()).toEqual(rows);
    expect(filters.picks()).toEqual({});
  });
});
