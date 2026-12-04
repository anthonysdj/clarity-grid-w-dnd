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
import { ClarityIcons, ClrIcon, searchIcon, windowCloseIcon } from '@clr/angular/icon';
import { DataGrid } from './data-grid';
import { GridCellLink, GridColumn } from './data-grid.types';
import { DataGridToolbar } from './toolbar';

ClarityIcons.addIcons(searchIcon, windowCloseIcon);

/** Lower case, accents removed, spaces collapsed: "Émile  Zola" → "emile zola". */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
/** Field names that hold dates, for numbers that could be timestamps in seconds. */
const DATE_FIELD = /(date|time|stamp|_at|At)$/;

/**
 * The value as a date, when it is one: a `Date`, an ISO string (`2026-06-03`, `2026-06-03T14:30:00Z`), a
 * timestamp in milliseconds (years 2001–2099), or in seconds when the field is named like a date.
 */
function asDate(value: unknown, field: string): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string') {
    const m = ISO_DATE.exec(value.trim());
    if (!m) return null;
    // A date alone is that day where the user is (not midnight UTC, which is the day before in the Americas).
    const date = m[4] === undefined ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value >= 1e12 && value < 4.1e12) return new Date(value);
    if (DATE_FIELD.test(field) && value >= 1e9 && value < 4.1e9) return new Date(value * 1000);
  }
  return null;
}

const dateFormats = [
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), // Jun 3, 2026
  new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), // June 3, 2026
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), // 3 Jun 2026
  new Intl.DateTimeFormat('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' }), // 6/3/2026
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }), // the user's own way
];
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/** The ways a date might be written, so "jun 2026", "june 3", "2026-06" or "6/3/2026" all find it. */
function dateTexts(date: Date): string[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const texts = [iso, ...dateFormats.map(f => f.format(date))];
  if (date.getHours() || date.getMinutes()) texts.push(timeFormat.format(date));
  return texts;
}

/** Every bit of text in a value: plain values, dates in several forms, arrays and objects (a few levels). */
function collect(value: unknown, field: string, out: string[], depth = 0): void {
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
function shownTexts<T>(column: GridColumn<T>, item: T, value: unknown, out: string[]): void {
  // Column options are typed per field; here any field's value is passed, as ContentCell does.
  const c = column as unknown as {
    format?: (v: unknown, item: T) => string;
    link?: (v: unknown, item: T) => string | GridCellLink[] | null | undefined;
    subtext?: (v: unknown, item: T) => string | string[] | null | undefined;
    each?: (entry: unknown, item: T, index: number) => string | GridCellLink | null | undefined;
  };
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
function matchesTerm(fields: string[], words: string[]): boolean {
  return fields.some(text => words.every(word => text.includes(word)));
}

let nextId = 0;

/**
 * A search box for the grid's toolbar. Typing filters the rows as you go; **Enter** keeps what you typed
 * as a keyword, so you can type another: every keyword must match (each narrows the rows). It searches
 * what the cells show (formatted text, links, extra lines), the raw values (arrays and objects included)
 * and dates written several ways, so "jun 2026" finds a timestamp the grid shows as a date. The keywords
 * are saved with the grid's settings (`storageKey`); it combines with the other toolbar filters.
 *
 * ```html
 * <dg-data-grid [items]="rows()" [columns]="columns" storageKey="tests-grid">
 *   <dg-search />
 *   <dg-filter-pills [filters]="pillFilters" />
 * </dg-data-grid>
 * ```
 */
@Component({
  selector: 'dg-search',
  hostDirectives: [DataGridToolbar],
  imports: [ClrIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dg-search" [title]="hint()" (click)="field.focus()">
      <cds-icon class="dg-search-icon" shape="search" size="14" aria-hidden="true"></cds-icon>
      @if (keywords().length) {
        <ul class="dg-search-keywords" [attr.aria-label]="'Keywords'">
          @for (keyword of keywords(); track $index) {
            <li class="dg-search-keyword">
              <span>{{ keyword }}</span>
              <button
                type="button"
                [attr.aria-label]="'Remove keyword ' + keyword"
                (click)="removeKeyword($index); field.focus(); $event.stopPropagation()"
              >
                <cds-icon shape="window-close" size="10" aria-hidden="true"></cds-icon>
              </button>
            </li>
          }
        </ul>
      }
      <input
        #field
        type="search"
        class="dg-search-input"
        enterkeyhint="enter"
        autocomplete="off"
        [placeholder]="keywords().length ? morePlaceholder() : placeholder()"
        [attr.aria-label]="label()"
        [attr.aria-describedby]="hintId"
        [value]="text()"
        (input)="onInput(field.value)"
        (keydown)="onKeydown($event)"
      />
      @if (keywords().length || text()) {
        <button
          type="button"
          class="dg-search-clear"
          aria-label="Clear search"
          title="Clear search"
          (click)="clearAll(); field.focus(); $event.stopPropagation()"
        >
          <cds-icon shape="window-close" size="12" aria-hidden="true"></cds-icon>
        </button>
      }
    </div>
    <span class="dg-visually-hidden" [id]="hintId">{{ hint() }}</span>
  `,
})
export class GridSearch implements OnInit {
  // `any`: GridColumn<unknown> maps over no keys (never); rows are read by field name anyway.
  private readonly grid = inject(DataGrid) as DataGrid<any>;
  /** Set once the saved keywords are taken (ngOnInit): until then, don't overwrite the grid's saved ones. */
  private readonly ready = signal(false);
  protected readonly hintId = `dg-search-hint-${nextId++}`;

  /** The fields to search. Default: every column of the grid, shown or hidden. */
  readonly fields = input<string[]>();
  /** The search box's name for screen readers. */
  readonly label = input('Search rows');
  readonly placeholder = input('Search');
  /** Once there are keywords. */
  readonly morePlaceholder = input('Add keyword');
  readonly hint = input('Type to search. Press Enter to keep it as a keyword and add another.');
  /** How long typing waits before searching, in ms. */
  readonly debounce = input(150);
  /** The kept keywords. Saved with the grid's settings; bind it to read or set them. */
  readonly keywords = model<string[]>([]);
  /** Where the keywords are saved in the grid's settings. */
  readonly key = input('search');

  /** What's typed (not yet a keyword), and the same once typing pauses: that one filters. */
  protected readonly text = signal('');
  private readonly typed = signal('');
  private timer?: ReturnType<typeof setTimeout>;

  /** Each row's searchable text, one entry per field, built once per list of rows and columns. */
  private readonly index = computed(() => {
    const columns = this.grid.columns();
    const only = this.fields();
    const searched: { field: string; column?: GridColumn<any> }[] = only
      ? only.map(field => ({ field, column: columns.find(c => c.field === field) }))
      : columns.map(column => ({ field: column.field as string, column }));
    const index = new Map<unknown, string[]>();
    for (const item of this.grid.items()) {
      index.set(
        item,
        searched.map(({ field, column }) => {
          const value = (item as Record<string, unknown>)?.[field];
          const out: string[] = [];
          collect(value, field, out);
          if (column) shownTexts(column, item, value, out);
          return normalize(out.join('   '));
        }),
      );
    }
    return index;
  });

  /** The keywords and the typed text, each split into words. */
  private readonly terms = computed(() =>
    [...this.keywords(), this.typed()]
      .map(term => normalize(term))
      .filter(Boolean)
      .map(term => term.split(' ')),
  );

  private readonly rowFilter = computed<((item: unknown) => boolean) | null>(() => {
    const terms = this.terms();
    if (!terms.length) return null;
    const index = this.index();
    return item => {
      const fields = index.get(item) ?? [];
      return terms.every(words => matchesTerm(fields, words));
    };
  });

  constructor() {
    effect(() => {
      if (!this.ready()) return;
      const filter = this.rowFilter();
      const keywords = this.keywords();
      untracked(() => {
        this.grid.setToolbarFilter(this.key(), filter);
        // Only the kept keywords are saved, not half-typed text.
        this.grid.setToolbarState(this.key(), keywords.length ? keywords : undefined);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.grid.setToolbarFilter(this.key(), null);
      this.grid.setToolbarState(this.key(), undefined);
    });
  }

  ngOnInit(): void {
    const saved = this.grid.toolbarState()[this.key()];
    if (Array.isArray(saved) && !this.keywords().length) {
      this.keywords.set(saved.filter((k): k is string => typeof k === 'string' && !!k.trim()));
    }
    this.ready.set(true);
  }

  protected onInput(value: string): void {
    this.text.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.typed.set(value), this.debounce());
  }

  protected onKeydown(event: KeyboardEvent): void {
    const value = this.text().trim();
    if (event.key === 'Enter') {
      event.preventDefault();
      if (value && !this.keywords().some(k => normalize(k) === normalize(value))) {
        this.keywords.set([...this.keywords(), value]);
      }
      this.setText('');
    } else if (event.key === 'Backspace' && !this.text() && this.keywords().length) {
      // Backspace in an empty box takes back the last keyword, into the box for editing.
      const keywords = this.keywords();
      this.keywords.set(keywords.slice(0, -1));
      this.setText(keywords[keywords.length - 1]);
      event.preventDefault();
    } else if (event.key === 'Escape' && this.text()) {
      this.setText('');
      event.stopPropagation();
    }
  }

  protected removeKeyword(index: number): void {
    this.keywords.set(this.keywords().filter((_, i) => i !== index));
  }

  protected clearAll(): void {
    this.keywords.set([]);
    this.setText('');
  }

  /** Sets the box's text and searches it right away (no typing delay). */
  private setText(value: string): void {
    clearTimeout(this.timer);
    this.text.set(value);
    this.typed.set(value);
  }
}
