import { ColumnDefinition } from '@clr/addons/datagrid';
import { valueAt } from './paths';

/*
 * The grid sorts the rows itself, in pages and in virtual scrolling alike, and hands them to Clarity in order:
 * - Clarity's default compares raw values, so objects and arrays (an author `{ name, email }`, a list of
 *   people) never sorted (user's bug: Assigned to stayed in row order in pages);
 * - Clarity reverses its comparison for descending, empty values too, but they belong at the bottom both ways
 *   (user's choice).
 * Each sortable column gives Clarity a KeepOrder as its comparator: Clarity still shows the sort arrows and
 * reports the sort, and its (stable) sort leaves the grid's order as it is.
 */

/** A comparator, as Clarity takes it: `compare(a, b)` ascending, reversed by Clarity for descending. */
export interface RowComparator<T> {
  compare(a: T, b: T): number;
}

/** A column's `sortComparator`: all rows equal, so Clarity keeps the order the grid sorted them in. */
class KeepOrder implements RowComparator<unknown> {
  compare(): number {
    return 0;
  }
}

const keepOrders = new Map<string, KeepOrder>();

/**
 * The KeepOrder of the column with this id. One per column: Clarity tells the sorted column by its comparator,
 * so with a shared one a click on another header took the sort off instead of sorting by it. And always the
 * same one for an id, so a sorted column stays the sorted one when the app passes new `columns`.
 */
export function keepOrder(columnId: string): RowComparator<unknown> {
  const comparator = keepOrders.get(columnId) ?? new KeepOrder();
  keepOrders.set(columnId, comparator);
  return comparator;
}

/**
 * `items` sorted by the sorted column of `columns` (the one whose `defaultSortOrder` appfx set: 1 ascending,
 * -1 descending), or `items` itself when none is. By an app's own `sortComparator` if the column has one,
 * else by its value at `sortAndFilterByField` (or `field`: a column that sorts without a header filter): numbers, dates and booleans as numbers, text naturally
 * ("Task 2" before "Task 10") ignoring case, objects and arrays by `text` (the grid passes each row's
 * searchable text, so people sort by name). Empty values go last either way.
 */
export function sortRows<T>(
  items: T[],
  columns: ColumnDefinition<T>[],
  text: (item: T, field: string) => string,
): T[] {
  const column = columns.find(
    c => !c.hidden && c.defaultSortOrder && (c.sortComparator || c.sortAndFilterByField),
  );
  if (!column) return items;
  const direction = column.defaultSortOrder as number;
  const given = column.sortComparator;
  if (given && typeof given === 'object' && !(given instanceof KeepOrder)) {
    return [...items].sort((a, b) => direction * given.compare(a, b));
  }
  const field = typeof given === 'string' ? given : (column.sortAndFilterByField ?? column.field);
  // Each value read once, not once per comparison. Empty values stay last whatever the direction.
  const keyed = items.map(item => ({ item, key: sortKey(item, field, text) }));
  keyed.sort((a, b) => {
    if (a.key === null || b.key === null) return Number(a.key === null) - Number(b.key === null);
    return direction * compareKeys(a.key, b.key);
  });
  return keyed.map(k => k.item);
}

/** What a row sorts by: a number or a text. */
type Key = { number: number } | { text: string };

/** Numbers (and dates, booleans) as numbers, text as text, nothing as null. */
function sortKey<T>(item: T, field: string, text: (item: T, field: string) => string): Key | null {
  const value = valueAt(item, field);
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isNaN(value) ? null : { number: value };
  if (typeof value === 'boolean') return { number: value ? 1 : 0 };
  if (value instanceof Date) return { number: value.getTime() };
  if (typeof value === 'string') return { text: value };
  if (Array.isArray(value) && !value.length) return null;
  return { text: text(item, field) };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function compareKeys(a: Key, b: Key): number {
  if ('number' in a && 'number' in b) return a.number - b.number;
  return collator.compare(keyText(a), keyText(b));
}

function keyText(key: Key): string {
  return 'text' in key ? key.text : String(key.number);
}
