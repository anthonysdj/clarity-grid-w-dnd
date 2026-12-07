import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, output, signal } from '@angular/core';
import { angleIcon, ClarityIcons, ClrIcon } from '@clr/angular/icon';

ClarityIcons.addIcons(angleIcon);

const pad = (n: number) => String(n).padStart(2, '0');
/** `2026-06-03` for a day, in the user's time zone. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** `2026-06` for a month. */
export const isoMonth = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const monthName = new Intl.DateTimeFormat('en-US', { month: 'long' });
const monthShort = new Intl.DateTimeFormat('en-US', { month: 'short' });
const dayLabel = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const weekdayLabel = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
// 2024-01-07 was a Sunday: the week's day names, Sunday first.
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => weekdayLabel.format(new Date(2024, 0, 7 + i)).slice(0, 2));
const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  index: i,
  short: monthShort.format(new Date(2024, i, 1)),
  long: monthName.format(new Date(2024, i, 1)),
}));

interface DayCell {
  key: string;
  day?: number;
  iso?: string;
  label?: string;
  today?: boolean;
}

/** What the calendar shows: the days of a month, the months of a year, or a page of 12 years. */
type View = 'days' | 'months' | 'years';

/**
 * A small calendar for the search box (internal). Click a day to pick it (`2026-06-03`), or "All of June
 * 2026" to pick the whole month (`2026-06`). The month and the year in the header open a grid of months or
 * of years to jump to (picking a year goes on to its months). Arrow keys move around each grid.
 */
@Component({
  selector: 'dg-date-picker',
  imports: [ClrIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dg-date-header">
      <button type="button" class="dg-date-nav" [attr.aria-label]="navLabel(-1)" (click)="step(-1)">
        <cds-icon shape="angle" direction="left" size="14" aria-hidden="true"></cds-icon>
      </button>
      <span class="dg-date-title">
        @if (mode() === 'years') {
          <span class="dg-date-range">{{ yearCells()[0] }} – {{ yearCells()[11] }}</span>
        } @else {
          <button
            type="button"
            class="dg-date-month"
            [attr.aria-expanded]="mode() === 'months'"
            [attr.aria-label]="mode() === 'months' ? 'Back to the days of ' + title() : 'Choose a month, now ' + name()"
            (click)="toggle('months')"
          >
            {{ name() }}
            <cds-icon
              shape="angle"
              [direction]="mode() === 'months' ? 'up' : 'down'"
              size="10"
              aria-hidden="true"
            ></cds-icon>
          </button>
        }
        <button
          type="button"
          class="dg-date-year"
          [attr.aria-expanded]="mode() === 'years'"
          [attr.aria-label]="mode() === 'years' ? 'Back to the days of ' + title() : 'Choose a year, now ' + year()"
          (click)="toggle('years')"
        >
          {{ year() }}
          <cds-icon
            shape="angle"
            [direction]="mode() === 'years' ? 'up' : 'down'"
            size="10"
            aria-hidden="true"
          ></cds-icon>
        </button>
      </span>
      <button type="button" class="dg-date-nav" [attr.aria-label]="navLabel(1)" (click)="step(1)">
        <cds-icon shape="angle" direction="right" size="14" aria-hidden="true"></cds-icon>
      </button>
    </div>

    @switch (mode()) {
      @case ('years') {
        <div class="dg-date-cells">
          @for (y of yearCells(); track y) {
            <button
              type="button"
              class="dg-date-cell"
              [class.dg-date-today]="y === thisYear"
              [attr.aria-pressed]="y === year()"
              [attr.cdkFocusInitial]="y === year() ? '' : null"
              (click)="chooseYear(y)"
              (keydown)="onCellKeydown($event, 3, 12)"
            >
              {{ y }}
            </button>
          }
        </div>
      }
      @case ('months') {
        <div class="dg-date-cells">
          @for (m of months; track m.index) {
            <button
              type="button"
              class="dg-date-cell"
              [class.dg-date-today]="year() === thisYear && m.index === thisMonth"
              [attr.aria-pressed]="m.index === monthIndex()"
              [attr.aria-label]="m.long + ' ' + year()"
              [attr.cdkFocusInitial]="m.index === monthIndex() ? '' : null"
              (click)="chooseMonth(m.index)"
              (keydown)="onCellKeydown($event, 3, 1)"
            >
              {{ m.short }}
            </button>
          }
        </div>
      }
      @default {
        <div class="dg-date-grid">
          @for (name of weekdays; track $index) {
            <span class="dg-date-weekday" aria-hidden="true">{{ name }}</span>
          }
          @for (cell of cells(); track cell.key) {
            @if (cell.day) {
              <button
                type="button"
                class="dg-date-day"
                [class.dg-date-today]="cell.today"
                [attr.aria-label]="cell.label"
                [attr.aria-current]="cell.today ? 'date' : null"
                [attr.cdkFocusInitial]="cell.today || (!hasToday() && cell.day === 1) ? '' : null"
                (click)="picked.emit(cell.iso!)"
                (keydown)="onDayKeydown($event)"
              >
                {{ cell.day }}
              </button>
            } @else {
              <span></span>
            }
          }
        </div>
      }
    }

    <div class="dg-date-footer">
      <button type="button" class="btn btn-sm btn-link" (click)="picked.emit(todayIso)">Today</button>
      <button type="button" class="btn btn-sm btn-link" (click)="picked.emit(month())">All of {{ title() }}</button>
    </div>
  `,
})
export class DatePicker {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** A day (`2026-06-03`) or a whole month (`2026-06`). */
  readonly picked = output<string>();

  protected readonly weekdays = WEEKDAYS;
  protected readonly months = MONTHS;
  protected readonly todayIso = isoDay(new Date());
  protected readonly thisYear = new Date().getFullYear();
  protected readonly thisMonth = new Date().getMonth();

  protected readonly mode = signal<View>('days');
  /** The first of the month on show. */
  private readonly view = signal(new Date(this.thisYear, this.thisMonth, 1));
  /** The first of the 12 years in the year grid. */
  private readonly yearStart = signal(this.thisYear - (this.thisYear % 12));

  protected readonly title = computed(() => monthLabel.format(this.view()));
  protected readonly name = computed(() => monthName.format(this.view()));
  protected readonly year = computed(() => this.view().getFullYear());
  protected readonly monthIndex = computed(() => this.view().getMonth());
  protected readonly month = computed(() => isoMonth(this.view()));
  protected readonly hasToday = computed(() => this.todayIso.startsWith(this.month()));
  protected readonly yearCells = computed(() => Array.from({ length: 12 }, (_, i) => this.yearStart() + i));

  protected readonly cells = computed<DayCell[]>(() => {
    const first = this.view();
    const year = first.getFullYear();
    const month = first.getMonth();
    const days = new Date(year, month + 1, 0).getDate();
    const blanks: DayCell[] = Array.from({ length: first.getDay() }, (_, i) => ({ key: `blank-${i}` }));
    return [
      ...blanks,
      ...Array.from({ length: days }, (_, i) => {
        const date = new Date(year, month, i + 1);
        const iso = isoDay(date);
        return { key: iso, day: i + 1, iso, label: dayLabel.format(date), today: iso === this.todayIso };
      }),
    ];
  });

  /** ‹ and ›: a month (days), a year (months) or 12 years (years). */
  protected step(by: -1 | 1): void {
    const mode = this.mode();
    if (mode === 'years') this.yearStart.update(start => start + 12 * by);
    else this.setView(this.year() + (mode === 'months' ? by : 0), this.monthIndex() + (mode === 'days' ? by : 0));
  }

  protected navLabel(by: -1 | 1): string {
    const which = by < 0 ? 'Previous' : 'Next';
    const steps: Record<View, string> = { days: 'month', months: 'year', years: '12 years' };
    return `${which} ${steps[this.mode()]}`;
  }

  /** Opens the month or year grid (focus on the one on show), or back to the days if it's already open. */
  protected toggle(mode: 'months' | 'years'): void {
    if (this.mode() === mode) {
      this.mode.set('days');
      return;
    }
    if (mode === 'years') this.yearStart.set(this.year() - (this.year() % 12));
    this.mode.set(mode);
    this.focusLater('.dg-date-cell[aria-pressed="true"]');
  }

  /** A year: on to its months, to pick one. */
  protected chooseYear(year: number): void {
    this.setView(year, this.monthIndex());
    this.mode.set('months');
    this.focusLater('.dg-date-cell[aria-pressed="true"]');
  }

  /** A month: on to its days. */
  protected chooseMonth(month: number): void {
    this.setView(this.year(), month);
    this.mode.set('days');
    this.focusLater('.dg-date-day[cdkfocusinitial]');
  }

  private setView(year: number, month: number): void {
    this.view.set(new Date(year, month, 1));
  }

  /** Arrow keys in the month or year grid (3 columns); past an end, `page` years on (12 for years). */
  protected onCellKeydown(event: KeyboardEvent, columns: number, page: number): void {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
    const step = steps[event.key];
    if (!step) return;
    const cells = Array.from(this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.dg-date-cell'));
    const index = cells.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const target = index + step;
    if (target >= 0 && target < cells.length) {
      cells[target].focus();
      return;
    }
    // Past an end: the previous or next page (12 years, or a year of months), same position.
    if (this.mode() === 'years') this.yearStart.update(start => start + (target < 0 ? -page : page));
    else this.setView(this.year() + (target < 0 ? -page : page), this.monthIndex());
    const position = (target + cells.length) % cells.length;
    requestAnimationFrame(() =>
      this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.dg-date-cell')[position]?.focus(),
    );
  }

  /** Arrow keys move between days (a week up and down); past the month's ends, to the next or previous. */
  protected onDayKeydown(event: KeyboardEvent): void {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const step = steps[event.key];
    if (!step) return;
    const days = Array.from(this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.dg-date-day'));
    const index = days.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const target = index + step;
    if (target >= 0 && target < days.length) {
      days[target].focus();
      return;
    }
    // Into the next or previous month, keeping the same position from its start or end.
    this.step(target < 0 ? -1 : 1);
    requestAnimationFrame(() => {
      const next = Array.from(this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.dg-date-day'));
      next[target < 0 ? Math.max(0, next.length + target) : Math.min(next.length - 1, target - days.length)]?.focus();
    });
  }

  private focusLater(selector: string): void {
    requestAnimationFrame(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }
}
