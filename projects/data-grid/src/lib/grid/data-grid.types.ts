import { Type } from '@angular/core';
import { ColumnDefinition, ColumnRenderer } from '@clr/addons/datagrid';
import { IconShapeTuple } from '@clr/angular/icon';

/** The entry type of an array field (`string` for `string[]`); `never` for other fields. */
type ArrayEntry<V> = V extends readonly (infer E)[] ? E : never;

/** Options every column has, whatever its field. */
interface GridColumnOptions<T> {
  /** Unique id, used to save the column order. Defaults to `field`; set it when two columns share a field. */
  id?: string;
  /** Header text. Defaults to the field name in words: `startDate` becomes "Start date". */
  label?: string;
  /**
   * Header text to use instead of `label` when the label is too long for the header, written the way you
   * want it: `'Start…'` or `'Emp. start'` for "Employment start date". The full `label` still shows on
   * hover, in the column menu and to screen readers.
   */
  shortLabel?: string;
  /** Fixed width, e.g. `'80px'`. Without one the grid measures the content. */
  width?: string;
  /** Start hidden. The user can show it again from the column menu (the cog). */
  hidden?: boolean;
  /** Set to `false` to keep the column out of the user's reach in the column menu. Default `true`. */
  hideable?: boolean;
  /** Click the header to sort by this column's field. Default `true`. */
  sortable?: boolean;
  /** A filter box in this column's header (the funnel). Default `true`. */
  filterable?: boolean;
  /**
   * Shown when a row has no value here (missing, `null`, `''`, an empty array), e.g. `'No status'`. With `tag`,
   * as a pill (grey unless your `tag` function gives it a colour). Search finds it; sorting uses the raw value,
   * so those rows stay together. Pair it with the pill group's `empty`.
   */
  empty?: string;
  /** Your own cell component, for anything `format` can't do. */
  renderer?: Type<ColumnRenderer<T>>;
  /** Handed to `renderer` as `column.columnRendererConfig`. */
  rendererConfig?: unknown;
  /** Escape hatch: any other appfx-datagrid column option, applied last. */
  options?: Partial<ColumnDefinition<T>>;
}

/**
 * One column of a `<dg-data-grid>`. Only `field` is required:
 *
 * ```ts
 * { field: 'salary', label: 'Salary', format: value => `$${value.toLocaleString()}` }
 * ```
 */
export type GridColumn<T> = {
  [K in keyof T & string]: GridColumnOptions<T> & {
    /** The property of the row item that this column shows. */
    field: K;
    /** Turns the value into the text shown in the cell. Sorting and filtering still use the raw value. */
    format?: (value: T[K], item: T) => string;
    /**
     * Makes the cell a link. Return a URL to link the cell text (none for `null`/`undefined`), or a list of
     * `{ text, href }` for several links in one cell, one per line. `http(s)` links open in a new tab.
     * Only `http`, `https`, `mailto`, `tel` and relative URLs become links; anything else shows as text.
     * For email, the `mailto()` helper opens the mail client with fields filled in:
     *
     * - one address: `link: (email, e) => mailto(email, { subject: 'Hello' })`
     * - several, each its own link: `link: emails => emails.map(a => ({ text: a, href: mailto(a) }))`
     * - several, one link to all of them: `link: emails => mailto(emails)`
     */
    link?: (value: T[K], item: T) => string | GridCellLink[] | null | undefined;
    /**
     * An icon before the text: a Clarity icon (`userIcon` from `@clr/angular/icon`, registered for you), a
     * name you've registered yourself, or `{ shape, status, solid, label }`. Return `null` for no icon.
     */
    icon?: GridCellIconInput | ((value: T[K], item: T) => GridCellIconInput | null | undefined);
    /**
     * More lines under the main text, smaller and muted: `subtext: (_, e) => [e.role, e.department]`.
     */
    subtext?: (value: T[K], item: T) => string | string[] | null | undefined;
    /**
     * For a field holding an array: called for each entry, and each result goes on its own line. Return
     * text, or `{ text, href }` for a link. Takes the place of `format` and `link`.
     *
     * ```ts
     * { field: 'emails', each: email => ({ text: email, href: mailto(email) }) }
     * ```
     */
    each?: (entry: ArrayEntry<T[K]>, item: T, index: number) => string | GridCellLink | null | undefined;
    /**
     * Shows the value as a coloured pill (for an array, one pill per entry). `true` picks a colour from the
     * text, so the same value always gets the same colour; or return a colour yourself:
     * `tag: s => (s === 'Active' ? 'green' : 'gray')`.
     */
    tag?: true | ((text: string, item: T) => GridTagColor | null | undefined);
  };
}[keyof T & string];

/** Pill colours for `GridColumn.tag`. */
export type GridTagColor = 'blue' | 'cyan' | 'teal' | 'green' | 'yellow' | 'orange' | 'red' | 'pink' | 'purple' | 'gray';

/**
 * A row tint: the same names as the pills, as pale backgrounds. Override one with its CSS variable,
 * e.g. `--dg-row-blue: #e3edff` on the grid.
 */
export type { GridTagColor as GridRowColor };

/** The grid's colours: `'light'`, or `'dark'` (a soft, charcoal dark rather than black). */
export type GridTheme = 'light' | 'dark';

/** One of several links in a cell: see `GridColumn.link`. */
export interface GridCellLink {
  text: string;
  href: string;
  /** Short muted label before the link, e.g. "Work". */
  label?: string;
}

/** An icon in a cell: see `GridColumn.icon`. */
export interface GridCellIcon {
  /** A Clarity icon (`userIcon` from `@clr/angular/icon`, registered for you) or the name of a registered one. */
  shape: string | IconShapeTuple;
  /** Colours the icon. */
  status?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  solid?: boolean;
  /** Read out by screen readers. Without it the icon is treated as decoration. */
  label?: string;
}

export type GridCellIconInput = string | IconShapeTuple | GridCellIcon;

/** An entry in each row's Actions menu. */
/**
 * An entry in each row's Actions menu. Give it a `run` function (called with the row's item), or listen
 * to `(rowAction)` on the grid, or both.
 */
export interface GridRowAction<T = unknown> {
  label: string;
  /** Called with the row's item when the entry is picked. */
  run?: (item: T) => void;
  /** An icon before the label: a Clarity icon (`pencilIcon`, registered for you) or a registered name. */
  icon?: GridCellIconInput;
  /** What `(rowAction)` reports, e.g. `'edit'`. Defaults to the label. */
  id?: string;
  /** Draw a divider above this entry. */
  separatorBefore?: boolean;
}

/** Emitted by `(rowAction)` when the user picks an entry from a row's menu. */
export interface GridRowActionEvent<T> {
  action: string;
  item: T;
}

/**
 * An entry in the toolbar's **Bulk actions** menu, for the selected rows (needs `selection`). Give it a `run`
 * function (called with the selected items), or listen to `(bulkAction)` on the grid, or both.
 */
export interface GridBulkAction<T = unknown> {
  label: string;
  /** Called with the selected items (a copy of the array) when the entry is picked. */
  run?: (items: T[]) => void;
  /** An icon before the label: a Clarity icon (`trashIcon`, registered for you) or a registered name. */
  icon?: GridCellIconInput;
  /** What `(bulkAction)` reports, e.g. `'delete'`. Defaults to the label. */
  id?: string;
  /** Draw a divider above this entry. */
  separatorBefore?: boolean;
  /** Greys the entry out for these selected items, e.g. `items => items.every(t => t.isRead)`. */
  disabled?: (items: T[]) => boolean;
}

/** Emitted by `(bulkAction)` when the user picks an entry from the Bulk actions menu. */
export interface GridBulkActionEvent<T> {
  action: string;
  items: T[];
}

export type GridSelection = 'none' | 'single' | 'multi';

/** A column as the user has it now: see `DataGrid.columnState`. */
export interface GridColumnState {
  id: string;
  label: string;
  hidden: boolean;
}

/** Extra fields for a `mailto:` link. */
export interface MailtoFields {
  cc?: string | string[];
  bcc?: string | string[];
  subject?: string;
  body?: string;
}

/**
 * Builds a `mailto:` URL that opens the user's mail client with the fields filled in.
 *
 * ```ts
 * { field: 'email', link: (email, e) => mailto(email, { subject: `About your account, ${e.name}` }) }
 * ```
 */
export function mailto(to: string | string[], fields: MailtoFields = {}): string {
  // encodeURIComponent, not URLSearchParams: mail clients show URLSearchParams' "+" for a space as "+".
  const addresses = (list: string | string[]) =>
    (Array.isArray(list) ? list : [list]).map(a => encodeURIComponent(a.trim()).replace(/%40/g, '@')).join(',');
  const has = (list?: string | string[]) => (Array.isArray(list) ? list.length > 0 : !!list);
  const params = [
    has(fields.cc) && `cc=${addresses(fields.cc!)}`,
    has(fields.bcc) && `bcc=${addresses(fields.bcc!)}`,
    fields.subject && `subject=${encodeURIComponent(fields.subject)}`,
    // Line breaks in a mailto body must be CRLF.
    fields.body && `body=${encodeURIComponent(fields.body.replace(/\r?\n/g, '\r\n'))}`,
  ].filter(Boolean);
  const query = params.length ? '?' + params.join('&') : '';
  return `mailto:${addresses(to)}${query}`;
}

type EmailEntry = [label: string | undefined, address: string | null | undefined];

/** Each address with its label, if it has one. */
function emailEntries(emails: EmailList): EmailEntry[] {
  if (typeof emails !== 'string' && !Array.isArray(emails)) return Object.entries(emails);
  const list = typeof emails === 'string' ? emails.split(/[,;]/) : emails;
  return list.map((address): EmailEntry => [undefined, address]);
}

/** What `mailtoLinks()` takes: see there. */
export type EmailList = string | (string | null | undefined)[] | Record<string, string | null | undefined>;

/**
 * Email links for one cell: each address its own link, one per line, opening the mail client with
 * `fields` filled in. Empty values are skipped. Accepts:
 *
 * - several fields of the row, labelled: `mailtoLinks({ Work: c.workEmail, Personal: c.personalEmail })`
 * - an array: `mailtoLinks(list.members)`
 * - a comma- or semicolon-separated string: `mailtoLinks('a@x.com; b@x.com')`
 *
 * ```ts
 * { id: 'emails', field: 'workEmail', label: 'Emails',
 *   link: (_, c) => mailtoLinks({ Work: c.workEmail, Personal: c.personalEmail }, { subject: `Hi ${c.name}` }) }
 * ```
 */
export function mailtoLinks(emails: EmailList | null | undefined, fields?: MailtoFields): GridCellLink[] {
  if (!emails) return [];
  return emailEntries(emails)
    .map(([label, address]) => [label, address?.trim()] as const)
    .filter((entry): entry is readonly [string | undefined, string] => !!entry[1])
    .map(([label, address]) => ({ label, text: address, href: mailto(address, fields) }));
}
