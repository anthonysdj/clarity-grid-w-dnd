import {
  afterEveryRender,
  afterNextRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  Injector,
  OnInit,
  Signal,
} from '@angular/core';
import { ColumnDefinition, ColumnRenderer } from '@clr/addons/datagrid';
import { ClarityIcons, ClrIcon } from '@clr/angular/icon';
import { ClrDropdownModule } from '@clr/angular/popover/dropdown';
import {
  GridCellIcon,
  GridCellIconInput,
  GridCellLink,
  GridRowAction,
  GridRowColor,
  GridTagColor,
} from './data-grid.types';
import { hideReplacedLabel } from './clarity-dom';
import { nearestTheme } from '../shared/theme';

/*
 * Internal cell renderers. appfx-datagrid creates them with `createComponent` and assigns `item` and
 * `column` as plain properties (before the first change detection); `onChange()` only fires on later
 * changes. Anything else they need comes through `column.columnRendererConfig`.
 */

/**
 * What a cell needs to tint its row (`rowColor`). Every renderer here gets it in its config; only the cell
 * in the column named by `rowPainter` does the tinting, so each row is tinted once.
 */
export interface RowPaintConfig<T> {
  rowColor?: Signal<((item: T) => GridRowColor | null | undefined | false) | undefined>;
  /** The id of the column whose cells tint their rows: the actions column, or the first visible one. */
  rowPainter?: Signal<string | undefined>;
  /**
   * The name of a row's selection checkbox ("Select Ana Santos"), or null to leave Clarity's. Given to the
   * pin and Actions cells: appfx names it after the first column's value, and with pins that's the pin column.
   */
  selectName?: Signal<(item: T) => string | null>;
}

/** Base for the renderers here: keeps `item`/`column`, re-renders when the grid swaps them, tints rows. */
abstract class CellBase<T> implements ColumnRenderer<T> {
  private readonly cdr = inject(ChangeDetectorRef);
  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  item!: T;
  column?: ColumnDefinition<T>;

  constructor() {
    afterEveryRender({
      write: () => {
        this.paintRow();
        this.nameRowSelect();
      },
    });
  }

  onChange(item: T, column?: ColumnDefinition<T>): void {
    this.item = item;
    this.column = column;
    this.cdr.markForCheck();
  }

  /**
   * appfx-datagrid has no way to style a row, but a cell knows its item: the painter column's cell puts the
   * `rowColor` result on its `clr-dg-row` as `data-dg-row-color` (data-grid.scss does the rest).
   * After every render, not in a lifecycle hook: appfx creates cells before Clarity has moved them into
   * their row, and OnPush can skip later checks. This way it also follows item edits, swapped items (rows
   * are reused), a new `rowColor` function and a new painter column (e.g. the first one was hidden).
   */
  /**
   * Names the row's selection checkbox (or radio) after the row (`selectName`): an `aria-label`, which wins over
   * Clarity's hidden "Select" label. W3C's naming guidance asks for unique names for controls of one role.
   */
  private nameRowSelect(): void {
    const config = this.column?.columnRendererConfig as RowPaintConfig<T> | undefined;
    const name = config?.selectName && this.item !== undefined ? config.selectName()(this.item) : null;
    if (!config?.selectName) return;
    const row = this.host.nativeElement.closest('clr-dg-row');
    const input = row?.querySelector(':scope > [role="row"] .datagrid-select input');
    if (input && input.getAttribute('aria-label') !== name) {
      if (name) input.setAttribute('aria-label', name);
      else input.removeAttribute('aria-label');
    }
    hideReplacedLabel(input ?? null);
  }

  private paintRow(): void {
    const config = this.column?.columnRendererConfig as RowPaintConfig<T> | undefined;
    const rowColor = config?.rowColor?.();
    if (!rowColor || config?.rowPainter?.() !== this.column?.uid) return;
    const row = this.host.nativeElement.closest('clr-dg-row');
    if (!row) return;
    const color = (this.item && rowColor(this.item)) || null;
    if (row.getAttribute('data-dg-row-color') !== color) {
      if (color) row.setAttribute('data-dg-row-color', color);
      else row.removeAttribute('data-dg-row-color');
    }
  }
}

export type RowActionView<T> = GridRowAction<T> & { iconView: ContentView['icon'] };

export interface RowActionsConfig<T> extends RowPaintConfig<T> {
  /** The menu entries, with their icons resolved (and registered) once. */
  actions: Signal<RowActionView<T>[]>;
  onAction: (action: GridRowAction<T>, item: T) => void;
  /** Names the row for screen readers ("Actions for Ana Santos"). */
  rowLabel: Signal<((item: T) => string) | undefined>;
  /** The button's text (with `compact`, its accessible name and tooltip). */
  buttonLabel: Signal<string>;
  /** An icon-only ⋯ button instead of the text button: a narrower actions column. */
  compact: Signal<boolean>;
  /** Which item each row element holds, for the right-click menu (`rowContextMenu`, see RowMenu). */
  rowItems?: WeakMap<Element, T>;
}

/** The sticky actions column: one icon button opening the row's menu. */
@Component({
  selector: 'dg-row-actions',
  imports: [ClrDropdownModule, ClrIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (config.actions().length) {
      <clr-dropdown>
        @if (config.compact()) {
          <button
            type="button"
            class="btn btn-sm btn-link btn-icon row-actions-trigger row-actions-compact"
            clrDropdownTrigger
            [attr.aria-label]="ariaLabel"
            [title]="config.buttonLabel()"
          >
            <cds-icon shape="ellipsis-horizontal" size="16" aria-hidden="true"></cds-icon>
          </button>
        } @else {
          <button
            type="button"
            class="btn btn-sm btn-outline row-actions-trigger"
            clrDropdownTrigger
            [attr.aria-label]="ariaLabel"
          >
            {{ config.buttonLabel() }}
            <cds-icon shape="angle" direction="down" size="12" aria-hidden="true"></cds-icon>
          </button>
        }
        <clr-dropdown-menu *clrIfOpen clrPosition="bottom-right" [attr.cds-theme]="menuTheme">
          <!-- Positions in the whole menu: Chrome counts each part between dividers apart ("Delete, 1 of 1"). -->
          @for (action of config.actions(); track $index; let i = $index, count = $count) {
            @if (action.separatorBefore) {
              <div class="dropdown-divider" role="separator"></div>
            }
            <button
              type="button"
              class="row-action-item"
              clrDropdownItem
              [attr.aria-posinset]="i + 1"
              [attr.aria-setsize]="count"
              (click)="config.onAction(action, item)"
            >
              @if (action.iconView; as icon) {
                <cds-icon
                  [shape]="icon.name"
                  [status]="icon.status!"
                  [solid]="icon.solid"
                  size="16"
                  aria-hidden="true"
                ></cds-icon>
              }
              {{ action.label }}
            </button>
          }
        </clr-dropdown-menu>
      </clr-dropdown>
    }
  `,
  styles: `
    :host {
      display: flex;
      justify-content: center;
    }
    /* Menu entries: icon, then label. */
    .row-action-item {
      display: flex;
      align-items: center;
      gap: var(--cds-global-space-4);
    }
    /* A small, quiet button that fits the light grid: sentence case, thin border, caret on the right. */
    .row-actions-trigger {
      /* White, so it stands out on tinted rows (rowColor) as well as plain ones. */
      --clr-btn-default-outline-bg-color: var(--dg-button-background, #fff);
      display: inline-flex;
      align-items: center;
      gap: var(--cds-global-space-3);
      margin: 0;
      min-width: 0;
      height: var(--cds-global-space-9);
      padding: 0 var(--cds-global-space-4);
      overflow: visible;
      text-transform: none;
      letter-spacing: normal;
      font-weight: 500;
    }
    /* The ⋯ button: square, no border, so the column stays narrow. */
    .row-actions-compact {
      justify-content: center;
      width: var(--cds-global-space-9);
      padding: 0;
      color: inherit;
    }
  `,
})
export class RowActionsCell<T> extends CellBase<T> {
  constructor() {
    super();
    // Every row has one of these cells, so they say which item their row holds now: Clarity reuses rows.
    afterEveryRender({
      read: () => {
        const row = this.host.nativeElement.closest('clr-dg-row');
        if (row && this.item !== undefined) this.config.rowItems?.set(row, this.item);
      },
    });
  }

  protected get config(): RowActionsConfig<T> {
    return this.column!.columnRendererConfig as RowActionsConfig<T>;
  }

  /** The menu renders in the CDK overlay, outside the grid: give it the theme in effect at this row. */
  protected get menuTheme(): string | null {
    return nearestTheme(this.host.nativeElement);
  }

  protected get ariaLabel(): string {
    const rowLabel = this.config.rowLabel();
    // Starts with the visible text, so voice control ("click Actions") still finds it.
    const label = this.config.buttonLabel();
    return rowLabel ? `${label} for ${rowLabel(this.item)}` : label;
  }
}

export interface PinCellConfig<T> extends RowPaintConfig<T> {
  /** Whether the row is pinned (reads a signal, so the button follows). */
  isPinned: (item: T) => boolean;
  toggle: (item: T) => void;
  /** Names the row in the button's accessible name ("Pin to top: Ana Santos"). */
  rowLabel: Signal<((item: T) => string) | undefined>;
  /** The button's name, pinned or not: `aria-pressed` tells which. */
  pinLabel: Signal<string>;
  /** The tooltip on a pinned row's button. */
  unpinLabel: Signal<string>;
}

/**
 * The pin column (`pinnable`): a pin button per row, faint until the row is hovered or focused, solid on
 * pinned rows. It marks its row `data-dg-pinned` for the styles (the line under the last pinned row).
 */
@Component({
  selector: 'dg-pin-cell',
  imports: [ClrIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="dg-pin-button"
      [class.dg-pinned]="pinned"
      [attr.aria-pressed]="pinned"
      [attr.aria-label]="ariaLabel"
      [title]="label"
      (click)="toggle($event)"
    >
      <cds-icon shape="pin" [solid]="pinned" size="14" aria-hidden="true"></cds-icon>
    </button>
  `,
})
export class PinCell<T> extends CellBase<T> {
  constructor() {
    super();
    afterEveryRender({
      write: () => {
        const row = this.host.nativeElement.closest('clr-dg-row');
        if (row && row.hasAttribute('data-dg-pinned') !== this.pinned) row.toggleAttribute('data-dg-pinned', this.pinned);
      },
    });
  }

  private readonly injector = inject(Injector);

  protected get config(): PinCellConfig<T> {
    return this.column!.columnRendererConfig as PinCellConfig<T>;
  }

  /**
   * Pins or unpins. The row then moves, which takes the focus off the button: from the keyboard (no
   * pointer: `detail` 0), it goes back to the button, now in the row's new place.
   */
  protected toggle(event: MouseEvent): void {
    const button = event.currentTarget as HTMLElement;
    this.config.toggle(this.item);
    if (event.detail !== 0) return;
    afterNextRender(() => button.isConnected && button.focus({ preventScroll: false }), { injector: this.injector });
  }

  protected get pinned(): boolean {
    return this.item !== undefined && this.config.isPinned(this.item);
  }

  /** The tooltip: what a click does, pin or unpin. */
  protected get label(): string {
    return this.pinned ? this.config.unpinLabel() : this.config.pinLabel();
  }

  /**
   * The same name either way ("Pin to top: Ana Santos"), with `aria-pressed` for the state: a name that
   * flipped too would read "Unpin, toggle button, pressed".
   */
  protected get ariaLabel(): string {
    const rowLabel = this.config.rowLabel();
    const label = this.config.pinLabel();
    return rowLabel ? `${label}: ${rowLabel(this.item)}` : label;
  }
}

/** The column options `ContentCell` reads, as `toDefinition` hands them over. */
export interface ContentCellConfig<T> extends RowPaintConfig<T> {
  format?: (value: unknown, item: T) => string;
  link?: (value: unknown, item: T) => string | GridCellLink[] | null | undefined;
  icon?: GridCellIconInput | ((value: unknown, item: T) => GridCellIconInput | null | undefined);
  subtext?: (value: unknown, item: T) => string | string[] | null | undefined;
  each?: (entry: unknown, item: T, index: number) => string | GridCellLink | null | undefined;
  tag?: true | ((text: string, item: T) => GridTagColor | null | undefined);
  /** Shown when the row has no value (see `GridColumn.empty`). */
  empty?: string;
}

/** What one cell shows, worked out once per item (not on every change detection). */
export interface ContentView {
  text: string;
  /** Empty: just `text`. Otherwise one line each, in place of `text`: a link where there's an `href`. */
  lines: { text: string; href?: string; label?: string; external: boolean }[];
  /** Pills, in place of the text and lines. */
  tags: { text: string; color: GridTagColor }[];
  icon: { name: string; status?: string; solid: boolean; label?: string } | null;
  subtext: string[];
}

const TAG_COLORS: GridTagColor[] = ['blue', 'cyan', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple'];

/** A colour picked from the text, so the same value always gets the same colour. */
export function colorFor(text: string): GridTagColor {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return TAG_COLORS[Math.abs(hash) % TAG_COLORS.length];
}

/**
 * Link schemes a cell may use: web, mail and phone links, plus relative URLs. Angular's sanitizer already
 * neutralises `javascript:`; this also keeps out `data:`, `file:`, `blob:` and app-specific schemes, which
 * row data (often from users or APIs) has no business producing.
 */
const ALLOWED_SCHEMES = ['http', 'https', 'mailto', 'tel'];

function isAllowedHref(href: string): boolean {
  // Read it as browsers do: they drop tabs and newlines anywhere ("da\tta:"), and spaces and control
  // characters at the start.
  // eslint-disable-next-line no-control-regex -- control characters are what it strips
  const url = href.replace(/[\t\n\r]/g, '').replace(/^[\x00-\x20]+/, '');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url);
  return !scheme || ALLOWED_SCHEMES.includes(scheme[1].toLowerCase());
}

/** Icon names already registered by this file, so `ClarityIcons.addIcons` runs once per icon. */
const registeredIcons = new Set<string>();

export function resolveIcon(input: GridCellIconInput | null | undefined): ContentView['icon'] {
  if (!input) return null;
  const icon: GridCellIcon = typeof input === 'string' || Array.isArray(input) ? { shape: input } : input;
  let name: string;
  if (Array.isArray(icon.shape)) {
    name = icon.shape[0];
    if (!registeredIcons.has(name)) {
      ClarityIcons.addIcons(icon.shape);
      registeredIcons.add(name);
    }
  } else {
    name = icon.shape;
  }
  return { name, status: icon.status, solid: !!icon.solid, label: icon.label };
}

/** No value to show: missing, `null`, `''`, or an empty array. */
function isEmptyValue(value: unknown): boolean {
  return value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
}

/**
 * Cell for a column with `format`, `link`, `icon` or `subtext`: an optional icon, the text (a link if
 * `link` gives a URL), and any extra lines under it.
 */
@Component({
  selector: 'dg-content-cell',
  imports: [ClrIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (view.icon; as icon) {
      <span class="content-cell-icon">
        <cds-icon
          [shape]="icon.name"
          [status]="icon.status!"
          [solid]="icon.solid"
          [attr.aria-label]="icon.label ?? null"
          [attr.aria-hidden]="icon.label ? null : 'true'"
          [attr.role]="icon.label ? 'img' : null"
        ></cds-icon>
      </span>
    }
    <div class="content-cell-text">
      @if (view.tags.length) {
        <span class="content-cell-tags">
          @for (tag of view.tags; track $index) {
            <span class="content-cell-tag" [attr.data-color]="tag.color" [title]="tag.text">{{ tag.text }}</span>
          }
        </span>
      }
      @for (line of view.lines; track $index) {
        <span class="content-cell-link">
          @if (line.label) {
            <span class="content-cell-link-label">{{ line.label }}</span>
          }
          @if (line.href) {
            <a
              [href]="line.href"
              [title]="line.text"
              [attr.target]="line.external ? '_blank' : null"
              [attr.rel]="line.external ? 'noopener noreferrer' : null"
              >{{ line.text }}</a
            >
          } @else {
            <span [title]="line.text">{{ line.text }}</span>
          }
        </span>
      } @empty {
        @if (!view.tags.length) {
          <span [title]="view.text">{{ view.text }}</span>
        }
      }
      @for (line of view.subtext; track $index) {
        <span class="content-cell-subtext">{{ line }}</span>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      align-items: flex-start;
      gap: var(--cds-global-space-3);
      min-width: 0;
    }
    /* One line tall, icon centred in it: lines up with the first line of text, however many lines follow. */
    .content-cell-icon {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      height: 1lh;
    }
    .content-cell-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .content-cell-link {
      display: flex;
      align-items: baseline;
      gap: var(--cds-global-space-3);
      min-width: 0;
    }
    /* Labels ("Work", "Personal") in a fixed-width column, so the addresses line up. */
    .content-cell-link-label {
      flex: 0 0 4.5em;
      font-size: 0.85em;
      color: var(--dg-muted, #616670);
    }
    .content-cell-tags {
      display: flex;
      flex-wrap: wrap;
      gap: var(--cds-global-space-2);
    }
    /* Pastel pills, one colour each (the "data-color" attribute). */
    .content-cell-tag {
      display: inline-block;
      max-width: 100%;
      padding: 0 0.6em;
      border-radius: 999px;
      line-height: 1.6;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--dg-tag-text, #1d1f25);
      background: var(--dg-tag-gray, #eeeeee);
    }
    .content-cell-tag[data-color='blue'] { background: var(--dg-tag-blue, #cfdfff); }
    .content-cell-tag[data-color='cyan'] { background: var(--dg-tag-cyan, #d0f0fd); }
    .content-cell-tag[data-color='teal'] { background: var(--dg-tag-teal, #c2f5e9); }
    .content-cell-tag[data-color='green'] { background: var(--dg-tag-green, #d1f7c4); }
    .content-cell-tag[data-color='yellow'] { background: var(--dg-tag-yellow, #ffeab6); }
    .content-cell-tag[data-color='orange'] { background: var(--dg-tag-orange, #fee2d5); }
    .content-cell-tag[data-color='red'] { background: var(--dg-tag-red, #ffdce5); }
    .content-cell-tag[data-color='pink'] { background: var(--dg-tag-pink, #ffdaf6); }
    .content-cell-tag[data-color='purple'] { background: var(--dg-tag-purple, #ede2fe); }
    .content-cell-tag[data-color='gray'] { background: var(--dg-tag-gray, #eeeeee); }
    .content-cell-subtext {
      font-size: 0.85em;
      color: var(--dg-muted, #616670);
    }
  `,
})
export class ContentCell<T> extends CellBase<T> implements OnInit {
  protected view: ContentView = { text: '', lines: [], tags: [], icon: null, subtext: [] };

  ngOnInit(): void {
    this.view = this.buildView();
  }

  override onChange(item: T, column?: ColumnDefinition<T>): void {
    this.item = item;
    this.column = column;
    this.view = this.buildView();
    super.onChange(item, column);
  }

  private buildView(): ContentView {
    return contentView(this.item, this.column!);
  }
}

/** What a ContentCell shows for this row and column: text, lines, pills, icon, subtext. */
export function contentView<T>(item: T, column: ColumnDefinition<T>): ContentView {
  const config = column.columnRendererConfig as ContentCellConfig<T>;
  const value = (item as Record<string, unknown>)[column.field];
  // No value, and the column says what to show then: that text (and pill), instead of format/links/lines.
  if (config.empty !== undefined && isEmptyValue(value)) return emptyView(item, config, value);

  const text = config.format ? config.format(value, item) : plainText(value);
  const iconInput = typeof config.icon === 'function' ? config.icon(value, item) : config.icon;
  return {
    text,
    // Pills take the place of links and lines.
    tags: config.tag ? tagsOf(item, config.tag, value, text) : [],
    lines: config.tag ? [] : linesOf(item, config, value, text).map(safeLine),
    icon: resolveIcon(iconInput),
    subtext: subtextLines(config.subtext?.(value, item)),
  };
}

/** A value as text, for a column without `format`. */
function plainText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return (Array.isArray(value) ? value : [value]).join(', ');
}

type Line = GridCellLink | { text: string; href?: string; label?: string };

/** `each`: one line per entry of an array value. Otherwise `link` (one link, or a list of them). */
function linesOf<T>(item: T, config: ContentCellConfig<T>, value: unknown, text: string): Line[] {
  if (config.each && Array.isArray(value)) {
    return value
      .map((entry, index) => config.each!(entry, item, index))
      .filter(line => line != null && line !== '')
      .map(line => (typeof line === 'string' ? { text: line } : line!));
  }
  const link = config.link?.(value, item);
  if (!link) return [];
  return Array.isArray(link) ? link.filter(l => l.href) : [{ text, href: link }];
}

/** A link with a scheme outside the allow-list is shown as plain text (see isAllowedHref). */
function safeLine(line: Line): ContentView['lines'][number] {
  return line.href && !isAllowedHref(line.href)
    ? { text: line.text, label: line.label, external: false }
    : { ...line, external: !!line.href && /^https?:/i.test(line.href) };
}

/** An array is one pill per entry; anything else is one pill with the cell text. */
function tagsOf<T>(
  item: T,
  pick: NonNullable<ContentCellConfig<T>['tag']>,
  value: unknown,
  text: string,
): ContentView['tags'] {
  const texts = Array.isArray(value) ? value.map(String) : [text].filter(Boolean);
  return texts.map(t => ({ text: t, color: (pick === true ? null : pick(t, item)) ?? colorFor(t) }));
}

function subtextLines(subtext: string | string[] | null | undefined): string[] {
  return (Array.isArray(subtext) ? subtext : [subtext]).filter((line): line is string => !!line);
}

/** The column's `empty` text for a row with no value: as a pill with `tag` (grey by default). */
function emptyView<T>(item: T, config: ContentCellConfig<T>, value: unknown): ContentView {
  const text = config.empty!;
  const pick = config.tag;
  const tags = pick ? [{ text, color: (pick === true ? null : pick(text, item)) ?? ('gray' as const) }] : [];
  const iconInput = typeof config.icon === 'function' ? config.icon(value, item) : config.icon;
  return {
    text,
    tags,
    lines: [],
    icon: resolveIcon(iconInput),
    subtext: subtextLines(config.subtext?.(value, item)),
  };
}

/**
 * How many lines a ContentCell takes for this row, each line kept to one line of text: one for pills (or the
 * text), one per link or `each` entry, plus one per subtext line. Used to size rows in virtual scrolling.
 */
export function contentLines<T>(item: T, column: ColumnDefinition<T>): number {
  const view = contentView(item, column);
  return (view.tags.length ? 1 : Math.max(view.lines.length, 1)) + view.subtext.length;
}
