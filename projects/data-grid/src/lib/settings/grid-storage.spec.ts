import { parseSavedState } from './grid-storage';

describe('parseSavedState', () => {
  it('reads a full entry', () => {
    const state = parseSavedState({
      version: 1,
      order: ['b', 'a'],
      hidden: ['a'],
      widths: { b: '240px' },
      sort: { column: 'b', order: -1 },
      filters: { b: 'x' },
      fontSize: 15,
      extra: { any: 'thing' },
      toolbar: { search: { keywords: ['jun 2026'], text: '' } },
    });
    expect(state).toEqual({
      version: 1,
      order: ['b', 'a'],
      hidden: ['a'],
      widths: { b: '240px' },
      sort: { column: 'b', order: -1 },
      filters: { b: 'x' },
      fontSize: 15,
      extra: { any: 'thing' },
      toolbar: { search: { keywords: ['jun 2026'], text: '' } },
    });
  });

  it('reads the old format: a bare array of column ids', () => {
    expect(parseSavedState(['b', 'a', 3])).toEqual({ version: 1, order: ['b', 'a'] });
  });

  it('drops malformed parts and keeps the rest (entries can be old or edited by hand)', () => {
    const state = parseSavedState({
      order: ['a', 1, null],
      widths: { a: '240px', b: 'wide', c: 12 },
      sort: { column: 'a', order: 2 },
      fontSize: 'big',
      toolbar: ['not', 'a', 'record'],
    });
    expect(state).toEqual({ version: 1, order: ['a'], widths: { a: '240px' } });
  });

  it('keeps pinned row ids that are strings or numbers', () => {
    expect(parseSavedState({ pinned: ['a', 2, null, { id: 3 }] })).toEqual({ version: 1, pinned: ['a', 2] });
  });

  it('ignores paging, which is not saved', () => {
    expect(parseSavedState({ version: 1, pageSize: 50, page: 3 })).toEqual({ version: 1 });
  });

  it('returns null for anything else', () => {
    expect(parseSavedState(null)).toBeNull();
    expect(parseSavedState('text')).toBeNull();
    expect(parseSavedState(42)).toBeNull();
  });
});
