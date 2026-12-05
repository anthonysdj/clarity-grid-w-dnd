import { GridColumn } from '../grid/data-grid.types';
import { fieldText, RowTextCache, textMatches } from './row-text';

interface Person {
  name: string;
  email: string;
}
interface Task {
  key: string;
  owner: Person;
  assignees: Person[];
  status?: string;
  updatedAt: number;
}

const task: Task = {
  key: 'TE-1042',
  owner: { name: 'Ana Santos', email: 'ana@example.com' },
  assignees: [
    { name: 'Ben Okafor', email: 'ben@example.com' },
    { name: 'Chloé Martin', email: 'chloe@example.com' },
  ],
  updatedAt: Date.UTC(2026, 5, 3, 12),
};

/** What a column's header filter does with the typed text (see toDefinition). */
const headerFilter = (column: GridColumn<Task>, search: string) =>
  textMatches(fieldText(task, column.field, column), search);

describe('column header filter text', () => {
  it('finds a name or email inside an object value (the Author column)', () => {
    const author: GridColumn<Task> = { field: 'owner', label: 'Author' };
    expect(headerFilter(author, 'ana')).toBe(true);
    expect(headerFilter(author, 'ana@example')).toBe(true);
    expect(headerFilter(author, 'ben')).toBe(false);
  });

  it('finds any entry of an array of objects (the Assigned to column)', () => {
    const assigned: GridColumn<Task> = { field: 'assignees', label: 'Assigned to', each: p => p.name };
    expect(headerFilter(assigned, 'okafor')).toBe(true);
    expect(headerFilter(assigned, 'chloe')).toBe(true); // accents don't matter
    expect(headerFilter(assigned, 'ana')).toBe(false);
  });

  it('needs every typed word, matches plain text as before, and an empty search matches all', () => {
    const key: GridColumn<Task> = { field: 'key' };
    expect(headerFilter(key, 'te-10')).toBe(true);
    expect(headerFilter({ field: 'owner' }, 'ana santos')).toBe(true);
    expect(headerFilter({ field: 'owner' }, 'ana okafor')).toBe(false);
    expect(headerFilter(key, '  ')).toBe(true);
  });

  it("finds dates as they're written, and the column's `empty` text", () => {
    expect(headerFilter({ field: 'updatedAt', format: v => new Date(v).toISOString() }, 'jun 2026')).toBe(true);
    expect(headerFilter({ field: 'status', empty: 'No status' }, 'no status')).toBe(true);
  });
});

describe('RowTextCache', () => {
  it('builds a row\'s text once, and again only for a replaced row', () => {
    const cache = new RowTextCache<Task>();
    const owner: GridColumn<Task> = { field: 'owner', format: vi.fn((o: Person) => o.name) };
    expect(cache.text(task, 'owner', owner)).toContain('ana santos');
    cache.text(task, 'owner', owner);
    expect(owner.format).toHaveBeenCalledTimes(1);

    // Replaced by a new object (the way to change a row): new text.
    const renamed = { ...task, owner: { name: 'Zoe Lee', email: 'zoe@example.com' } };
    expect(cache.text(renamed, 'owner', owner)).toContain('zoe lee');
    // Changed in place: the old text stays (the grid's rowsChanged() makes a new cache).
    task.owner.name = 'Changed';
    expect(cache.text(task, 'owner', owner)).toContain('ana santos');
    task.owner.name = 'Ana Santos';
  });

  it('reads values at a path once, as text', () => {
    const cache = new RowTextCache<Task>();
    expect(cache.valuesOf(task, 'assignees.name')).toEqual(['Ben Okafor', 'Chloé Martin']);
    expect(cache.valuesOf(task, 'assignees.name')).toBe(cache.valuesOf(task, 'assignees.name'));
  });
});
