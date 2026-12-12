import { InjectionToken, Provider } from '@angular/core';

/**
 * Where grids save their settings, for the whole app. Each grid saves under its own `storageKey`; these
 * options apply to all of them.
 */
export interface DataGridStorageOptions {
  /**
   * Put in front of every grid's `storageKey`, so apps (or users) sharing a browser don't share settings,
   * e.g. `'my-app:'`, or a function for a value that changes: `() => \`my-app:${auth.userId()}:\``.
   */
  prefix?: string | (() => string);
  /**
   * Where to save. Defaults to `localStorage`; `sessionStorage` or your own store also work, such as one
   * that keeps the settings in memory and saves them to your server. Called synchronously: each value is
   * a grid's `SavedGridState` as JSON, under its key; give back exactly what was set.
   */
  storage?: DataGridStore;
}

/** What a grid storage needs: the three `Storage` methods (`localStorage` fits). */
export type DataGridStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const DATA_GRID_STORAGE = new InjectionToken<DataGridStorageOptions>('DATA_GRID_STORAGE');

/**
 * App-wide storage options for every `<dg-data-grid>`, e.g. in `bootstrapApplication`'s providers.
 * Pass the options, or a function returning them, which can `inject()` services: e.g. a storage that
 * saves to your server (see the README, "Saving to a server").
 *
 * ```ts
 * provideDataGridStorage({ prefix: 'my-app:' })
 * provideDataGridStorage(() => ({ storage: inject(ServerGridStorage) }))
 * ```
 */
export function provideDataGridStorage(options: DataGridStorageOptions | (() => DataGridStorageOptions)): Provider {
  return typeof options === 'function'
    ? { provide: DATA_GRID_STORAGE, useFactory: options }
    : { provide: DATA_GRID_STORAGE, useValue: options };
}

/** Everything one grid remembers, saved as one JSON entry under its key. Ids are column ids. */
export interface SavedGridState {
  version: 1;
  /** Column ids in the user's order (the actions column left out). */
  order?: string[];
  /** Ids of the columns that are hidden. Only applied to columns listed in `order`. */
  hidden?: string[];
  /** Widths the user dragged columns to, e.g. `{ email: '240px' }`. */
  widths?: Record<string, string>;
  /** The sorted column: 1 ascending, -1 descending. */
  sort?: { column: string; order: 1 | -1 };
  /** Each column's filter value (the text typed into its filter). */
  filters?: Record<string, unknown>;
  /** Cell text size in px, from the cog menu's slider. */
  fontSize?: number;
  /** The app's own value saved with the grid (`[(extraState)]`). */
  extra?: unknown;
  /** Ids (`trackBy`) of the rows the user pinned to the top (`pinnable`), in the order they were pinned. */
  pinned?: (string | number)[];
  /**
   * What the toolbar filters picked, by filter: `<dg-filter-pills>` under `pills` (values by field),
   * `<dg-member-filter>` under `members` (member ids), `<dg-search>` under `search` (`{ keywords, text }`).
   */
  toolbar?: Record<string, unknown>;
}

const isString = (value: unknown): value is string => typeof value === 'string';
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** `120px` or `120.5px`. */
function isPixels(width: string): boolean {
  return /^\d+px$/.test(width) || /^\d+\.\d+px$/.test(width);
}

/**
 * Reads a saved entry, keeping only well-formed parts (it can be old, or edited by hand). A plain array
 * is the older format, which held just the column order.
 */
export function parseSavedState(raw: unknown): SavedGridState | null {
  if (Array.isArray(raw)) return { version: 1, order: raw.filter(isString) };
  if (!isRecord(raw)) return null;
  const state: SavedGridState = { version: 1 };
  const { order, hidden, widths, sort, filters, fontSize } = raw;
  if (Array.isArray(order)) state.order = order.filter(isString);
  if (Array.isArray(hidden)) state.hidden = hidden.filter(isString);
  if (isRecord(widths)) {
    state.widths = Object.fromEntries(
      Object.entries(widths).filter((entry): entry is [string, string] => isString(entry[1]) && isPixels(entry[1])),
    );
  }
  if (isRecord(sort)) {
    const column = sort['column'];
    const direction = sort['order'];
    if (isString(column) && (direction === 1 || direction === -1)) state.sort = { column, order: direction };
  }
  if (isRecord(filters)) state.filters = filters;
  if (typeof fontSize === 'number' && Number.isFinite(fontSize)) state.fontSize = fontSize;
  if (raw['extra'] !== undefined) state.extra = raw['extra'];
  if (Array.isArray(raw['pinned'])) {
    state.pinned = (raw['pinned'] as unknown[]).filter(id => isString(id) || typeof id === 'number');
  }
  // Each filter checks its own part when it reads it.
  if (isRecord(raw['toolbar'])) state.toolbar = raw['toolbar'];
  return state;
}
