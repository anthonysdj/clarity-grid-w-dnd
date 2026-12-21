# @tontonton/clarity-grid-w-dnd

[![CI](https://github.com/anthonysdj/clarity-grid-w-dnd/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/anthonysdj/clarity-grid-w-dnd/actions/workflows/ci.yml)
[![coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/anthonysdj/clarity-grid-w-dnd/badges/coverage.json)](https://github.com/anthonysdj/clarity-grid-w-dnd/actions/workflows/ci.yml)

A ready-made Clarity datagrid for Angular 22, built on `appfx-datagrid` from `@clr/addons`:

- drag (or keyboard) to reorder columns, saved per grid in `localStorage`
- a toolbar at the top right with a settings (cog) menu to show, hide and reorder columns (drag the ⋮⋮ handle, or
  ↑/↓ on it) and set the font size, and an optional Refresh button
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
| `ariaLabel` | | The grid's name for screen readers, e.g. `'Tasks'`. Give every grid one, above all when a page has several |
| `storageKey` | | Remember the user's settings under this key: column order, hidden columns, widths, sort, filter text and font size. One key per grid (see **Saved settings**) |
| `saveMode` | `'auto'` | `'manual'` saves only from a **Save** button (see **Saved settings**) |
| `saveAs` | `false` | Lets the user save settings under names and switch between them: a view picker and **Save as…** in the toolbar. Needs a `storageKey` (see **Named views**) |
| `columnMenu` | `true` | Show the settings cog (top right) to show, hide and reorder columns |
| `resizableColumns` | `true` | Let the user resize columns by dragging a header's edge; off, widths aren't saved either |
| `fontSizeControl` | `true` | The font size slider in the cog menu; off, the user's font size isn't saved either |
| `verticalBorders` | `true` | Lines between the columns in the rows; `false` keeps only the lines between rows. The header always keeps its column lines, for reordering and resizing |
| `rowActions` | `[]` | `GridRowAction<T>[]` for each row's **Actions** menu (no menu without any): `{ label, run?, icon?, id?, separatorBefore? }`. `run(item)` is called with the row; `icon` is a Clarity icon (`pencilIcon`) or a registered name. The **Actions** column only exists when there are row actions |
| `rowActionsLabel` | `'Actions'` | Text of that menu's button |
| `compactRowActions` | `false` | A small ⋯ icon button instead of the "Actions ▾" text button: a narrower actions column (`rowActionsLabel` stays its accessible name) |
| `rowContextMenu` | `false` | Right-clicking a row opens its **Actions** menu at the pointer (needs `rowActions`). The keyboard: the Menu key or <kbd>Shift</kbd>+<kbd>F10</kbd> in a row. The browser's own menu stays for links, form fields, text selected in the row, and <kbd>Shift</kbd>+right-click. A right-click doesn't change the selection |
| `rowLabel` | | `item => string` naming a row for screen readers ("Actions for Ana Santos"); also the right-click menu's title |
| `rowColor` | | `item => GridRowColor \| null` tints a row from its data, e.g. `e => !e.isRead && 'blue'`. Colours: `blue` `cyan` `teal` `green` `yellow` `orange` `red` `pink` `purple` `gray` (override with `--dg-row-<name>`). Selected rows keep the selection colour. A tint is seen, not read: let it repeat something the row shows as text (a status, "New"), never carry meaning alone |
| `pinnable` | `false` | A pin button at the start of each row (faint until the row is hovered; solid on pinned rows). Pinned rows stay at the top of the first page, in the current sort; filters still apply to them. Needs `trackBy`. Saved with `storageKey`; **Reset to defaults** keeps them |
| `[(pinned)]` | `[]` | The pinned rows' ids (`trackBy` values), in the order they were pinned |
| `pages` | – | A `pagedItems()`: shows **Load more** and **Load all** under the footer (see **Loading rows page by page**) |
| `allItemsLoaded` | `false` | Says `items` holds every row there is, so the pin of a row that isn't in it is removed at the next save (see **Pins of deleted rows**) |
| `pinLabel` / `unpinLabel` | `'Pin to top'` / `'Unpin'` | The pin button's tooltip on unpinned / pinned rows. `pinLabel` is also its accessible name either way (with `rowLabel`: "Pin to top: Ana Santos"); screen readers add "pressed" on pinned rows |
| `(rowAction)` | | `{ action, item }` when a menu entry is picked (`action` is its `id`, or its label). An alternative to `run` |
| `selection` | `'none'` | `'single'` or `'multi'` |
| `[(selected)]` | `[]` | The selected rows |
| `bulkActions` | `[]` | `GridBulkAction<T>[]` for the toolbar's **Bulk actions** menu, run on the selected rows (needs `selection`): `{ label, run?, icon?, id?, separatorBefore?, disabled? }`. `run(items)` gets the selected items; `disabled(items)` greys an entry out. The button shows the count and is disabled while nothing is selected |
| `bulkActionsLabel` | `'Bulk actions'` | Text of that button |
| `clearSelectionLabel` | `'Clear selection'` | The menu's last entry, after a divider: deselects every row (the footer's **Deselect all** does too) |
| `(bulkAction)` | | `{ action, items }` when a bulk entry is picked. An alternative to `run` |
| `noMatchesLabel` | `'No rows match these filters.'` | The message over the rows when the filters let none through (with a **Clear filters** button) |
| `noRowsLabel` | `'Nothing to show yet.'` | The message over the rows when there are none at all, once loaded, e.g. `'No tasks yet.'` |
| `scrollTopButton` | `true` | A **Back to top** button floats over the bottom of the rows once the user has scrolled down a little (smooth, unless far or reduced motion) |
| `scrollTopLabel` | `'Back to top'` | Its text |
| `pageSize` / `pageSizeOptions` | `25` / `[10, 25, 50, 100]` | |
| `showAllOption` | `false` | Adds **All** to "items per page": every row in one list, scrolled virtually (as with `virtualScroll`: quick at any size, every row as tall as the tallest). Picking a page size goes back to pages |
| `virtualScroll` | `false` | One long list instead of pages, drawing only the rows on screen: big tables (10,000+ rows) scroll and filter quickly. Set it once. Every row is as tall as the tallest row's content (subtext, `each` lines, link lists; up to 10 lines), and long text ends in "…" instead of wrapping |
| `showAllLabel` | `'All'` | Text of that option |
| `loading` | `false` | A progress bar under the header; the rows stay, dimmed, until new ones arrive (with none yet, `loadingLabel`: `'Loading…'`). Also disables the Refresh button |
| `refreshButton` | `false` | Shows a **Refresh** button at the top right, next to the cog. The grid doesn't fetch: handle `(refresh)` and set `loading` while you re-fetch |
| `(refresh)` | | The Refresh button was clicked |
| `[(fontSize)]` | `null` | Cell text size in px (headers scale with it); `null` is Clarity's size. Users change it with the slider in the cog menu; saved with `storageKey` |
| `[(extraState)]` | | Your own value (anything JSON can hold), saved and restored with the grid's settings, e.g. a toolbar filter. Needs a `storageKey` |
| `theme` | follows the app | Light/dark follows the nearest Clarity `cds-theme` above the grid (set it once on `<html>` for the whole app). Set `'light'` or `'dark'` to fix one grid's theme |

Public API on the instance (`<dg-data-grid #grid>`): `grid.reset()` (everything, like the cog menu's
**Reset to defaults**), `grid.resetColumns()` (the columns only), `grid.clearFilters()` (every toolbar and header
filter, like the toolbar's **Clear filters**), `grid.save()` / `grid.discard()` (manual save mode) and the
`grid.columnState()` signal (`{ id, label, hidden }[]` in the user's current order).

**Changing a row:** pass a new array with that row replaced by a new object. The grid then rebuilds only that
row's search text, and with `trackBy` Clarity updates the row in place and keeps it selected:

```ts
this.tasks.update(list => list.map(t => (t.id === id ? { ...t, status: 'Done' } : t)));
```

If your app changes rows in place instead (`task.status = 'Done'`), call `grid.rowsChanged()` afterwards, so the
filters, counts and search see the new values. Call it too when a column's `format` depends on outside data that
changed (a "3 days ago" text, a lookup table).

**Filters in the toolbar.** While anything is filtered, a **Clear filters** button shows next to "Showing X of Y".
Header (column) filters in use show as chips in the filter row ("Author: ana ×"), so the count is explained
even when that column is scrolled away. When the filters let no row through, a message with **Clear filters**
replaces Clarity's "No items found".

## Search

A search box for the toolbar (put it first). Typing filters the rows as you go; **Enter** keeps what you typed
as a keyword chip so you can type another. Every keyword must match, so each one narrows the rows. Backspace in
an empty box takes the last keyword back for editing; × removes one, or clears everything.

```html
<dg-data-grid [items]="rows()" [columns]="columns" storageKey="tests-grid">
  <dg-search />
  <dg-filter-pills [filters]="pillFilters" />
</dg-data-grid>
```

What it searches, in every column (shown or hidden), or just `[fields]` (row properties or dotted paths, see
[Nested data](#nested-data-and-type-checked-paths)):

- what the cells show: `format`, link texts, `each` lines, `subtext`;
- the raw values, arrays and objects included (`[{ name, email }]` finds names and emails);
- **dates, however they're written**: `Date` objects, ISO strings (`2026-06-03`, `2026-06-03T14:30:00Z`),
  millisecond timestamps, and second timestamps in fields named like dates (`…Date`, `…At`, `…_at`, `…time`).
  Each is searchable as `2026-06-03`, `Jun 3, 2026`, `June 3, 2026`, `3 Jun 2026`, `6/3/2026` and the user's
  own format, so `jun 2026`, `june 3` or `2026-06` all find it, even when the data holds a raw timestamp.

**Calendar:** clicking in the search box brings up a small calendar button floating just under the box, near where
you clicked (typing, Escape or a click elsewhere hides it). It opens a month calendar in its place; from the
keyboard, **Alt+↓** in the box opens it. Click a day to add it as a keyword, or **All of June 2026** in the footer
to add the whole month (**Today** picks today). The month and year in the header open grids to jump to (picking a
year goes on to its months); arrow keys move around every grid. Picks are kept as `2026-06-03` / `2026-06`, which
match exactly (a typed "jun 3" also matches "Jun 13"), and show as "Jun 3, 2026" / "Jun 2026" on the chip.
`[datePicker]="false"` turns the calendar off.

A keyword's words must all be in the same column: `jun 2026` matches a date in June 2026, not "Jun" in a name
plus 2026 somewhere else. Case and accents don't matter. The keywords are saved with the grid's settings
(typed text isn't), and the search combines with the pills and the team member filter.

Also: `placeholder`, `morePlaceholder` (once there are keywords), `label` (for screen readers), `hint`, `datePicker`,
`debounce` (ms, default 150) and `[(keywords)]`.

## Filter pills

Pills above the grid that filter the rows, one labelled group per field, each pill with its count:

```html
<dg-data-grid [items]="tests()" [columns]="columns" storageKey="tests-grid">
  <dg-filter-pills [filters]="pillFilters" />
</dg-data-grid>
```

```ts
import { DataGrid, FilterPills, GridPillFilter } from '@tontonton/clarity-grid-w-dnd';

pillFilters: GridPillFilter<Test>[] = [
  { field: 'type', label: 'Type' },   // one pill per value found in the rows
  {
    field: 'status',
    label: 'Status',
    options: ['complete', 'in-progress', 'not started'],   // these pills, in this order
    colors: { complete: 'green', 'in-progress': 'blue', 'not started': 'gray' },
  },
];
```

- **Combining:** pick several pills in a group to match any of them; groups combine, so
  `test-element` + `complete` + `in-progress` shows test-elements that are complete or in progress.
- **Counts** follow the other groups' picks (with `test-element` picked, the status pills count test-elements
  only). Each group's **All** clears it; "Showing 32 of 120" shows at the right end of the filters' line, also with nothing picked ("120 of 120"), in a fixed-width slot so nothing shifts.
- **Saved** with the grid's settings when it has a `storageKey`. **Reset to defaults** clears them.
- The grid filters the rows itself: pass all of them in `items`. Column filters and sort apply on top.
- **Rows with no value** (missing, `null`, `''`, `[]`) only show under "All", unless the group has `empty`: a
  new value gets its own pill, last (`empty: 'No status'`); one of the values takes those rows in
  (`empty: 'Not Started'`). Give the column the same `empty` so the cells say it too:

  ```ts
  { field: 'status', label: 'Status', options: ['Completed', 'In Progress', 'Not Started'], empty: 'No status' }
  // column: { field: 'status', tag: s => STATUS_COLORS[s], empty: 'No status' }
  ```

| Filter option | Default | |
|---|---|---|
| `field` | | Row field or dotted path to filter on; an array field matches if any entry is picked |
| `label` | | Shown before the group |
| `options` | values in the rows | `string` or `{ value, label?, color? }`, in pill order |
| `colors` | grey | Colour per value, or `true` for an automatic colour per value |
| `multiple` | `true` | `false`: one value at a time |
| `allLabel` | `'All'` | Text of the pill that clears the group; `false` for none |
| `empty` | | What rows with no value count as: a new value (own pill, last) or one of the values; `string` or `{ value, label?, color? }` |

On the component: `[(selected)]` (`{ status: ['complete'] }`) to read or set the picks. The "Showing X of Y"
total belongs to the grid (it counts every toolbar filter): change its wording with the grid's
`[filterTotalLabel]` (`(shown, total) => string`).

## Team member filter

A **Team member ▾** button in the toolbar (after the pills) that opens a searchable list of people, each
with the number of rows they're on. Pick one or more to show the rows that include any of them:

```html
<dg-data-grid [items]="tests()" [columns]="columns" storageKey="tests-grid">
  <dg-filter-pills [filters]="pillFilters" />
  <dg-member-filter [fields]="['assignees', 'reviewer']" />
</dg-data-grid>
```

- **`fields`** are the row fields holding people. Each can be a name or email string, an object
  (`{ name, email }`, also `id`, `username`, `displayName`), an array of these, or a dotted path into nested
  data (`'team.members'`, searched through arrays at every step). A row matches if any field includes a picked
  person.
- **The list** is everyone found in those fields, sorted by name. Pass `[members]` (`GridMember[]`:
  `{ id, name, email? }`) for your own list and order; rows are matched to it by id, email or name, in any case.
  For other data shapes, `[toMember]` reads a row value as a `GridMember`.
- Search matches names and emails. Picked people also show in a **Selected** panel at the top of the list, as
  chips you can remove one by one (or **Clear selected**); the list itself keeps its order. The × next to the button clears them.
- It combines with the pills (rows must pass both), the counts on each follow the other's picks, and the
  picks are saved with the grid's settings (by id).
- Also: `label` ("Team member"), `searchPlaceholder`, `emptyText`, `[multiple]="false"` for one person at a
  time, and `[(selected)]` (member ids).

## Nested data and type-checked paths

The toolbar filters' fields (`<dg-search [fields]>`, a pill group's `field`, `<dg-member-filter [fields]>`)
can be dotted paths into nested data, read the same way by all three: `'data.task.assignees'`. Arrays along
the way are stepped through (`'tasks.owner'` collects every task's owner), and a missing step just gives
nothing.

To have the compiler check them, type them with `GridPath<T>`: a typo, or a path that goes nowhere, is a
compile error. Pill filters are already checked through `GridPillFilter<T>`.

```ts
import { GridPath, GridPillFilter } from '@tontonton/clarity-grid-w-dnd';

memberFields: GridPath<Task>[] = ['data.task.assignees'];
searchFields: GridPath<Task>[] = ['title', 'data.task.assignees.name'];
pillFilters: GridPillFilter<Task>[] = [{ field: 'data.task.status', label: 'Status' }];
```

```html
<dg-search [fields]="searchFields" />
<dg-member-filter [fields]="memberFields" />
```

Write the paths in the component class as above, not inline in the template: a template array like
`[fields]="['data.task.assignees']"` is only checked as `string[]`.

## Toolbar content

For anything else, put your own controls in the toolbar above the grid, on the left of Refresh and the cog,
with `dgToolbar` (import `DataGridToolbar` next to `DataGrid`). The toolbar wraps onto more lines on a narrow grid.

`dg-pill` buttons are styled for it, in the same colours as tag pills (`data-color`), with `aria-pressed`
for the selected one. For example, hand-made pills remembered with the grid's settings via `extraState`:

```html
<dg-data-grid [items]="visible()" [columns]="columns" storageKey="orders-grid" [(extraState)]="extras">
  <div dgToolbar role="group" aria-label="Filter by status">
    @for (s of statusCounts(); track s.status) {
      <button type="button" class="dg-pill" [attr.data-color]="s.color"
              [attr.aria-pressed]="extras()?.status === s.status" (click)="extras.set({ status: s.status })">
        {{ s.status }} <span class="dg-pill-count">{{ s.count }}</span>
      </button>
    }
  </div>
</dg-data-grid>
```

The grid doesn't filter or count for you: compute `visible` and `statusCounts` from your data (or get the
counts from your backend). The grid's own column filters and sort apply on top.

**Actions for the selected rows:** `bulkActions`, shown as a **Bulk actions ▾** menu at the top right:

```ts
protected readonly bulkActions: GridBulkAction<Task>[] = [
  { label: 'Mark as read', icon: eyeIcon, disabled: ts => ts.every(t => t.isRead), run: ts => this.markRead(ts) },
  { label: 'Delete', icon: trashIcon, separatorBefore: true, run: ts => this.delete(ts) },
];
```

```html
<dg-data-grid [items]="rows()" [columns]="columns" selection="multi" [(selected)]="picked" [bulkActions]="bulkActions" />
```

The grid doesn't change the selection after an action: clear `picked` yourself when it makes sense (after a delete).

## Saved settings

A grid with a `storageKey` remembers what the user changed and restores it next time: column order, hidden
columns, dragged widths, sort, column filter text, font size, the toolbar filters (search keywords and typed
text, pills, team members) and your `extraState`. Paging isn't saved: each visit starts on page 1 at `pageSize`. It saves only real changes
(nothing while it loads), and nothing at all until something differs from your defaults.

**Save button instead of saving on every change:** `saveMode="manual"`. Changes still apply at once, but are
stored only when the user presses **Save** in the toolbar (an amber "Unsaved changes" note shows next to it while
there's something to save; it reads "✓ Saved" otherwise), or when your code calls `grid.save()`. **Discard**
next to it (or `grid.discard()`) goes back to the saved settings, or with nothing saved to your defaults (your
`extraState` and `pinned` to the values they started with). `grid.unsavedChanges()` tells you whether there's
anything to save (e.g. to warn before leaving). A reload goes back to the last saved settings. Default: `'auto'`.

**Reset to defaults** in the cog menu (or `grid.reset()` from your own UI) puts all of it back to your defaults and
removes the saved entry; only your `extraState` is kept (it's the app's). `grid.resetColumns()` resets just
the columns.

#### Pins of deleted rows

Pins are kept by id, also while their row isn't in `items`: it may just not be loaded, and it's pinned again once it
is. Set `allItemsLoaded` when `items` holds every row, and the next save leaves out the pins of rows that are gone.
A missing row alone saves nothing and doesn't count as an unsaved change.

`pagedItems` (see **Loading rows page by page**) tells you when that is. Leave it off when `items` is only a part: one
server page at a time, or a list filtered on the server. Rows outside `items` would count as deleted, and lose their pins.

#### Named views

With `saveAs`, users keep several sets of settings ("views") and switch between them:

```html
<dg-data-grid [items]="rows()" [columns]="columns" storageKey="orders-grid" saveAs />
```

- **View: … ▾** in the toolbar picks a view (and renames or deletes one). **Default** is your own settings: it can't be
  changed. The view in use comes back after a reload.
- **Save** saves into the view in use; on Default it asks for a name. **Save as…** always asks for a name, and leaves the
  view it started from as it was saved. **Discard** goes back to the view as last saved.
- Picking another view with unsaved changes asks first: save, discard or cancel.
- Saving is always from the buttons: `saveMode="auto"` has no effect. A view holds everything listed above, pinned rows
  and your `extraState` included; a view without an `extraState`, and Default, go back to the value yours started with.
- Views are kept in an entry of their own, `<storageKey>-views`, next to the plain one: turn `saveAs` off and the grid
  uses the plain settings again. Settings a user already had show up as a view called "My settings".

#### Keys and storage

- **One key per grid.** Each grid needs its own key, wherever it appears: `storageKey="orders-grid"` on the
  orders screen, `storageKey="users-grid"` on the users screen. Use the same key for the same grid on two
  screens if they should share settings.
- **App-wide prefix and storage**, once, in your app config:

  ```ts
  import { provideDataGridStorage } from '@tontonton/clarity-grid-w-dnd';

  providers: [
    provideDataGridStorage({
      prefix: () => `my-app:${auth.userId()}:`,   // or a fixed 'my-app:'
      storage: localStorage,                       // the default; sessionStorage or your own store work too
    }),
  ]
  ```

- When the key changes while the grid is on screen (another `storageKey`, or a `prefix` function reading a signal,
  e.g. another user), the grid shows what's saved under the new key, or your defaults. Nothing is written.
- Columns you add later appear at the end; saved settings for columns you remove are ignored.
- Everything for one grid is one JSON entry (`SavedGridState`), so you can also read it or clear it yourself.

### Saving to a server

localStorage stays in the browser, readable by the next person on a shared computer and kept forever. To keep
the settings per user on your server instead (and on every device they use), give the grids a storage that
holds the settings in memory and saves them to your API. The grid reads synchronously before it first draws, so
load the settings at app start:

```ts
@Injectable({ providedIn: 'root' })
export class ServerGridStorage implements DataGridStore {
  private http = inject(HttpClient);
  /** Each grid's SavedGridState, by key, as objects (readable in your database). */
  private grids: Record<string, unknown> = {};
  private timer?: ReturnType<typeof setTimeout>;

  /** At app start. If it fails, grids start from their defaults. */
  async load(): Promise<void> {
    try {
      const saved = await firstValueFrom(this.http.get<{ contextValue?: string }>('/api/context?contextType=taskScreen'));
      this.grids = JSON.parse(saved?.contextValue ?? '{}').uiSettings?.grids ?? {};
    } catch {
      this.grids = {};
    }
    // A change made just before the page closes still gets saved.
    addEventListener('pagehide', () => this.timer && this.save(true));
  }

  // The grid gives and expects JSON text: give back exactly what it set.
  getItem(key: string): string | null {
    return key in this.grids ? JSON.stringify(this.grids[key]) : null;
  }
  setItem(key: string, value: string): void {
    this.grids[key] = JSON.parse(value);
    this.saveSoon();
  }
  removeItem(key: string): void {
    delete this.grids[key];
    this.saveSoon();
  }

  /** One request a second after the last change: dragging a width changes it many times. */
  private saveSoon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), 1000);
  }

  private save(closing = false): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    // Merge into your other uiSettings rather than replacing them, if the context holds more.
    const body = JSON.stringify({
      contextType: 'taskScreen',
      contextValue: JSON.stringify({ uiSettings: { grids: this.grids } }),
    });
    // keepalive lets the request finish after the page has gone.
    fetch('/api/context', { method: 'PUT', body, keepalive: closing, headers: { 'Content-Type': 'application/json' } });
  }
}
```

```ts
providers: [
  provideAppInitializer(() => inject(ServerGridStorage).load()),
  provideDataGridStorage(() => ({ storage: inject(ServerGridStorage) })),
]
```

Or load only when a page opens, if only some pages need the settings: give the route a resolver (the router
waits for it before showing the page) and, if pages keep their settings in different contexts, the storage in
the route's `providers`, with a prefix naming the context. Make `load()` start its request only once (keep the
promise), so revisits and overlapping navigations share it. The demo does this (`app.routes.ts`,
`server-grid-storage.ts`).

```ts
{
  path: 'tasks',
  loadComponent: () => import('./tasks-page').then(m => m.TasksPage),
  providers: [provideDataGridStorage(() => ({ prefix: 'taskScreen:', storage: inject(ServerGridStorage) }))],
  resolve: { settings: () => inject(ServerGridStorage).load('taskScreen') },
}
```

The URL, payload and `contextType` are examples: use your API's. The grid's part is only `getItem`/`setItem`/
`removeItem` with a `SavedGridState` JSON per `storageKey`; your server stores it as given. (The example uses
`fetch` for the save so `keepalive` works on close; add your auth headers to it, as your `HttpClient`
interceptors would.)

On the server, **take the user from the login session**, never from a user name in the request, or one user can
read or overwrite another's settings (they can hold search keywords and picked team members). Treat the stored
settings as the user's personal data: delete them with the user.

## Loading rows page by page

The grid sorts, filters and counts the rows it's given. When your server gives them in pages, `pagedItems` puts them
together: in order, one request at a time, until a page isn't full.

```ts
readonly loadAll = signal(false); // your "always load all" switch

readonly tasks = pagedItems<Task>({
  load: (page, pageSize) => this.api.tasks(page, pageSize), // Promise<Task[]>, pages from 1
  pageSize: 1000,
  trackBy: 'id',
  background: this.loadAll,
  cacheKey: `${this.user.id}:tasks`,
});
```

```html
<dg-data-grid [pages]="tasks" [items]="tasks.items()" [loading]="tasks.loading()" [allItemsLoaded]="tasks.allLoaded()"
  refreshButton (refresh)="tasks.refresh()" trackBy="id" [columns]="columns" />
```

- `[pages]` puts **Load more** and **Load all** (**Stop** while it runs) under the grid's footer, with the number of rows
  loaded. Leave it out for no buttons, or call the functions below from your own.
- With virtual scrolling (or "All"), the list gets longer as rows arrive. It doesn't load more by scrolling. With a sort,
  new rows go to their sorted place, so the ones on screen can move.
- It fetches page 1 by itself. `loadMore()` fetches the next page and `loadAll()` the rest, while the rows stay in use
  (`loadingMore()`, with the count in `fetched()`). `stop()` ends that after the current page. With `background` on, all
  pages load by themselves.
- If a page fails, `error()` says why and the rows stay; `loadMore()` or `loadAll()` tries it again.
- `refresh()` keeps the old rows until the new ones are all in.
- `cacheKey` keeps the rows in memory: coming back to the screen shows them at once, while they're fetched again. A page
  reload starts empty. Call `inject(PagedItemsCache).clear()` when the user signs out.
- `items` is a writable signal: change or remove rows with `tasks.items.update(…)`.

`pageSize: Infinity` is for a server that gives every row in one answer: one request, and everything is loaded. A
function or signal can switch between the two. Otherwise, `pageSize` can't be more than your server really gives, or the first page looks like the last. Have the server sort by
something that doesn't change, such as the id: a row deleted there between two requests moves the later ones up, and one
can be missed until the next refresh (and lose its pin at a save).

## Theming

The colours are CSS variables (`--dg-accent`, `--dg-background`, `--dg-text`, `--dg-muted`, `--dg-line`,
`--dg-surface`, `--dg-tag-<colour>`, `--dg-row-<colour>`, …), with light and dark values. The cog menu, the team
member list and the calendar render outside the grid (in the CDK overlay), so override them there too:

```css
.dg-data-grid,
.dg-column-menu,
.dg-date-fab {
  --dg-accent: #7c3aed;
}
```

`--dg-accent` colours links and some small text, so keep it at 4.5:1 contrast or more against the row
backgrounds (white, hover, selected, tints); the default light value is `#1a60d0`.

## Accessibility

- Name each grid with `ariaLabel`, and each row with `rowLabel` (the Actions, pin and right-click menus and the
  selection checkbox use it: "Select Ana Santos"; without it, the checkbox takes the first column's value).
  `ariaLabel` also names the select-all checkbox ("Select all Tasks"); each header's filter button and resize
  handle carry their column's name ("Status filter"; the handle is a slider, "Status width, 160 pixels", that
  ←/→ resize).
- Screen readers hear the changes the eye sees: loading and loaded, the rows a new page shows ("Rows 11 to 20
  of 247"), how many rows are selected, a row pinned or unpinned, a column moved with the arrow keys in the
  cog menu, "no rows match", "Unsaved changes" and "Settings saved" (through the CDK `LiveAnnouncer`).
- `rowColor` is colour only: if a tint means something (unread), show it in words or an icon too (WCAG 1.4.1).
  What your own actions do (a row deleted), say with `LiveAnnouncer` in your handler.
- The keyboard follows the [WAI-ARIA grid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/): the grid is
  one <kbd>Tab</kbd> stop, and comes back to the cell you left. Inside, the arrow keys move between cells
  (<kbd>Home</kbd>/<kbd>End</kbd>: the row's ends; <kbd>Ctrl</kbd>+<kbd>Home</kbd>/<kbd>End</kbd>: the grid's;
  <kbd>Page Up</kbd>/<kbd>Down</kbd>). The focus stays on the cells, so screen readers stay in their interactive
  mode (NVDA's focus mode). In a cell with one control, <kbd>Space</kbd> or <kbd>Enter</kbd> ticks a checkbox or
  pins the row, <kbd>Enter</kbd> follows a link or opens the Actions menu; on a header, <kbd>Enter</kbd> sorts
  (ascending, descending, then no sort). A
  cell with several controls (a list of links) takes <kbd>Enter</kbd> to go in (<kbd>F2</kbd> goes into any cell,
  e.g. a header, for its filter and resize handle), <kbd>Tab</kbd> or the arrows to move (with a screen reader in
  reading mode, <kbd>Tab</kbd>), <kbd>Escape</kbd> or <kbd>F2</kbd> to come out (from a resize handle also
  <kbd>Enter</kbd>: NVDA keeps the first <kbd>Escape</kbd> on it for itself). <kbd>Shift</kbd>+<kbd>Space</kbd> selects
  the row. Also column widths with the arrow keys on a
  header's resize handle, the right-click menu with the Menu key or <kbd>Shift</kbd>+<kbd>F10</kbd>, the search's
  calendar with <kbd>Alt</kbd>+<kbd>↓</kbd>.

## Columns

Only `field` is required, and it's type-checked against your row type. Optional: `label`,
`shortLabel` (header text you write for a long label, e.g. `'Start…'`; the full label shows on hover, in
the column menu and to screen readers), `width`,
`hidden` (start hidden), `hideable` (`false` locks it in the column menu), `sortable` (default `true`: click the header to sort: ascending, descending, then back to the order of your `items`), `filterable` (default `true`: the header's filter
box, which finds text inside objects and arrays, dates as they're written, and what the cell shows, like the search),
`empty` (text shown when a row has no value, e.g. `'No status'`; a grey pill with `tag`; found by the search),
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
(20rem), `--dg-search-width`
(26rem) and `--dg-actions-shadow`.

Pinned columns can't be moved. That's a limitation of the add-on.
