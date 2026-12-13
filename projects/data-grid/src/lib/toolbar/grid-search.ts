import { A11yModule } from '@angular/cdk/a11y';
import { ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { calendarIcon, ClarityIcons, ClrIcon, searchIcon, windowCloseIcon } from '@clr/angular/icon';
import { DataGrid } from '../grid/data-grid';
import { ToolbarFilterRegistration } from './toolbar-filters';
import { matchesTerm, normalize } from '../shared/row-text';
import { DatePicker } from './date-picker';
import { GridColumn } from '../grid/data-grid.types';
import { DataGridToolbar } from './toolbar';

ClarityIcons.addIcons(calendarIcon, searchIcon, windowCloseIcon);

const ISO_DAY_KEYWORD = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH_KEYWORD = /^(\d{4})-(\d{2})$/;
const chipDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const chipMonth = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });

let nextId = 0;

/** Rows are read by field name. Not `unknown`: GridColumn<unknown> has no fields. */
type AnyRow = Record<string, unknown>;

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
  imports: [A11yModule, ClrIcon, DatePicker, OverlayModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label #box class="dg-search" [for]="fieldId" [title]="hintText()">
      <cds-icon class="dg-search-icon" shape="search" size="14" aria-hidden="true"></cds-icon>
      @if (keywords().length) {
        <span class="dg-search-keywords" role="list" [attr.aria-label]="'Keywords'">
          @for (keyword of keywords(); track $index) {
            <span class="dg-search-keyword" role="listitem" [title]="keyword">
              <span>{{ keywordLabel(keyword) }}</span>
              <button
                type="button"
                [attr.aria-label]="'Remove keyword ' + keywordLabel(keyword)"
                (click)="removeKeyword($index); field.focus(); $event.stopPropagation()"
              >
                <cds-icon shape="window-close" size="10" aria-hidden="true"></cds-icon>
              </button>
            </span>
          }
        </span>
      }
      <input
        #field
        type="search"
        [id]="fieldId"
        class="dg-search-input"
        enterkeyhint="enter"
        autocomplete="off"
        [placeholder]="keywords().length ? morePlaceholder() : placeholder()"
        [attr.aria-label]="label()"
        [attr.aria-describedby]="hintId"
        [attr.aria-keyshortcuts]="datePicker() ? 'Alt+ArrowDown' : null"
        [value]="text()"
        (input)="onInput(field.value)"
        (keydown)="onKeydown($event)"
        (click)="openUnderBox($event, box, field)"
      />
      @if (datePicker()) {
        <!--
          A click in the box floats a calendar button just under it, near the pointer; that button opens the
          calendar in its place. Picking a day or a month adds it as a keyword (2026-06-03, 2026-06).
          From the keyboard: Alt+Down in the box opens the calendar.
        -->
        <ng-template
          cdkConnectedOverlay
          [cdkConnectedOverlayOrigin]="box"
          [cdkConnectedOverlayOpen]="iconOpen()"
          [cdkConnectedOverlayPositions]="pickerPositions()"
          (overlayOutsideClick)="onOutsideClick($event, box)"
          (detach)="iconOpen.set(false)"
        >
          <button
            type="button"
            class="dg-date-fab"
            [attr.cds-theme]="pickerTheme()"
            aria-haspopup="dialog"
            aria-label="Search by date"
            title="Search by date"
            (click)="openCalendar()"
          >
            <cds-icon shape="calendar" size="16" aria-hidden="true"></cds-icon>
          </button>
        </ng-template>
        <ng-template
          cdkConnectedOverlay
          [cdkConnectedOverlayOrigin]="box"
          [cdkConnectedOverlayOpen]="pickerOpen()"
          [cdkConnectedOverlayPositions]="pickerPositions()"
          [cdkConnectedOverlayPush]="true"
          [cdkConnectedOverlayViewportMargin]="8"
          [cdkConnectedOverlayHasBackdrop]="true"
          cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
          (backdropClick)="pickerOpen.set(false)"
          (overlayKeydown)="$event.key === 'Escape' && closePicker(field)"
          (detach)="pickerOpen.set(false)"
        >
          <div
            class="dg-column-menu dg-date-menu"
            [attr.cds-theme]="pickerTheme()"
            role="dialog"
            aria-label="Search by date"
            cdkTrapFocus
            [cdkTrapFocusAutoCapture]="true"
          >
            <dg-date-picker (picked)="addKeyword($event); closePicker(field)" />
          </div>
        </ng-template>
      }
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
    </label>
    <span class="dg-visually-hidden" [id]="hintId">{{ hintText() }}</span>
  `,
})
export class GridSearch implements OnInit {
  private readonly grid = inject(DataGrid) as DataGrid<AnyRow>;
  /** Set in ngOnInit, once the saved picks are taken: until then, don't overwrite the grid's saved ones. */
  private readonly registration = signal<ToolbarFilterRegistration<AnyRow> | null>(null);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly fieldId = `dg-search-${nextId++}`;
  protected readonly hintId = `${this.fieldId}-hint`;

  /**
   * The fields to search, each a row property or a dotted path into nested data (`'data.task.title'`).
   * Default: every column of the grid, shown or hidden.
   */
  readonly fields = input<string[]>();
  /** The search box's name for screen readers. */
  readonly label = input('Search rows');
  readonly placeholder = input('Search');
  /** Once there are keywords. */
  readonly morePlaceholder = input('Add keyword');
  /**
   * Read by screen readers after the box's name. By default it explains keywords, and Alt+Down while the
   * calendar is on (`datePicker`).
   */
  readonly hint = input<string>();
  protected readonly hintText = computed(
    () =>
      this.hint() ??
      'Type to search. Press Enter to keep it as a keyword and add another.' +
        (this.datePicker() ? ' Alt+Down opens a calendar to add a date or a month.' : ''),
  );
  /** How long typing waits before searching, in ms. */
  readonly debounce = input(150);
  /** The kept keywords. Saved with the grid's settings; bind it to read or set them. */
  readonly keywords = model<string[]>([]);
  /** Where the keywords are saved in the grid's settings. */
  readonly key = input('search');
  /** Offer the calendar (a floating button after a click in the box, or Alt+Down), to search for a date or month. */
  readonly datePicker = input(true, { transform: booleanAttribute });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly pickerOpen = signal(false);
  /** The theme in effect at the grid: the calendar renders in the overlay, outside it. */
  protected readonly pickerTheme = signal<string | null>(null);
  /** The floating calendar button, shown under the box after a click in it. */
  protected readonly iconOpen = signal(false);
  /** How far from the box's left edge it opens: where the pointer was. */
  private readonly pickerOffset = signal(0);
  /** Below the box at that point (button, then calendar); above it near the window's bottom; right-aligned near its right edge. */
  protected readonly pickerPositions = computed<ConnectedPosition[]>(() => {
    const offsetX = this.pickerOffset();
    return [
      { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetX, offsetY: 4 },
      { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetX, offsetY: -4 },
      { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
      { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
    ];
  });

  /** What's typed (not yet a keyword), and the same once typing pauses: that one filters. */
  protected readonly text = signal('');
  private readonly typed = signal('');
  private timer?: ReturnType<typeof setTimeout>;

  /** Each row's searchable text, one entry per field, built once per list of rows and columns. */
  private readonly index = computed(() => {
    const columns = this.grid.columns();
    const only = this.fields();
    const searched: { field: string; column?: GridColumn<AnyRow> }[] = only
      ? only.map(field => ({ field, column: columns.find(c => c.field === field) }))
      : columns.map(column => ({ field: column.field, column }));
    // From the grid's cache: after a change, only new or replaced rows have their text built.
    const cache = this.grid.rowText();
    const index = new Map<unknown, string[]>();
    for (const item of this.grid.items()) {
      index.set(
        item,
        searched.map(({ field, column }) => cache.text(item, field, column)),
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
      const registration = this.registration();
      if (!registration) return;
      const filter = this.rowFilter();
      const keywords = this.keywords();
      // The typed text once typing pauses (what filters), not every keystroke.
      const text = this.typed().trim();
      untracked(() => {
        registration.update(filter, { keywords, text });
      });
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.timer));
  }

  ngOnInit(): void {
    // Registered once the inputs (key) are set. The grid restored its saved settings first (its ngOnInit runs
    // before its content's): take the saved picks, unless the app set some itself.
    const registration = this.grid.toolbarFilters.register(this.key(), this.destroyRef, picks => {
      const saved = savedSearch(picks);
      this.keywords.set(saved.keywords);
      this.setText(saved.text);
    });
    const saved = savedSearch(registration.saved);
    if (saved.keywords.length && !this.keywords().length) this.keywords.set(saved.keywords);
    if (saved.text && !this.text()) this.setText(saved.text);
    this.registration.set(registration);
  }

  protected onInput(value: string): void {
    // Typing: the floating calendar button gets out of the way.
    this.iconOpen.set(false);
    this.text.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.typed.set(value), this.debounce());
  }

  protected onKeydown(event: KeyboardEvent): void {
    const value = this.text().trim();
    if (event.key === 'Escape' && this.iconOpen()) {
      this.iconOpen.set(false);
      event.stopPropagation();
    } else if (event.key === 'ArrowDown' && event.altKey && this.datePicker()) {
      // Alt+Down: the usual key for a field's picker. Opens the calendar under the box's start.
      event.preventDefault();
      this.pickerOffset.set(0);
      this.openCalendar();
    } else if (event.key === 'Enter') {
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

  /** Adds a keyword (from the calendar), unless it's already there. */
  protected addKeyword(keyword: string): void {
    if (!this.keywords().some(k => normalize(k) === normalize(keyword))) {
      this.keywords.set([...this.keywords(), keyword]);
    }
  }

  /** A date keyword reads better as "Jun 3, 2026" / "Jun 2026" on its chip; it still searches as `2026-06-03`. */
  protected keywordLabel(keyword: string): string {
    const day = ISO_DAY_KEYWORD.exec(keyword);
    if (day) return chipDay.format(new Date(+day[1], +day[2] - 1, +day[3]));
    const month = ISO_MONTH_KEYWORD.exec(keyword);
    if (month) return chipMonth.format(new Date(+month[1], +month[2] - 1, 1));
    return keyword;
  }

  /** A click in the search box: the calendar button floats under the box, near the pointer. */
  protected openUnderBox(event: MouseEvent, box: HTMLElement, field: HTMLInputElement): void {
    // Only for a real click (detail counts the clicks; 0 is Enter or Space), and with the calendar on.
    if (!this.datePicker() || event.detail === 0 || this.pickerOpen()) return;
    this.pickerTheme.set(this.theme());
    // Centred under the pointer (the button is 32px wide).
    this.pickerOffset.set(Math.max(0, event.clientX - box.getBoundingClientRect().left - 16));
    this.iconOpen.set(true);
    field.focus();
  }

  /** The floating button (or Alt+Down): the calendar opens where the button was, with the focus in it. */
  protected openCalendar(): void {
    this.pickerTheme.set(this.theme());
    this.iconOpen.set(false);
    this.pickerOpen.set(true);
  }

  private theme(): string | null {
    return this.host.nativeElement.closest('[cds-theme]')?.getAttribute('cds-theme') ?? null;
  }

  /** A click outside the floating button hides it, except in the search box (that moves it). */
  protected onOutsideClick(event: MouseEvent, box: HTMLElement): void {
    if (!box.contains(event.target as Node)) this.iconOpen.set(false);
  }

  /** Closes the calendar and puts the focus back in the search box. */
  protected closePicker(field: HTMLInputElement): void {
    this.pickerOpen.set(false);
    field.focus();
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

/** Saved search picks: `{ keywords, text }`, or (older versions) the keywords alone, as an array. */
function savedSearch(saved: unknown): { keywords: string[]; text: string } {
  const value = saved as { keywords?: unknown; text?: unknown } | unknown[] | undefined;
  const keywords = Array.isArray(value) ? value : value?.keywords;
  const text = Array.isArray(value) ? undefined : value?.text;
  return {
    keywords: Array.isArray(keywords) ? keywords.filter((k): k is string => typeof k === 'string' && !!k.trim()) : [],
    text: typeof text === 'string' ? text : '',
  };
}
