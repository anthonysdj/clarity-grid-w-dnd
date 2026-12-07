import { GridCellLink, GridColumn } from '../grid/data-grid.types';
import { lastKey, valueAt, valuesAt } from './paths';

/*
 * The searchable text of a row: raw values (all the way into arrays and objects), dates written several ways,
 * and what the cells show. Used by the toolbar search (<dg-search>) and by each column's header filter, so
 * both find the same things: "ana" in an author object, "jun 2026" in a timestamp.
 */

const SEPARATOR = ' \u2002 ';

/** Lower case, accents removed, spaces collapsed: "Émile  Zola" → "emile zola". */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** The day an ISO date starts with; what follows it is checked by `isIsoTime`. */
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;
/** Field names that hold dates, for numbers that could be timestamps in seconds. */
const DATE_FIELD = /(date|time|stamp|_at|At)$/;

/**
 * The value as a date, when it is one: a `Date`, an ISO string (`2026-06-03`, `2026-06-03T14:30:00Z`), a
 * timestamp in milliseconds (years 2001–2099), or in seconds when the field is named like a date.
 */
export function asDate(value: unknown, field: string): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string') return dateOfText(value);
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value >= 1e12 && value < 4.1e12) return new Date(value);
    if (DATE_FIELD.test(field) && value >= 1e9 && value < 4.1e9) return new Date(value * 1000);
  }
  return null;
}

function dateOfText(value: string): Date | null {
  const text = value.trim();
  const day = ISO_DAY.exec(text);
  if (!day) return null;
  const rest = text.slice(day[0].length);
  if (rest && !isIsoTime(rest)) return null;
  // A date alone is that day where the user is (not midnight UTC, which is the day before in the Americas).
  const date = rest ? new Date(value) : new Date(+day[1], +day[2] - 1, +day[3]);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** What may follow the day: `T14:30`, ` 14:30:05`, `T14:30:05.123`, each with or without `Z` or `+02:00`. */
function isIsoTime(text: string): boolean {
  const time = text.replace(/(?:Z|[+-]\d{2}:?\d{2})$/, '');
  return /^[T ]\d\d:\d\d(:\d\d)?$/.test(time) || /^[T ]\d\d:\d\d:\d\d\.\d+$/.test(time);
}

const dateFormats = [
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), // Jun 3, 2026
  new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), // June 3, 2026
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), // 3 Jun 2026
  new Intl.DateTimeFormat('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' }), // 6/3/2026
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }), // the user's own way
];
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/** Dates already written out, by time: many rows share dates, and Intl formatting is the slow part. */
const writtenDates = new Map<number, string[]>();
/** Past this many, start over: memory stays small however many different dates there are. */
const WRITTEN_DATES_MAX = 5000;

/** The ways a date might be written, so "jun 2026", "june 3", "2026-06" or "6/3/2026" all find it. */
function dateTexts(date: Date): string[] {
  const time = date.getTime();
  const known = writtenDates.get(time);
  if (known) return known;
  if (writtenDates.size >= WRITTEN_DATES_MAX) writtenDates.clear();
  const texts = writeDate(date);
  writtenDates.set(time, texts);
  return texts;
}

function writeDate(date: Date): string[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const texts = [iso, ...dateFormats.map(f => f.format(date))];
  if (date.getHours() || date.getMinutes()) texts.push(timeFormat.format(date));
  return texts;
}

/** Every bit of text in a value: plain values, dates in several forms, arrays and objects (a few levels). */
export function collect(value: unknown, field: string, out: string[], depth = 0): void {
  if (value === null || value === undefined || depth > 3) return;
  const date = asDate(value, field);
  if (date) {
    out.push(...dateTexts(date));
    if (typeof value !== 'string') return;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    out.push(String(value));
  } else if (Array.isArray(value)) {
    for (const entry of value) collect(entry, field, out, depth + 1);
  } else if (typeof value === 'object' && !(value instanceof Date)) {
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry !== 'function') collect(entry, key, out, depth + 1);
    }
  }
}

/** What a column shows for a row, as text: its `format`, links, `each` lines and `subtext`. */
export function shownTexts<T>(column: GridColumn<T>, item: T, value: unknown, out: string[]): void {
  // Column options are typed per field; here any field's value is passed, as ContentCell does.
  const c = column as unknown as {
    format?: (v: unknown, item: T) => string;
    link?: (v: unknown, item: T) => string | GridCellLink[] | null | undefined;
    subtext?: (v: unknown, item: T) => string | string[] | null | undefined;
    each?: (entry: unknown, item: T, index: number) => string | GridCellLink | null | undefined;
    empty?: string;
  };
  // A row with no value shows the column's `empty` text (e.g. "No status"): search finds it by that.
  const missing = value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);
  if (missing && c.empty !== undefined) {
    out.push(c.empty);
    return;
  }
  try {
    if (c.format) out.push(c.format(value, item));
    const links = c.link?.(value, item);
    if (Array.isArray(links)) for (const l of links) out.push(l.text, l.label ?? '');
    const sub = c.subtext?.(value, item);
    if (sub) out.push(...(Array.isArray(sub) ? sub : [sub]));
    if (c.each && Array.isArray(value)) {
      value.forEach((entry, i) => {
        const line = c.each!(entry, item, i);
        if (typeof line === 'string') out.push(line);
        else if (line) out.push(line.text, line.label ?? '');
      });
    }
  } catch {
    // A formatter that throws on odd data shouldn't break the search; the raw value still counts.
  }
}

/** A keyword matches a field when every word of it is in that field: "jun 2026" in "Jun 3, 2026". */
export function matchesTerm(fields: string[], words: string[]): boolean {
  return fields.some(text => words.every(word => text.includes(word)));
}

/**
 * The searchable text of one field of a row, normalized: its value (`field` can be a dotted path) and, with
 * its column, what the cell shows (`format`, links, `each` lines, `subtext`, `empty`).
 */
export function fieldText<T>(item: T, field: string, column?: GridColumn<T>): string {
  const value = valueAt(item, field);
  const out: string[] = [];
  // Named by its last key: date detection goes by the name (`dueDate`, `updatedAt`).
  collect(value, lastKey(field), out);
  if (column) shownTexts(column, item, value, out);
  return normalize(out.join(SEPARATOR));
}

/**
 * A text search over a field's text: every word must be in it ("jun 2026" finds "Jun 3, 2026"). An empty
 * search matches everything.
 */
export function textMatches(text: string, search: string): boolean {
  const words = searchWords(search);
  return !words.length || matchesTerm([text], words);
}

/** The last search split into words: a filter checks every row with the same search, so split it once. */
let lastSearch: { search: string; words: string[] } | null = null;
function searchWords(search: string): string[] {
  if (lastSearch?.search !== search) lastSearch = { search, words: normalize(search).split(' ').filter(Boolean) };
  return lastSearch.words;
}

/**
 * Each row's searchable text and values, built the first time they're asked for and kept per row object
 * (a WeakMap: rows that go away are forgotten). The grid makes a new one when the columns change or the app
 * calls `rowsChanged()`. A row replaced by a new object (`{ ...row, status }`) gets its text built again; a row
 * changed in place keeps its old text until then.
 */
export class RowTextCache<T> {
  private readonly texts = new WeakMap<object, Map<string, string>>();
  private readonly values = new WeakMap<object, Map<string, string[]>>();

  /** `fieldText` for this row and field (or column: its `format`, `each`… count), from the cache. */
  text(item: T, field: string, column?: GridColumn<T>): string {
    const key = column ? `${column.id ?? column.field}` : `.${field}`;
    return this.remember(this.texts, item, key, () => fieldText(item, field, column));
  }

  /** The row's values at `field` (a dotted path), as text: one per entry for arrays. For the filter pills. */
  valuesOf(item: T, field: string): string[] {
    return this.remember(this.values, item, field, () => valuesAt(item, field).map(String));
  }

  private remember<V>(store: WeakMap<object, Map<string, V>>, item: T, key: string, make: () => V): V {
    // Rows that aren't objects can't be keys of a WeakMap: worked out each time.
    if (item === null || typeof item !== 'object') return make();
    let byKey = store.get(item);
    if (!byKey) {
      byKey = new Map();
      store.set(item, byKey);
    }
    let value = byKey.get(key);
    if (value === undefined) {
      value = make();
      byKey.set(key, value);
    }
    return value;
  }
}
