import { computed, DestroyRef, isDevMode, Signal, signal } from '@angular/core';

/** What a toolbar filter gets when it registers with the grid (see `ToolbarFilters.register`). */
export interface ToolbarFilterRegistration<T = unknown> {
  /** This filter's picks from the saved settings, as it last reported them; `undefined` when none. */
  readonly saved: unknown;
  /** The rows every other toolbar filter lets through: count your options on these, so counts follow them. */
  readonly otherRows: Signal<T[]>;
  /**
   * Reports this filter's row test (`null`: lets every row through) and its picks, which are saved with the
   * grid's settings. Picks with nothing in them (`undefined`, `''`, empty arrays and objects) count as none.
   */
  update(test: ((item: T) => boolean) | null, picks: unknown): void;
}

/**
 * The grid's toolbar filters (`<dg-search>`, `<dg-filter-pills>`, `<dg-member-filter>`, or your own): which
 * rows they let through, and what they picked, for saving. A filter registers once its inputs are set
 * (`ngOnInit`) and is unregistered when it's destroyed. Reset all and Clear filters clear every filter; Undo
 * and Discard put picks back (`apply`).
 */
export class ToolbarFilters<T> {
  private readonly tests = signal<Record<string, (item: T) => boolean>>({});
  private readonly resets = new Map<string, (picks: unknown) => void>();
  private readonly registered = signal<readonly string[]>([]);
  /** Each filter's picks, by key: restored from the saved settings, then kept up to date. Never empty picks. */
  readonly picks = signal<Record<string, unknown>>({});
  /** Whether any toolbar filter is registered (the toolbar then keeps room for "Showing X of Y"). */
  readonly any = computed(() => this.registered().length > 0);
  /** The rows the grid renders: what every toolbar filter lets through. */
  readonly shown = computed(() => this.rowsWithout(undefined));

  constructor(private readonly items: () => T[]) {}

  /** The picks from the saved settings, before any filter registers. */
  restore(saved: Record<string, unknown> | undefined): void {
    const kept = Object.entries(saved ?? {}).filter(([, picks]) => !isEmptyPick(picks));
    this.picks.set(Object.fromEntries(kept));
  }

  /**
   * Registers a toolbar filter under `key` for as long as `destroyRef` lives. `onReset(picks)` sets this filter's
   * picks from outside: `undefined` (Reset all, Clear filters) clears them; otherwise they're picks it reported
   * before (Undo after Reset all, Discard unsaved changes). Report the result with `update`, as for any change.
   */
  register(key: string, destroyRef: DestroyRef, onReset: (picks: unknown) => void): ToolbarFilterRegistration<T> {
    if (this.registered().includes(key) && isDevMode()) {
      console.error(`dg-data-grid: two toolbar filters use the key "${key}"; give one of them another [key].`);
    }
    this.registered.update(keys => [...keys, key]);
    this.resets.set(key, onReset);
    destroyRef.onDestroy(() => {
      this.resets.delete(key);
      this.registered.update(keys => keys.filter(k => k !== key));
      this.setTest(key, null);
      this.setPicks(key, undefined);
    });
    return {
      saved: this.picks()[key],
      otherRows: computed(() => this.rowsWithout(key)),
      update: (test, picks) => {
        this.setTest(key, test);
        this.setPicks(key, picks);
      },
    };
  }

  /** No picks anywhere (Reset all, Clear filters). Each filter clears itself. */
  reset(): void {
    this.apply(undefined);
  }

  /** Every filter takes its picks from `saved` (as `picks` held them), or clears them if it has none there. */
  apply(saved: Record<string, unknown> | undefined): void {
    this.restore(saved);
    const picks = this.picks();
    for (const [key, onReset] of this.resets) onReset(picks[key]);
  }

  private setTest(key: string, test: ((item: T) => boolean) | null): void {
    this.tests.update(({ [key]: _old, ...rest }) => (test ? { ...rest, [key]: test } : rest));
  }

  private setPicks(key: string, picks: unknown): void {
    if (isEmptyPick(picks)) {
      if (key in this.picks()) this.picks.update(({ [key]: _old, ...rest }) => rest);
    } else {
      // Spread keeps an existing key where it was, so the saved order doesn't change with every pick.
      this.picks.update(current => ({ ...current, [key]: picks }));
    }
  }

  private rowsWithout(key: string | undefined): T[] {
    const tests = Object.entries(this.tests())
      .filter(([k]) => k !== key)
      .map(([, test]) => test);
    const items = this.items();
    return tests.length ? items.filter(item => tests.every(test => test(item))) : items;
  }
}

/** Picks with nothing in them: `undefined`, `null`, `''`, and arrays and objects of those, all the way down. */
export function isEmptyPick(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return value.every(isEmptyPick);
  if (typeof value === 'object') return Object.values(value).every(isEmptyPick);
  return false;
}
