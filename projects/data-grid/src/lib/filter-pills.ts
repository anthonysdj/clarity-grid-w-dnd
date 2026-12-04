import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { colorFor } from './cells';
import { DataGrid } from './data-grid';
import { GridTagColor } from './data-grid.types';
import { DataGridToolbar } from './toolbar';

/** One pill: the value to match, and optionally its text and colour. */
export interface GridPillOption {
  value: string;
  /** Shown on the pill. Defaults to the value. */
  label?: string;
  color?: GridTagColor;
}

/** One group of pills, filtering on one field of the rows. */
export interface GridPillFilter<T = any> {
  /** The row field to filter on. An array field matches if any of its entries is picked. */
  field: keyof T & string;
  /** Shown before the group, e.g. "Status". */
  label?: string;
  /**
   * The pills, in this order. Without it, one pill per value found in the rows, sorted. Values in the
   * rows that aren't listed get no pill.
   */
  options?: (string | GridPillOption)[];
  /** Pill colours by value, or `true` for an automatic colour per value. Default: grey. */
  colors?: Partial<Record<string, GridTagColor>> | true;
  /** Several values can be picked at once (any of them matches). Default `true`. */
  multiple?: boolean;
  /** The text of the pill that clears this group, or `false` for none. Default "All". */
  allLabel?: string | false;
}

/** The picked values, by field: `{ type: ['test-element'], status: ['complete', 'in-progress'] }`. */
export type GridPillSelection = Record<string, string[]>;

interface PillView {
  value: string;
  label: string;
  color: GridTagColor | null;
  count: number;
  pressed: boolean;
}

interface GroupView {
  field: string;
  label?: string;
  allLabel: string | false;
  /** Rows that pass the other groups' picks: what "All" shows here. */
  all: number;
  picked: string[];
  pills: PillView[];
}

/** A row's values for a field, as text: one for a plain value, one per entry for an array. */
function valuesOf(item: unknown, field: string): string[] {
  const value = (item as Record<string, unknown>)[field];
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value.filter(v => v !== null && v !== undefined).map(String) : [String(value)];
}

function matches(item: unknown, field: string, picked: string[]): boolean {
  return valuesOf(item, field).some(value => picked.includes(value));
}

/**
 * Filter pills for the grid's toolbar: one labelled group per field, each pill with its count. Picks in a
 * group match any of them; groups combine (type AND status), and with the grid's other toolbar filters.
 * Counts follow the other picks, and the grid shows only the matching rows ("Showing X of Y"). The picks are saved with the grid's settings (`storageKey`).
 *
 * Put it inside the grid; it finds the grid itself and goes in its toolbar:
 *
 * ```html
 * <dg-data-grid [items]="tests()" [columns]="columns" storageKey="tests-grid">
 *   <dg-filter-pills [filters]="[
 *     { field: 'type', label: 'Type' },
 *     { field: 'status', label: 'Status', options: ['complete', 'in-progress', 'not started'],
 *       colors: { complete: 'green', 'in-progress': 'blue' } },
 *   ]" />
 * </dg-data-grid>
 * ```
 */
@Component({
  selector: 'dg-filter-pills',
  hostDirectives: [DataGridToolbar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (group of groups(); track group.field) {
      <div class="dg-filter-group" role="group" [attr.aria-label]="group.label ?? group.field">
        @if (group.label) {
          <span class="dg-filter-label" aria-hidden="true">{{ group.label }}</span>
        }
        @if (group.allLabel !== false) {
          <button
            type="button"
            class="dg-pill"
            [attr.aria-pressed]="!group.picked.length"
            (click)="clear(group.field)"
          >
            {{ group.allLabel }} <span class="dg-pill-count">{{ group.all }}</span>
          </button>
        }
        @for (pill of group.pills; track pill.value) {
          <button
            type="button"
            class="dg-pill"
            [attr.data-color]="pill.color"
            [attr.aria-pressed]="pill.pressed"
            (click)="toggle(group.field, pill.value)"
          >
            {{ pill.label }} <span class="dg-pill-count">{{ pill.count }}</span>
          </button>
        }
      </div>
    }
  `,
})
export class FilterPills implements OnInit {
  // Not generic: Angular would infer the row type from `field`, which fails. Rows are read by field name.
  private readonly grid = inject(DataGrid) as DataGrid<unknown>;
  /** Set once the saved picks are taken (ngOnInit): until then, don't overwrite the grid's saved ones. */
  private readonly ready = signal(false);

  /** One entry per group of pills (per field), shown in this order. */
  readonly filters = input<GridPillFilter[]>([]);
  /** The picked values by field. Saved with the grid's settings; bind it to read or set the picks. */
  readonly selected = model<GridPillSelection>({});
  /** Where the picks are saved in the grid's settings. Only needs changing for two of these on one grid. */
  readonly key = input('pills');

  /** Each group's picks, cleaned: listed options only (when given), one value for single choice. */
  private readonly picks = computed(() => {
    const selected = this.selected();
    return new Map(
      this.filters().map(filter => {
        // Saved picks may be old or edited by hand: strings only.
        const raw: unknown = selected[filter.field];
        let picked = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
        const listed = filter.options && new Set(filter.options.map(o => (typeof o === 'string' ? o : o.value)));
        if (listed) picked = picked.filter(v => listed.has(v));
        if (filter.multiple === false) picked = picked.slice(0, 1);
        return [filter.field as string, picked] as const;
      }),
    );
  });

  private readonly rowFilter = computed<((item: unknown) => boolean) | null>(() => {
    const active = [...this.picks()].filter(([, picked]) => picked.length);
    if (!active.length) return null;
    return item => active.every(([field, picked]) => matches(item, field, picked));
  });

  protected readonly groups = computed<GroupView[]>(() => {
    const all = this.grid.items();
    // Counted on the rows the grid's other toolbar filters (e.g. team member) let through.
    const items = this.grid.rowsWithout(this.key());
    const picks = this.picks();
    return this.filters().map(filter => {
      const field = filter.field as string;
      // This group's counts come from the rows the other groups let through, so a pill tells you what
      // you'd get by picking it. Its own picks don't change its counts.
      const others = [...picks].filter(([f, picked]) => f !== field && picked.length);
      const base = others.length ? items.filter(item => others.every(([f, picked]) => matches(item, f, picked))) : items;
      const counts = new Map<string, number>();
      for (const item of base) {
        for (const value of new Set(valuesOf(item, field))) counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      const picked = picks.get(field) ?? [];
      return {
        field,
        label: filter.label,
        allLabel: filter.allLabel ?? 'All',
        all: base.length,
        picked,
        pills: this.optionsOf(filter, all, picked).map(option => ({
          value: option.value,
          label: option.label ?? option.value,
          color: option.color ?? this.colorOf(filter, option.value),
          count: counts.get(option.value) ?? 0,
          pressed: picked.includes(option.value),
        })),
      };
    });
  });

  constructor() {
    // Tell the grid which rows to show and what to save.
    effect(() => {
      if (!this.ready()) return;
      const filter = this.rowFilter();
      const picks = [...this.picks()].filter(([, picked]) => picked.length);
      untracked(() => {
        this.grid.setToolbarFilter(this.key(), filter);
        this.grid.setToolbarState(this.key(), picks.length ? Object.fromEntries(picks) : undefined);
      });
    });
    // The grid's "Reset all": nothing picked. (Only resets after this filter was created.)
    let resets = this.grid.toolbarResets();
    effect(() => {
      const count = this.grid.toolbarResets();
      if (count === resets) return;
      resets = count;
      untracked(() => {
        this.selected.set({});
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.grid.setToolbarFilter(this.key(), null);
      this.grid.setToolbarState(this.key(), undefined);
      this.grid.toolbarFilterCount.update(n => n - 1);
    });
  }

  ngOnInit(): void {
    // The grid keeps room for its "Showing X of Y" while there are toolbar filters.
    this.grid.toolbarFilterCount.update(n => n + 1);
    // The grid restored its saved settings first (it comes before this in the template): take the saved
    // picks, unless the app set some itself.
    const saved = this.grid.toolbarState()[this.key()];
    const own = Object.values(this.selected()).some(picked => picked.length);
    if (saved && typeof saved === 'object' && !Array.isArray(saved) && !own) {
      this.selected.set(saved as GridPillSelection);
    }
    this.ready.set(true);
  }

  protected toggle(field: string, value: string): void {
    const filter = this.filters().find(f => f.field === field);
    const picked = this.picks().get(field) ?? [];
    let next: string[];
    if (picked.includes(value)) next = picked.filter(v => v !== value);
    else if (filter?.multiple === false) next = [value];
    else next = [...picked, value];
    // In pill order, so the saved value doesn't depend on the click order.
    const order = this.groups().find(g => g.field === field)?.pills.map(p => p.value) ?? [];
    next.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    this.setPicks(field, next);
  }

  protected clear(field: string): void {
    this.setPicks(field, []);
  }

  private setPicks(field: string, picked: string[]): void {
    const { [field]: _old, ...rest } = this.selected();
    this.selected.set(picked.length ? { ...rest, [field]: picked } : rest);
  }

  /** The listed options, or the values found in the rows (plus any picked one, so it can be unpicked). */
  private optionsOf(filter: GridPillFilter, items: unknown[], picked: string[]): GridPillOption[] {
    if (filter.options) return filter.options.map(o => (typeof o === 'string' ? { value: o } : o));
    const values = new Set<string>(picked);
    for (const item of items) for (const value of valuesOf(item, filter.field)) values.add(value);
    return [...values]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
      .map(value => ({ value }));
  }

  private colorOf(filter: GridPillFilter, value: string): GridTagColor | null {
    if (filter.colors === true) return colorFor(value);
    return filter.colors?.[value] ?? null;
  }
}
