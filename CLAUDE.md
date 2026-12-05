# Project notes for Claude

## Goal

An Angular workspace (since 2026-12-03) with the reusable grid as an npm library and a demo app:

- `projects/data-grid/`: the library `@tontonton/clarity-grid-w-dnd`, published **public** on npm
  (`publishConfig.access: public`). Built with `@angular/build:ng-packagr` (`npm run build` → `dist/data-grid`).
  Public API in `src/public-api.ts`; code in `src/lib/`, by folder (2026-12-05, user's request): `grid/` (the
  component, template, styles, types, cells, column-list, clarity-dom), `settings/` (grid-storage, saved-settings),
  `toolbar/` (toolbar directive, toolbar-filters, search, date picker, pills, member filter), `shared/` (row-text.ts: searchable text of a row field, for the search and header filters; paths.ts:
  `valueAt`/`valuesAt` read dotted paths, stepping through arrays, for all three filters; `GridPath<T>` public type
  to check them, used by `GridPillFilter<T>.field`; member/search `fields` inputs stay `string[]`: the app types its
  arrays with `GridPath<T>[]`). Specs sit next to their files.
- Releases are done by the user only (bump version, tag `vX.Y.Z` on main → `.github/workflows/publish.yml`
  publishes with provenance via npm Trusted Publishing). Don't put publishing steps in the READMEs.
- `projects/demo/`: the demo app (`npm start`). Main tab: **Tasks** (`task-data.ts`, 1,000 seeded test tasks, the
  user's real domain: type test-element/test-instance, status Completed/In Progress/Not Started). The Examples tab
  still uses `employee-data.ts` (contact samples). It imports `@tontonton/clarity-grid-w-dnd`, mapped in the root
  `tsconfig.json` `paths` to the library **source**, so library edits show live.
- Prefix is `dg` (user's choice): `<dg-data-grid>`, classes `dg-…`, CSS variables `--dg-…`, cell selectors
  `dg-row-actions` / `dg-content-cell`. The grid's CSS is in `projects/data-grid/src/lib/grid/data-grid.scss` with `ViewEncapsulation.None`,
  scoped to the host's `dg-data-grid` class and the overlay menu's `dg-column-menu` class.
- Keep the public API small: adopters shouldn't need to know about appfx `ColumnDefinition`s.
- Library modules (refactor of 2026-12-05, user's request "do all of them" after an architecture review):
  `data-grid.ts` is the component and wiring only. Behind it: `saved-settings.ts` (`SavedSettings`: read/write the
  entry, legacy font-size entry, `change(current, defaults)` = state / null = remove / undefined = nothing, compared
  *by meaning* via `sameSettings`: key order and empty parts don't count; `settingsOf` and `applySettings` are
  the one definition of the stored shape), `toolbar-filters.ts` (`ToolbarFilters`: filter registration, row tests,
  picks, Reset all), `column-list.ts` (`ColumnList`: the only way the column definitions change), `clarity-dom.ts`
  (everything depending on appfx/Clarity DOM or private fields: header fixes, row alignment, pager, rebuild,
  toolbar layout; the checklist for an appfx/Clarity upgrade). Each has a spec.

## What's built (agreed with the user)

- Header and footer stay fixed; only the rows scroll. The grid has a bounded height
  (`layoutModel.stretchToParentHeight`, and the page fills the viewport). The wrappers don't scroll; only `.datagrid` does.
- The footer "Manage Columns" button is turned off (`footerModel.hideColumnToggle`). It's replaced by a **cog** in a
  **toolbar above the grid** (top right, with **Refresh** when `refreshButton`), which opens a CDK-overlay menu: show/hide
  and reorder columns, font size (titled "Grid settings", list labelled "Columns"; "Show all columns"; you can't hide the last visible column; "Reset to defaults" (code: reset()), enabled by `canReset()`, resets at once: no Undo, no confirmation. User tried both, 2026-12-05: Undo vanishing after 10 s was confusing, and a confirm was a useless extra step given Discard). Moved there from the actions
  column header (2026-12-04, user's request) so a grid without row actions has no actions column at all.
- The actions column exists only with `rowActions`; its header reads "Actions". It sticks to the right
  (`position: sticky; right: 0`, plus `margin-left: auto` so it sits at the right edge when the columns don't fill
  the width) and always stays last on reorder. Each row
  has an **Actions** button menu (View/Edit/Delete; label from `rowActionsLabel`) built from the `rowActions` input and reported through `(rowAction)`. In the demo, View/Edit are placeholders.
- Columns don't shrink, so a narrow grid scrolls sideways. Header labels don't wrap. Max column width is
  `--dg-column-max-width` (20rem), and longer cell text wraps (`overflow-wrap: anywhere`).
- Saved settings (user's choice, 2026-12-04): with a `storageKey`, one JSON entry (`SavedGridState` in
  `grid-storage.ts`) holds order, hidden columns, dragged widths, sort, filter text and font size. Key = optional
  app-wide prefix (`provideDataGridStorage({ prefix, storage })`, demo: `'<context>:'` per route, saved to the mock API) + `storageKey` (demo:
  `tasks-grid`). Explicit key per grid, not derived from the URL. Old formats (bare order array, separate
  `-font-size` entry) are still read.
- Server storage (user's app saves uiSettings via a context API, Redis): `provideDataGridStorage` also takes a factory
  (`() => ({ storage: inject(Svc) })`). The storage stays synchronous (`DataGridStore`): the app preloads at startup
  (`provideAppInitializer`), keeps settings in memory, debounces a PUT, flushes on `pagehide` with `keepalive`.
  README has the example. Demo (user's request, 2026-12-05): no app initializer; the tabs are lazy routes
  (`app.routes.ts`, `screen(path, context, page)`), each with route `providers` (`provideDataGridStorage` with
  prefix `'<context>:'`) and a `resolve` calling `load(context)`. `ServerGridStorage` keeps one record per
  context (split from the key's prefix), loads each once (shared promise, reset on failure; different contexts
  load in parallel), saves per context. Shell shows "Loading X settings…" while a route resolves (latest
  navigation id only). `npm run start:slow` = mock API reads delayed 1.5 s (`--api-delay`, `MOCK_API_DELAY`),
  reads logged. The demo saves to a mock Node server (`server/mock-api.mjs`, no deps, in memory: survives
  reloads, not restarts; user's request, replacing the in-browser fake) via `context-api.ts` (fetch) and
  `server-grid-storage.ts` (also flushes on `pagehide` with keepalive). `npm start` = `server/start.mjs` (API +
  `ng serve demo`); the dev server proxies `/api` to 127.0.0.1:3000 (`projects/demo/proxy.conf.json`).
  `npm run start:ui` = demo only, `npm run api` = API only. The Tasks page shows what the server holds.
  Server must take the user from the session, not the payload (the fake ignores `userLoginName`).
- `saveMode` (user's request): `'auto'` (default) or `'manual'` (demo Tasks). Every change calls `saveState()`,
  which in manual only sets `unsavedChanges` from `SavedSettings.change()`;
  the toolbar **Save** button (only with manual + storageKey) and public `save()` write it.
- Reset all (user's request, 2026-12-04): `reset()` = columns (`ColumnList.restore`) + font size + toolbar
  filters + page size + page; keeps `extraState`. `resetColumns()` stays public (columns only).
- UX pass (2026-12-05, user's "do them all" after my review): one `applyState(state | null)` puts settings on
  columns, font size and toolbar filters (`ToolbarFilters.apply(picks)`: each filter's `onReset(picks)` now
  takes picks back, `undefined` = clear). Used by Reset all (null) and **Discard** (manual mode, next to Save, grey link: stored settings + `extra`).
  No Undo and no confirm for Reset all (both tried and removed).
  **Clear filters** (`clearFilters()`, public) next to the total while `filtersActive()`: toolbar filters +
  header filters (`ColumnList.clearFilters(uid?)`, then `remeasureColumns`: appfx's filter input reads its
  text only when created). Header filters in use show as chips in the filter row (`activeColumnFilters`), and
  count toward showing the total and the toolbar. No-match message (`noMatches()`, host `dg-no-matches`) over
  the rows inside `.dg-body`, hiding Clarity's placeholder. Selection bar (`selection="multi"`): "N selected",
  projected `[dgSelectionActions]`, Clear selection. Pills with count 0 get `dg-pill-none` (dimmed).
  `compactRowActions`: ⋯ icon button, actions column 72px. Demo: short intro + "How to use" details, column
  order moved into the server panel, bulk Delete, loading note overlays the nav's bottom edge.
- UI checklist pass (2026-12-05, "do all"): colour variables in one rule for `.dg-data-grid, .dg-column-menu,
  .dg-date-fab` (light) and the dark selector list (same pattern per root), plus `--dg-surface` (panels) and
  `--dg-on-accent`; overlays use them, no hex of their own (apps override on all three). Overlay text:
  `--dg-menu-size` 13px / `--dg-menu-small-size` 12px (the slider doesn't reach overlays). Zero-count pills:
  paler background + muted text (not opacity: contrast). `dg-hit-area` mixin: invisible 24px target on small ×
  buttons. Empty states: `emptyState()` 'no-rows' (`noRowsLabel`, not while loading) / 'no-matches'; host
  `dg-empty`. Labels: cog footer "Reset to defaults", member panel "Clear selected". 150ms fade-in on Clear
  filters, chips, selection bar, empty message. Demo: `ServerGridStorage.failed` → shell note with Reload.
- Paging is *not* saved (user's choice, 2026-12-05; it briefly was). The grid still follows Clarity's pager
  (`datagrid.clrDatagridPagination.page.change/sizeChange`, after first render; appfx's `pageSizeChange` only
  echoes its input) into `currentPageSize`/`currentPage`, so Reset all can put them back (`[pageSize]` binds
  `currentPageSize`).
- Saving: appfx keeps width/sort/filter on the column definitions; `(columnResize|SortOrderChange|FilterChange)`
  → `scheduleSave()` in a microtask (appfx emits the sort *before* updating `defaultSortOrder`).
  `saveState()` writes only on a real change (user's bug: it saved during load): skips when the settings mean the
  same as the stored entry, or when nothing is stored and they're the defaults. (A text compare once flagged
  "Unsaved changes" on load because the filters re-reported their picks in another key order.) Restoring sets
  those fields in `applySettings()` before the first render. `gridColumns` reads storage only the first time and
  when the key changes; when `columns`/`rowColor`/`rowActions` change it keeps the user's current (unsaved) state, but only if the
  previous build had columns: a parent reading `columnState()` above the grid (demo) builds once with `columns = []`
  while the static `storageKey` is already set; keeping that lost every saved column setting (user's bug, 2026-12-05).
  The grid spec's host reads `columnState()` above the grid to cover it.
  `canReset()` = current settings (minus `extra`) differ from the defaults, or paging moved.

- Look: Airtable-like (user's request): thin lines on every cell, pale grey header, 13px cells, compact rows,
  soft blue hover/selection, square corners. Theme variables at the top of `data-grid.scss`. All text sizes and row
  height derive from `--dg-cell-size` (base 13px, or the font-size slider's inline value).
- Toolbar content (2026-12-04): `<div dgToolbar>` (directive `DataGridToolbar`, found by `contentChild`) is projected
  on the left of the toolbar; `.dg-pill` buttons (tag colours, `aria-pressed`) are styled for it. The app filters
  and counts (demo: Type/Status pills on Tasks); the grid only hosts. `[(extraState)]` (any JSON) is saved in the
  grid's entry as `extra`, restored in ngOnInit, kept by Reset all: that's how the status pick is remembered.
- Filter pills (2026-12-04, user's choices): `<dg-filter-pills [filters]>` (filter-pills.ts) inside the grid,
  projected into the toolbar (`hostDirectives: [DataGridToolbar]`). The toolbar's filter slot is a catch-all
  `<ng-content />` (only `dg-search` has its own slot), so an app's own filter can be projected too.
  One labelled group per field; OR within a group, AND across groups; faceted counts (other groups' picks only).
  Rows are in the browser (user's app), so the grid filters.
- Toolbar layout: `<dg-search>` has its own slot first (`.dg-toolbar-search`). With a search and filters
  (`.dg-toolbar-content` in the row), always `dg-toolbar-stacked` (user's choice, 2026-12-04; it used to stack only
  when too wide): search + Refresh/cog on top, filters + total on their own line below. Then, if still too wide:
- The filter row never wraps (user's bug report, narrow screens): `.dg-toolbar-start` (filters) scrolls sideways,
  Refresh + cog stay right; `container-type: inline-size` on `.dg-toolbar` lets Refresh drop its label under 640px.
  Cut-off edges fade partly (mask; user tried a shadow and went back to a fainter fade): `dg-more-start/end` set from
  scroll + ResizeObserver, strength `--dg-fade-strength` (0.6).
- Search (2026-12-04): `<dg-search>` (grid-search.ts), first in the toolbar. Live typing (debounced) + Enter keeps a
  keyword chip; all keywords AND; a keyword's words must all be in one column. Index per row/column: raw values
  (recursive), shown text (format/link/each/subtext), and dates in several written forms (Date, ISO, ms timestamps,
  s timestamps in date-named fields), so "jun 2026" finds a raw timestamp. Saves `{ keywords, text }` (text = debounced typed; old array form still read).
  Calendar button (`date-picker.ts`, own small calendar, not Clarity's datepicker) adds ISO keywords `2026-06-03` /
  `2026-06` (exact: "jun 3" would also hit "Jun 13"); chips show them as "Jun 3, 2026" / "Jun 2026". UX (user's call, after two tries): a click in the search box floats
  a round calendar *button* (`.dg-date-fab`, own overlay, no backdrop) under the box at the pointer's x (box origin
  + offsetX); typing/Escape/outside click hides it. The button opens the calendar in its place (focus trapped,
  backdrop). Keyboard: Alt+Down in the box. No calendar button inside the box any more.
  Header: ‹ [June ▾] [2026 ▾] ›: views days / months (3×4) / years (12, ‹ › page by 12); a year goes on to its
  months, a month to its days. Whole month = footer "All of June 2026" (next to Today).
  Demo: `updatedAt` (ms) shown via `format`, `dueDate` (ISO string).
- Toolbar filters register with the grid (`grid.toolbarFilters.register(key, destroyRef, onReset)` in ngOnInit, in
  `toolbar-filters.ts`). The registration gives `saved` (restored picks), `otherRows` (what the filter counts on, so
  counts follow the other filters) and `update(test, picks)` (all tests must pass → `shownItems`; picks saved as
  `toolbar: { pills, members, search }`; empty picks count as none). Reset all calls each `onReset`; destroy
  unregisters. A key used twice logs a dev-mode error. The grid shows "Showing X of Y" (`filterTotalLabel`)
  pinned at the right of the filter line (`.dg-toolbar-filters` wraps the scrolling row + total; user's choice), in a fixed-width slot (hidden sizer = label(total,
  total), tabular-nums) always shown (also N of N, user's choice) while `toolbarFilters.any()`: no shift.
  Each filter registers in ngOnInit (the grid's ngOnInit ran first and restored the picks) and its effect waits
  for that (`registration` signal). Not generic: Angular would infer T from `field` and fail.
- Team member filter (2026-12-04): `<dg-member-filter [fields]>` (member-filter.ts). Placed in the toolbar after the
  pills (my UX call; the original app had it bottom-left, but the footer holds selection and paging). Pill-shaped
  button → CDK overlay list (reuses `.dg-column-menu` panel look) with search, avatars, counts, checkboxes.
  Picks show in a separate **Selected** chips panel above the search; the list never reorders (user found
  picked-move-to-top confusing). Fields can
  be strings, `{name,email}` objects, arrays, dotted paths. Demo: `assignees` on Tasks, with Type + Status pills.
- Column options for content: `format`, `link`, `icon`, `subtext`, `each` (array → one line per entry), `tag` (pills), `empty`.
- Missing values (user's real data has tasks without a status, 2026-12-05): column `empty` (text, and a grey pill with
  `tag`; ContentCell `emptyView`; search finds the text) and pill group `empty` (`string | GridPillOption`: a new
  value = own pill, last; an existing value = those rows count as it). Demo: ~1 in 37 tasks has no status, both set
  to 'No status'.

## appfx-datagrid / Clarity 18 gotchas (learned from node_modules source)

- **No header slot.** appfx-datagrid's template is fixed: header cells only render `displayName`, which is why the cog
  lives in our own toolbar (it used to be moved into the last header by DOM; don't go back to that). The last header
  gets `dg-actions-column` (sticky) via `tagActionsHeader()` (clarity-dom.ts) on every mutation: Clarity *reuses* header cells when
  columns move, so non-last headers must be untagged. appfx puts the CDK drag preview *in the header row*
  (`previewContainer = 'parent'`), as the last cell: header queries must skip `.cdk-drag-preview` and
  `.cdk-drag-placeholder`.
- **Header (column) filter:** appfx's default matches `'' + item[field]`, so object/array values (Author, Assigned
  to) never matched ("[object Object]", user's bug, 2026-12-05). `toDefinition` sets `stringFilter` to
  `textMatches(fieldText(item, field, column), search)` from `shared/row-text.ts`, the same text the toolbar
  search indexes (raw values recursively, dates, shown text, `empty`); all typed words must match.
  The grid also applies the header filters itself (`columnFilteredItems`, bumped by `(columnFilterChange)`):
  `ToolbarFilters` takes those rows, so pill/member counts and "Showing X of Y" follow them (user's request).
  Clarity filters again on top (same result). Custom `filter` components can't be applied, so not counted.
- **Pinning is left-only**, so the right column uses CSS sticky. This works because `.datagrid-table` is a flex item
  with `min-width: auto` (rows are as wide as their content). Sticky cells need explicit hover and selected backgrounds.
- **Cell renderers** are created with `createComponent`, and `item`/`column` are assigned as plain properties (not signal
  inputs). `onChange()` only fires on later changes. Pass callbacks through `columnRendererConfig`.
- **Widths:** Clarity measures the header's `scrollWidth` and sets an inline `width` on the header and cells but keeps
  `flex: 1 1 auto`, so columns shrink unless you add `flex-shrink: 0`. Header titles must be `nowrap`, or they get
  measured too narrow.
- **Row alignment:** Clarity hands header widths to body cells *by position* at several moments (row creation,
  header changes, re-measure), and after drag + sort + reset those get out of step: rows drift from the header.
  Fixing individual paths didn't hold (fresh defs, rebuilding the grid: slow). What works: `alignCells()` copies
  each header cell's rendered width onto the body cells as inline `flex: 0 0 Wpx` on every DOM/style mutation
  (the MutationObserver watches `style` too; writes are guarded by `data-dg-flex` to avoid loops). A
  ResizeObserver on the host and header cells catches browser resizes: headers flex-grow without any mutation. Cells also
  have `min-width: 0` + `overflow: hidden`.
- **Reset:** reuses the definitions (fresh objects put Clarity out of step; rebuilding the whole grid took ~2s), restores
  `hidden`, `defaultSortOrder` (appfx's live sort) and `width` (appfx's dragged width), then calls appfx's private
  `rebuildColumnViews` (guarded, falls back to `resize()`): only that clears Clarity's remembered dragged widths.
- **Row colours (`rowColor`):** appfx's row template is fixed (no row class/style). Cells tint their row: `CellBase`
  sets `data-dg-row-color` on its `clr-dg-row` in `afterEveryRender` (not ngDoCheck: cells are created before
  Clarity projects them into the row, and OnPush skips later checks), so it follows in-place edits and reused rows.
  Only the `rowPainter` column's cells do it: the actions column, else the first visible ContentCell column. With
  `rowColor`, plain columns are rendered by ContentCell so there's always one (custom-renderer-only grids without
  row actions can't be tinted). data-grid.scss colours
  every `.datagrid-cell` (plus the sticky actions cell) via `--dg-row-<name>`; selected rows are left alone.
- **Loading:** appfx's `[loading]` (Clarity's spinner over the rows) only gets `loading && !items.length`.
  Otherwise the host gets `dg-loading`: a `::after` bar on the sticky `.datagrid-header`, dimmed
  non-clickable rows, spinning Refresh icon; reduced motion turns the animations off.
- **Font size:** the slider changes `--dg-font-size` live; on release (`fontSize` changes) an effect calls appfx's
  public `resize()` (Clarity clears the widths it set, keeps dragged ones, re-measures). Don't re-create the grid
  for it (that was the old way: ~2s and it closed the cog menu).
- **Theme (light/dark):** follows the app's top-level state (user's choice): the nearest Clarity `cds-theme`
  attribute above the grid (demo: on `<html>`, toggled in the shell). Light colours on `.dg-data-grid`; dark ones (soft
  charcoal) in `[cds-theme~='dark'] .dg-data-grid:not([cds-theme~='light']), .dg-data-grid[cds-theme~='dark']`.
  Not CSS `light-dark()`: Angular 22's baseline targets include browsers without it and esbuild doesn't lower it. The optional
  `theme` input sets `cds-theme` on the host to override one grid. Overlays (cog menu, row dropdown) render outside
  the host, so they copy the nearest `cds-theme` (`closest('[cds-theme]')`) when they open. No theme switch in the
  cog menu and nothing saved: the app owns it.
- **Reorder from the cog menu:** CDK `cdkDropList` on the menu list (handle-only, `cdkDragPreviewContainer="parent"`
  because the menu is in the overlay and a body-level preview would sit under it); ↑/↓ on the handle too, refocusing
  it after the move. `ColumnList.move()` sets a new `gridColumns` array (actions last) and the grid saves, like a header drag.
- **Hiding columns:** set `column.hidden` in place, then set a new array. `trackByColumnId` uses `uid`.
- **Reorder:** `(columnOrderChange)` returns the grid's own array. Rebinding it avoids a re-render, but a new array is
  needed to change the order.
- Clarity dropdowns and popovers render in the CDK overlay (no clipping). Clarity `.btn` hides overflow: don't give icon
  buttons `height: auto; line-height: 1`, or the icon gets clipped.
- **Public signals vs required inputs:** a parent can read `grid.columnState()` (via `#grid`) earlier in its template
  than the grid's own input bindings, i.e. before inputs are set. Anything a public signal reads must not be an
  `input.required` (NG0950), which is why `columns` defaults to `[]`.
- Register icons with `ClarityIcons.addIcons(...)` from `@clr/angular/icon`. Bind a changing `shape`/`direction` as inputs
  (`[shape]`), never `[attr.shape]`: ClrIcon doesn't see attribute changes and shows its animated "unknown" dots.
- **ResizeObserver callbacks never change layout directly:** defer to `requestAnimationFrame` (coalesced). Otherwise
  the browser fires "ResizeObserver loop completed with undelivered notifications", which Angular's global error
  listener shows as an ERROR (seen when picking a team member changed the toolbar's width).

## Tests

`npm test` = `ng test data-grid` (Vitest + jsdom via `@angular/build:unit-test`, buildTarget the ng-packagr build;
`projects/data-grid/tsconfig.spec.json`). Specs: `data-grid.spec.ts` (saving with a memory store; polyfills
ResizeObserver/matchMedia), `grid-storage.spec.ts`, `grid-search.spec.ts` (helpers exported, not public API),
`filter-pills.spec.ts` (fake DataGrid provider holding a real `ToolbarFilters`), `saved-settings.spec.ts`,
`toolbar-filters.spec.ts`, `column-list.spec.ts`. Important scenarios only (user's request). `npm run test:demo` for the demo.

## Environment

The Claude sandbox here has **no Node/npm**, and its headless Chrome is missing `libnspr4.so`, so it can't build, test
or take screenshots. Verify by reading library source and CSS in `node_modules`. The user runs `npm start` and shares
screenshots. Re-check this each session, since it may have changed.
