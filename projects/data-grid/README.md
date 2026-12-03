# @tontonton/clarity-grid-w-dnd

A ready-made Clarity datagrid for Angular 22, built on `appfx-datagrid` from `@clr/addons`:

- drag (or keyboard) to reorder columns, saved per grid in `localStorage`
- a cog menu to show and hide columns, with a font-size slider
- an **Actions** menu on each row, pinned to the right
- fixed header and footer, rows scroll; columns keep their width and the grid scrolls sideways
- rich cells: formatting, links (including `mailto:` with fields filled in), icons, extra lines, pills
- a light, spreadsheet-style look, themeable with CSS variables

## Install

```bash
npm install @tontonton/clarity-grid-w-dnd @clr/addons @clr/angular @clr/ui @angular/cdk pkijs asn1js
```

Add `node_modules/@clr/ui/clr-ui.min.css` to `styles` in `angular.json`, then:

## Use

```ts
import { pencilIcon, trashIcon } from '@clr/angular/icon';
import { DataGrid, GridColumn, GridRowAction } from '@tontonton/clarity-grid-w-dnd';

@Component({
  imports: [DataGrid],
  template: `
    <dg-data-grid
      style="height: 600px"
      [items]="employees"
      [columns]="columns"
      trackBy="id"
      storageKey="employee-grid"
      [rowActions]="rowActions"
    />
  `,
})
export class EmployeesPage {
  employees: Employee[] = [];

  columns: GridColumn<Employee>[] = [
    { field: 'id', label: 'ID', width: '80px' },
    { field: 'name' },                                   // label defaults to "Name"
    { field: 'startDate' },                              // ...and "Start date"
    { field: 'salary', format: v => `$${v.toLocaleString()}` },
  ];

  // Each row's Actions menu: a label, an optional icon, and a function called with that row.
  rowActions: GridRowAction<Employee>[] = [
    { label: 'Edit', icon: pencilIcon, run: e => this.edit(e) },
    { label: 'Delete', icon: trashIcon, separatorBefore: true, run: e => this.delete(e) },
  ];
}
```

The grid fills its own box, so **give it a height**: a fixed one, or `flex: 1` inside a flex column
(that's what the demo does, so the grid takes the rest of the viewport).

## Inputs and outputs

| | Default | |
| --- | --- | --- |
| `items` | required | The rows |
| `columns` | `[]` | `GridColumn<T>[]` in default order (see below) |
| `trackBy` | | Property that identifies a row, e.g. `'id'` |
| `storageKey` | | Save the user's column order in localStorage under this key |
| `columnMenu` | `true` | Show the cog that hides and shows columns |
| `rowActions` | `[]` | `GridRowAction<T>[]` for each row's **Actions** menu (no menu without any): `{ label, run?, icon?, id?, separatorBefore? }`. `run(item)` is called with the row; `icon` is a Clarity icon (`pencilIcon`) or a registered name |
| `rowActionsLabel` | `'Actions'` | Text of that menu's button |
| `rowLabel` | | `item => string` naming a row for screen readers ("Actions for Ana Santos") |
| `rowColor` | | `item => GridRowColor \| null` tints a row from its data, e.g. `e => !e.isRead && 'blue'`. Colours: `blue` `cyan` `teal` `green` `yellow` `orange` `red` `pink` `purple` `gray` (override with `--dg-row-<name>`). Selected rows keep the selection colour |
| `(rowAction)` | | `{ action, item }` when a menu entry is picked (`action` is its `id`, or its label). An alternative to `run` |
| `selection` | `'none'` | `'single'` or `'multi'` |
| `[(selected)]` | `[]` | The selected rows |
| `pageSize` / `pageSizeOptions` | `25` / `[10, 25, 50, 100]` | |
| `loading` | `false` | A progress bar under the header; the rows stay, dimmed, until new ones arrive (a spinner when there are none yet). Also disables the Refresh button |
| `refreshButton` | `false` | Shows a **Refresh** button in the footer. The grid doesn't fetch: handle `(refresh)` and set `loading` while you re-fetch |
| `(refresh)` | | The Refresh button was clicked |
| `[(fontSize)]` | `null` | Cell text size in px (headers scale with it); `null` is Clarity's size. Users change it with the slider in the cog menu; saved with `storageKey` |

Public API on the instance (`<dg-data-grid #grid>`): `grid.resetColumns()` and the `grid.columnState()`
signal (`{ id, label, hidden }[]` in the user's current order).

## Columns

Only `field` is required, and it's type-checked against your row type. Optional: `label`,
`shortLabel` (header text you write for a long label, e.g. `'Start…'`; the full label shows on hover, in
the column menu and to screen readers), `width`,
`hidden` (start hidden), `hideable` (`false` locks it in the column menu), `sortable` (default `true`),
`renderer` / `rendererConfig` for your own cell component, and `options` for any other appfx
`ColumnDefinition` setting.

Cell content (all take `(value, item)`, and sorting/filtering still use the raw value):

| Option | Returns | |
| --- | --- | --- |
| `format` | `string` | The text shown |
| `link` | URL, `{ text, href }[]` or `null` | Makes the text a link, or shows several links one per line. `http(s)` links open in a new tab |
| `icon` | icon or `null` | Icon before the text; can also be a plain value instead of a function |
| `subtext` | `string` or `string[]` | Extra, smaller lines under the text |
| `tag` | `true` or a colour per value | Shows the value as a coloured pill (one per entry for arrays) |
| `each` | text or `{ text, href }`, per array entry | For an array field: called for each entry, one line each |

```ts
import { envelopeIcon, checkCircleIcon } from '@clr/angular/icon';
import { mailto } from '@tontonton/clarity-grid-w-dnd';

{ field: 'emails', each: email => ({ text: email, href: mailto(email) }) },   // string[]: one link per line
{ field: 'name', subtext: (_, e) => [e.role, e.department] },
{ field: 'email', icon: envelopeIcon, link: (email, e) => mailto(email, { cc: 'hr@example.com', subject: `Hi ${e.name}`, body: 'Line 1\nLine 2' }) },
{ field: 'ccList', link: emails => emails.map(a => ({ text: a, href: mailto(a) })) },   // one link per address
{ field: 'ccList', id: 'ccAll', link: emails => mailto(emails) },                     // one link to all of them
{ field: 'status', icon: s => (s === 'Active' ? { shape: checkCircleIcon, status: 'success', label: 'Active' } : null) },
```

An icon is a Clarity icon tuple (registered for you), the name of an icon you've registered, or
`{ shape, status, solid, label }`. Give `label` when the icon means something; otherwise it's hidden from
screen readers. `mailto(to, { cc, bcc, subject, body })` builds a link that opens the mail client with those
fields filled in.
`mailtoLinks(emails, fields?)` gives one link per address for `link` (empty ones skipped). It takes several
fields of the row, labelled (`{ Work: c.workEmail, Personal: c.personalEmail }`), an array, or an
`"a@x.com; b@x.com"` string. A column showing several fields still needs one `field` to sort by, and its
own `id` if that field is already used by another column.

The look is a light, spreadsheet-style grid (thin lines around every cell, pale grey header, compact rows).
Theme it with CSS variables on the grid: `--dg-base-font-size` (13px), `--dg-line`,
`-header-background`, `-hover`, `-selected`, `-accent`, `-text`, `-muted`, `--dg-column-max-width`
(20rem) and `--dg-actions-shadow`.

Pinned columns can't be moved. That's a limitation of the add-on.
