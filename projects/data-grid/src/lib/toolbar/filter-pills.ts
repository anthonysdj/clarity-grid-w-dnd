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
import { colorFor } from '../grid/cells';
import { DataGrid } from '../grid/data-grid';
import { ToolbarFilterRegistration } from './toolbar-filters';
import { GridPath, valuesAt } from '../shared/paths';
import { RowTextCache } from '../shared/row-text';
import { GridTagColor } from '../grid/data-grid.types';
import { DataGridToolbar } from './toolbar';

/** One pill: the value to match, and optionally its text and colour. */
export interface GridPillOption {
  value: string;
  /** Shown on the pill. Defaults to the value. */
  label?: string;
  color?: GridTagColor;
}

/** One group of pills, filtering on one field of the rows. */
export interface GridPillFilter<T = unknown> {
  /**
   * The row field to filter on, or a dotted path into nested data (`'data.task.status'`). An array field
   * matches if any of its entries is picked.
   */
  field: GridPath<T>;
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
  /**
   * What rows with no value (missing, `null`, `''`, an empty array) count as. One of the listed values merges
   * them into it (`'Not Started'`); a new one gets its own pill, listed last (`{ value: 'none', label: 'No status' }`).
   * Without it, those rows only show under "All". Set the column's `empty` too, so the cells say the same.
   */
  empty?: string | GridPillOption;
}

/** A `GridPillFilter` for any type of row: what the component takes, whatever `T` the app checks `field` with. */
export interface AnyPillFilter extends Omit<GridPillFilter, 'field'> {
  field: string;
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

/**
 * A row's values for a field, as text: one for a plain value, one per entry for an array. With no value,
 * `empty` (the group's value for those rows), if it has one.
 */
function valuesOf(cache: RowTextCache<unknown>, item: unknown, field: string, empty?: string): string[] {
  const values = cache.valuesOf(item, field);
  return values.length || empty === undefined ? values : [empty];
}

function matches(cache: RowTextCache<unknown>, item: unknown, field: string, picked: string[], empty?: string): boolean {
  return valuesOf(cache, item, field, empty).some(value => picked.includes(value));
}

/** A group's `empty` as an option, or null. */
function emptyOption(filter: AnyPillFilter): GridPillOption | null {
  if (filter.empty === undefined) return null;
  return typeof filter.empty === 'string' ? { value: filter.empty } : filter.empty;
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
            [class.dg-pill-none]="!pill.count"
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
  /** Set in ngOnInit, once the saved picks are taken: until then, don't overwrite the grid's saved ones. */
  private readonly registration = signal<ToolbarFilterRegistration | null>(null);
  private readonly destroyRef = inject(DestroyRef);

  /** One entry per group of pills (per field), shown in this order. */
  readonly filters = input<AnyPillFilter[]>([]);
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
        const empty = emptyOption(filter);
        const listed =
          filter.options &&
          new Set([...filter.options.map(o => (typeof o === 'string' ? o : o.value)), ...(empty ? [empty.value] : [])]);
        if (listed) picked = picked.filter(v => listed.has(v));
        if (filter.multiple === false) picked = picked.slice(0, 1);
        return [filter.field, picked] as const;
      }),
    );
  });

  /** Each group's value for rows with no value, by field (only groups with `empty`). */
  private readonly empties = computed(
    () =>
      new Map(
        this.filters().flatMap(filter => {
          const empty = emptyOption(filter);
          return empty ? [[filter.field, empty.value] as const] : [];
        }),
      ),
  );

  private readonly rowFilter = computed<((item: unknown) => boolean) | null>(() => {
    // Only groups shown now: a group the app took out of `filters` doesn't filter unseen (its picks are kept, for
    // when it's back).
    const fields = new Set(this.filters().map(f => f.field));
    const active = [...this.picks()].filter(([field, picked]) => picked.length && fields.has(field));
    if (!active.length) return null;
    const empties = this.empties();
    const cache = this.grid.rowText();
    return item => active.every(([field, picked]) => matches(cache, item, field, picked, empties.get(field)));
  });

  protected readonly groups = computed<GroupView[]>(() => {
    const all = this.grid.items();
    // Counted on the rows the grid's other toolbar filters (e.g. team member) let through.
    const items = this.registration()?.otherRows() ?? this.grid.items();
    const picks = this.picks();
    const empties = this.empties();
    // Each row's values come from the grid's cache: read once per row, not for every count and test.
    const cache = this.grid.rowText();
    return this.filters().map(filter => {
      const field = filter.field;
      const empty = empties.get(field);
      // This group's counts come from the rows the other groups let through, so a pill tells you what
      // you'd get by picking it. Its own picks don't change its counts.
      const others = [...picks].filter(([f, picked]) => f !== field && picked.length);
      const base = others.length
        ? items.filter(item => others.every(([f, picked]) => matches(cache, item, f, picked, empties.get(f))))
        : items;
      const counts = new Map<string, number>();
      for (const item of base) {
        for (const value of new Set(valuesOf(cache, item, field, empty))) counts.set(value, (counts.get(value) ?? 0) + 1);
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
      const registration = this.registration();
      if (!registration) return;
      const filter = this.rowFilter();
      const picks = [...this.picks()].filter(([, picked]) => picked.length);
      untracked(() => {
        registration.update(filter, Object.fromEntries(picks));
      });
    });
  }

  ngOnInit(): void {
    // Registered once the inputs (key) are set. The grid restored its saved settings first (its ngOnInit runs
    // before its content's): take the saved picks, unless the app set some itself.
    const asSelection = (saved: unknown): GridPillSelection =>
      saved && typeof saved === 'object' && !Array.isArray(saved) ? (saved as GridPillSelection) : {};
    const registration = this.grid.toolbarFilters.register(this.key(), this.destroyRef, picks =>
      this.selected.set(asSelection(picks)),
    );
    const own = Object.values(this.selected()).some(picked => picked.length);
    if (!own) this.selected.set(asSelection(registration.saved));
    this.registration.set(registration);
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
    const picks = { ...this.selected() };
    delete picks[field];
    if (picked.length) picks[field] = picked;
    this.selected.set(picks);
  }

  /** The listed options, or the values found in the rows (plus any picked one, so it can be unpicked). */
  private optionsOf(filter: AnyPillFilter, items: unknown[], picked: string[]): GridPillOption[] {
    const empty = emptyOption(filter);
    let options: GridPillOption[];
    if (filter.options) {
      options = filter.options.map(o => (typeof o === 'string' ? { value: o } : o));
    } else {
      // Picked values too (so they can be unpicked), except the empty one: it's added last, below.
      const values = new Set<string>(picked.filter(v => v !== empty?.value));
      for (const item of items) for (const value of valuesAt(item, filter.field)) values.add(String(value));
      options = [...values]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
        .map(value => ({ value }));
    }
    // A value of its own for rows with none: its pill goes last. (One of the values: those rows join it.)
    if (empty) {
      const existing = options.findIndex(o => o.value === empty.value);
      if (existing === -1) options.push(empty);
      // Found in the rows (so a bare value): take the empty option's label and colour, if it has them.
      else if (!filter.options) options[existing] = empty;
    }
    return options;
  }

  private colorOf(filter: AnyPillFilter, value: string): GridTagColor | null {
    if (filter.colors === true) return colorFor(value);
    return filter.colors?.[value] ?? null;
  }
}
