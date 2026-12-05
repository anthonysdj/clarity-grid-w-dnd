import { ColumnDefinition } from '@clr/addons/datagrid';
import { KEEP_ORDER, sortRows } from './sort-rows';

interface Row {
  name: string;
  estimate?: number;
  owner?: { name: string };
}

const rows: Row[] = [
  { name: 'Task 10', estimate: 8, owner: { name: 'Ben' } },
  { name: 'task 2', owner: { name: 'Ana' } },
  { name: 'Task 1', estimate: 3 },
];

const column = (field: string, order: number): ColumnDefinition<Row> =>
  ({ uid: field, displayName: field, field, sortAndFilterByField: field, defaultSortOrder: order }) as ColumnDefinition<Row>;
const text = (row: Row, field: string) => String((row as unknown as Record<string, { name?: string }>)[field]?.name ?? '');
const names = (list: Row[]) => list.map(r => r.name);

describe('sortRows (virtual scrolling)', () => {
  it('leaves the rows alone when no column is sorted', () => {
    expect(sortRows(rows, [column('name', 0)], text)).toBe(rows);
  });

  it('sorts text naturally, ignoring case, both ways', () => {
    expect(names(sortRows(rows, [column('name', 1)], text))).toEqual(['Task 1', 'task 2', 'Task 10']);
    expect(names(sortRows(rows, [column('name', -1)], text))).toEqual(['Task 10', 'task 2', 'Task 1']);
  });

  it('sorts numbers as numbers, with empty values last either way', () => {
    expect(names(sortRows(rows, [column('estimate', 1)], text))).toEqual(['Task 1', 'Task 10', 'task 2']);
    expect(names(sortRows(rows, [column('estimate', -1)], text))).toEqual(['Task 10', 'Task 1', 'task 2']);
  });

  it('sorts by field when the column has the grid\'s KEEP_ORDER, which leaves Clarity\'s order alone', () => {
    const owner = { ...column('owner', 1), sortComparator: KEEP_ORDER };
    expect(names(sortRows(rows, [owner], text))).toEqual(['task 2', 'Task 10', 'Task 1']);
    expect([...rows].sort((a, b) => -KEEP_ORDER.compare(a, b))).toEqual(rows);
  });

  it('sorts objects by their text', () => {
    expect(names(sortRows(rows, [column('owner', 1)], text))).toEqual(['task 2', 'Task 10', 'Task 1']);
  });
});
