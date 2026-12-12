import { ColumnDefinition } from '@clr/addons/datagrid';
import { DataGridStore, parseSavedState, SavedGridState } from './grid-storage';

/** What the grid keeps besides its columns: saved alongside them. */
export interface GridExtras {
  fontSize: number | null;
  extra: unknown;
  toolbar: Record<string, unknown>;
  /** Ids of the rows pinned to the top. */
  pinned: (string | number)[];
}

/**
 * One grid's saved settings: reading and writing its entry, and deciding whether there's anything to save.
 * Everything that knows the stored shape (besides the parser in grid-storage.ts) is here, so "default",
 * "changed" and "saved" mean the same thing everywhere.
 *
 * Settings are compared by meaning, not as text: key order, and empty parts left out or not, don't count.
 */
export class SavedSettings {
  /**
   * @param key The full key (prefix + `storageKey`), or nothing when the grid isn't saved.
   * @param store Where entries go: the app's store, or `localStorage`.
   * @param usable Drops what the grid doesn't use from a stored entry (a feature turned off), so it's neither
   *   restored nor counted as a change.
   */
  constructor(
    private readonly key: () => string | undefined,
    private readonly store: () => DataGridStore | null,
    private readonly usable: (state: SavedGridState) => SavedGridState = state => state,
  ) {}

  /** The saved settings, or `null` (none, unreadable, or no key). An older separate font-size entry is merged in. */
  read(): SavedGridState | null {
    const key = this.key();
    if (!key) return null;
    let state: SavedGridState | null = null;
    try {
      state = parseSavedState(JSON.parse(this.raw(key) ?? 'null'));
    } catch {
      // Unreadable: start from the defaults.
    }
    const legacyFontSize = Number(this.raw(`${key}-font-size`));
    if (legacyFontSize > 0 && state?.fontSize === undefined) {
      state = { ...(state ?? { version: 1 }), fontSize: legacyFontSize };
    }
    return state && this.usable(state);
  }

  /**
   * What saving `current` would do: write it, remove the entry (`null`: back to `defaults`), or nothing
   * (`undefined`: the same as saved, still the defaults with nothing saved, or no key).
   */
  change(current: SavedGridState, defaults: SavedGridState): SavedGridState | null | undefined {
    if (!this.key()) return undefined;
    const saved = this.read();
    if (saved ? sameSettings(current, saved) : sameSettings(current, defaults)) return undefined;
    return sameSettings(current, defaults) ? null : current;
  }

  /** Writes a change from `change()`: an entry, or `null` to remove it. Storage errors are ignored. */
  write(change: SavedGridState | null): void {
    const key = this.key();
    if (!key) return;
    try {
      const store = this.store();
      if (change === null) {
        if (this.raw(key) !== null) store?.removeItem(key);
      } else {
        store?.setItem(key, JSON.stringify(change));
      }
      // Older versions kept the font size in an entry of its own.
      if (this.raw(`${key}-font-size`) !== null) store?.removeItem(`${key}-font-size`);
    } catch {
      // Storage can be unavailable (private mode) or full; the settings just won't persist.
    }
  }

  private raw(key: string): string | null {
    try {
      return this.store()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
}

/**
 * The settings of these column definitions (the actions column left out) and extras. Widths count only where
 * they differ from `defaults` (the untouched definitions).
 */
export function settingsOf<T>(
  columns: ColumnDefinition<T>[],
  defaults: ColumnDefinition<T>[],
  extras: GridExtras,
): SavedGridState {
  const defaultWidths = new Map(defaults.map(c => [c.uid, c.width]));
  const state: SavedGridState = {
    version: 1,
    order: columns.map(c => c.uid!),
    hidden: columns.filter(c => c.hidden).map(c => c.uid!),
  };
  const widths: Record<string, string> = {};
  const filters: Record<string, unknown> = {};
  for (const column of columns) {
    const id = column.uid!;
    if (column.width && column.width !== defaultWidths.get(id)) widths[id] = column.width;
    const filter: unknown = column.defaultFilterValue;
    if (filter !== undefined && filter !== null && filter !== '') filters[id] = filter;
    const sort = column.defaultSortOrder as number | undefined;
    if (sort === 1 || sort === -1) state.sort = { column: id, order: sort };
  }
  if (Object.keys(widths).length) state.widths = widths;
  if (Object.keys(filters).length) state.filters = filters;
  if (extras.fontSize !== null) state.fontSize = extras.fontSize;
  if (extras.extra !== undefined) state.extra = extras.extra;
  if (Object.keys(extras.toolbar).length) state.toolbar = extras.toolbar;
  if (extras.pinned.length) state.pinned = extras.pinned;
  return state;
}

/** No font size, extra, toolbar picks or pins: what an untouched grid has besides its columns. */
export const NO_EXTRAS: GridExtras = { fontSize: null, extra: undefined, toolbar: {}, pinned: [] };

/**
 * Applies saved settings to fresh default definitions (changed in place) and returns them in the saved
 * order. Columns added since the order was saved go at the end; hidden state applies only to columns the user
 * has seen (in the saved order); a grid is never restored with every column hidden.
 */
export function applySettings<T>(defs: ColumnDefinition<T>[], state: SavedGridState | null): ColumnDefinition<T>[] {
  const savedOrder = state?.order ?? [];
  for (const def of defs) {
    const id = def.uid!;
    if (state?.hidden && savedOrder.includes(id) && def.hideable !== false) def.hidden = state.hidden.includes(id);
    const width = state?.widths?.[id];
    if (width) def.width = width;
    // Only where the column has a filter (and a sort) now: `filterable` / `sortable` may have been turned off since.
    const filterable = def.stringFilter || def.filter || def.sortAndFilterByField;
    if (filterable && state?.filters && id in state.filters) def.defaultFilterValue = state.filters[id];
    const sortable = def.sortComparator || def.sortAndFilterByField;
    if (sortable && state?.sort?.column === id) def.defaultSortOrder = state.sort.order;
  }
  if (defs.length && defs.every(d => d.hidden)) defs[0].hidden = false;
  const byId = new Map(defs.map(d => [d.uid!, d]));
  return [
    ...savedOrder.map(id => byId.get(id)).filter(d => d !== undefined),
    ...defs.filter(d => !savedOrder.includes(d.uid!)),
  ];
}

/** Whether two settings mean the same: key order and empty parts (`[]`, `{}`, `''`) don't count. */
export function sameSettings(a: SavedGridState, b: SavedGridState): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

/** Object keys sorted and empty parts dropped, all the way down; array order kept (column order matters). */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .map(([k, v]) => [k, canonical(v)] as const)
      .filter(([, v]) => !isEmpty(v))
      .sort(([a], [b]) => (a < b ? -1 : 1)); // keys are never equal
    return Object.fromEntries(entries);
  }
  return value;
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
}
