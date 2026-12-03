import {
  afterEveryRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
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

/*
 * Internal cell renderers. appfx-datagrid creates them with `createComponent` and assigns `item` and
 * `column` as plain properties (before the first change detection); `onChange()` only fires on later
 * changes. Anything else they need comes through `column.columnRendererConfig`.
 */

/** Base for the renderers here: keeps `item`/`column` and re-renders when the grid swaps them. */
abstract class CellBase<T> implements ColumnRenderer<T> {
  private readonly cdr = inject(ChangeDetectorRef);

  item!: T;
  column?: ColumnDefinition<T>;

  onChange(item: T, column?: ColumnDefinition<T>): void {
    this.item = item;
    this.column = column;
    this.cdr.markForCheck();
  }
}

export type RowActionView<T> = GridRowAction<T> & { iconView: ContentView['icon'] };

export interface RowActionsConfig<T> {
  /** The menu entries, with their icons resolved (and registered) once. */
  actions: Signal<RowActionView<T>[]>;
  onAction: (action: GridRowAction<T>, item: T) => void;
  /** Names the row for screen readers ("Actions for Ana Santos"). */
  rowLabel: Signal<((item: T) => string) | undefined>;
  /** The button's text. */
  buttonLabel: Signal<string>;
  /** Tints the row this cell is in. */
  rowColor: Signal<((item: T) => GridRowColor | null | undefined | false) | undefined>;
}

/** The sticky actions column: one icon button opening the row's menu. */
@Component({
  selector: 'dg-row-actions',
  imports: [ClrDropdownModule, ClrIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (config.actions().length) {
      <clr-dropdown>
        <button
          type="button"
          class="btn btn-sm btn-outline row-actions-trigger"
          clrDropdownTrigger
          [attr.aria-label]="ariaLabel"
        >
          {{ config.buttonLabel() }}
          <cds-icon shape="angle" direction="down" size="12" aria-hidden="true"></cds-icon>
        </button>
        <clr-dropdown-menu *clrIfOpen clrPosition="bottom-right">
          @for (action of config.actions(); track $index) {
            @if (action.separatorBefore) {
              <div class="dropdown-divider" role="separator"></div>
            }
            <button type="button" class="row-action-item" clrDropdownItem (click)="config.onAction(action, item)">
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
      --clr-btn-default-outline-bg-color: #fff;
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
  `,
})
export class RowActionsCell<T> extends CellBase<T> {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    super();
    afterEveryRender({ write: () => this.paintRow() });
  }

  protected get config(): RowActionsConfig<T> {
    return this.column!.columnRendererConfig;
  }

  /**
   * appfx-datagrid has no way to style a row, but this cell is in every row and knows its item: it puts
   * the `rowColor` result on its `clr-dg-row` as `data-dg-row-color` (data-grid.scss does the rest).
   * After every render, not in a lifecycle hook: appfx creates this cell before Clarity has moved it into
   * its row, and OnPush can skip later checks. This way it also follows item edits, swapped items (rows
   * are reused) and a new `rowColor` function.
   */
  private paintRow(): void {
    const row = this.host.nativeElement.closest('clr-dg-row');
    if (!row || !this.column) return;
    const color = (this.item && this.config.rowColor()?.(this.item)) || null;
    if (row.getAttribute('data-dg-row-color') !== color) {
      if (color) row.setAttribute('data-dg-row-color', color);
      else row.removeAttribute('data-dg-row-color');
    }
  }

  protected get ariaLabel(): string {
    const rowLabel = this.config.rowLabel();
    // Starts with the visible text, so voice control ("click Actions") still finds it.
    const label = this.config.buttonLabel();
    return rowLabel ? `${label} for ${rowLabel(this.item)}` : label;
  }
}

/** The column options `ContentCell` reads, as `toDefinition` hands them over. */
export interface ContentCellConfig<T> {
  format?: (value: unknown, item: T) => string;
  link?: (value: unknown, item: T) => string | GridCellLink[] | null | undefined;
  icon?: GridCellIconInput | ((value: unknown, item: T) => GridCellIconInput | null | undefined);
  subtext?: (value: unknown, item: T) => string | string[] | null | undefined;
  each?: (entry: unknown, item: T, index: number) => string | GridCellLink | null | undefined;
  tag?: true | ((text: string, item: T) => GridTagColor | null | undefined);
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

/** The same text always gets the same colour. */
function colorFor(text: string): GridTagColor {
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
  // Browsers ignore leading whitespace and control characters before the scheme, so strip them too.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href.replace(/^[\s\u0000-\u001f]+/, ''));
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
    name = icon.shape as string;
  }
  return { name, status: icon.status, solid: !!icon.solid, label: icon.label };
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
      color: var(--cds-alias-typography-color-300, #666);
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
      color: #1d1f25;
      background: #eeeeee;
    }
    .content-cell-tag[data-color='blue'] { background: #cfdfff; }
    .content-cell-tag[data-color='cyan'] { background: #d0f0fd; }
    .content-cell-tag[data-color='teal'] { background: #c2f5e9; }
    .content-cell-tag[data-color='green'] { background: #d1f7c4; }
    .content-cell-tag[data-color='yellow'] { background: #ffeab6; }
    .content-cell-tag[data-color='orange'] { background: #fee2d5; }
    .content-cell-tag[data-color='red'] { background: #ffdce5; }
    .content-cell-tag[data-color='pink'] { background: #ffdaf6; }
    .content-cell-tag[data-color='purple'] { background: #ede2fe; }
    .content-cell-tag[data-color='gray'] { background: #eeeeee; }
    .content-cell-subtext {
      font-size: 0.85em;
      color: var(--cds-alias-typography-color-300, #666);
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
    const config = this.column!.columnRendererConfig as ContentCellConfig<T>;
    const item = this.item;
    const value = (item as Record<string, unknown>)[this.column!.field];

    const text = config.format
      ? config.format(value, item)
      : value == null
        ? ''
        : Array.isArray(value)
          ? value.join(', ')
          : String(value);
    // `each`: one line per entry of an array value. Otherwise `link` (one link, or a list of them).
    let lines: (GridCellLink | { text: string; href?: string; label?: string })[];
    if (config.each && Array.isArray(value)) {
      lines = value
        .map((entry, index) => config.each!(entry, item, index))
        .filter(line => line != null && line !== '')
        .map(line => (typeof line === 'string' ? { text: line } : line!));
    } else {
      const link = config.link?.(value, item);
      lines = (Array.isArray(link) ? link : link ? [{ text, href: link }] : []).filter(l => l.href);
    }
    let tags: ContentView['tags'] = [];
    if (config.tag) {
      // An array is one pill per entry; anything else is one pill with the cell text.
      const texts = Array.isArray(value) ? value.map(v => String(v)) : text ? [text] : [];
      const pick = config.tag;
      tags = texts.map(t => ({ text: t, color: (pick === true ? null : pick(t, item)) ?? colorFor(t) }));
      lines = [];
    }
    const iconInput = typeof config.icon === 'function' ? config.icon(value, item) : config.icon;
    const subtext = config.subtext?.(value, item);

    return {
      text,
      tags,
      // Links with a scheme outside the allow-list are shown as plain text (see isAllowedHref).
      lines: lines.map(l =>
        l.href && !isAllowedHref(l.href)
          ? { text: l.text, label: l.label, external: false }
          : { ...l, external: !!l.href && /^https?:/i.test(l.href) },
      ),
      icon: resolveIcon(iconInput),
      subtext: (Array.isArray(subtext) ? subtext : subtext ? [subtext] : []).filter(Boolean),
    };
  }
}
