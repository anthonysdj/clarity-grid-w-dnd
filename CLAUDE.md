# Project notes for Claude

## Goal

An Angular workspace (since 2026-12-03) with the reusable grid as an npm library and a demo app:

- `projects/data-grid/`: the library `@tontonton/clarity-grid-w-dnd`, published **public** on npm
  (`publishConfig.access: public`). Built with `@angular/build:library` (since 2026-12-08, not ng-packagr; `npm run build` → `dist/data-grid`).
  Public API in `src/public-api.ts`; code in `src/lib/`, by folder (2026-12-05, user's request): `grid/` (the
  component, template, styles, types, cells, column-list, grid-keyboard, clarity-dom), `settings/` (grid-storage, grid-settings, saved-settings, saved-views),
  `toolbar/` (toolbar directive, toolbar-filters, search, date picker, pills, member filter), `shared/` (row-text.ts: searchable text of a row field, for the search and header filters; paths.ts:
  `valueAt`/`valuesAt` read dotted paths, stepping through arrays, for all three filters; `GridPath<T>` public type
  to check them, used by `GridPillFilter<T>.field`; member/search `fields` inputs stay `string[]`: the app types its
  arrays with `GridPath<T>[]`), `data/` (paged-items.ts, below). Specs sit next to their files.
- Releases are done by the user only (bump version, tag `vX.Y.Z` on main → `.github/workflows/publish.yml`
  publishes with provenance via npm Trusted Publishing). Don't put publishing steps in the READMEs.
- Supply chain (2026-12-12, user's request): `publish.yml` is two jobs: `build` (npm ci, `npm audit signatures`,
  test, build, `npm pack`, uploads the tarball; no `id-token`) and `publish` (`id-token: write`, `npm` environment,
  installs nothing: pinned npm 11.21.3, publishes the downloaded tarball with `--provenance --ignore-scripts`).
  No npm cache in releases. Actions pinned to commit SHAs (`# vX.Y.Z` comments) in both workflows,
  `persist-credentials: false`. `.github/dependabot.yml` (npm + actions, weekly, 5-day cooldown), `SECURITY.md`
  (private vulnerability reporting). Settings the user does by hand: npm "disallow tokens", environment
  reviewers, rulesets for `main` and `v*` tags.
- `projects/demo/`: the demo app (`npm start`). Main tab: **Tasks** (`task-data.ts`, 1,000 seeded test tasks, the
  user's real domain: type test-element/test-instance, status Completed/In Progress/Not Started). The Examples tab
  still uses `employee-data.ts` (contact samples). It imports `@tontonton/clarity-grid-w-dnd`, mapped in the root
  `tsconfig.json` `paths` to the library **source**, so library edits show live.
- Prefix is `dg` (user's choice): `<dg-data-grid>`, classes `dg-…`, CSS variables `--dg-…`, cell selectors
  `dg-row-actions` / `dg-content-cell`. The grid's CSS is in `projects/data-grid/src/lib/grid/data-grid.scss` with `ViewEncapsulation.None`,
  scoped to the host's `dg-data-grid` class and the overlay menu's `dg-column-menu` class.
- Second refactor (2026-12-17, from an architecture review; uses the same "each module has a spec" rule, which
  `clarity-dom.ts` alone doesn't meet):
  - `settings/grid-settings.ts` (`GridSettings`): the one place that decides which entry is in use (plain or view),
    what counts as a change, auto or manual, and when stored settings come back. The grid calls
    `settings.changed()` after any change and implements `current` / `asShown` / `show`. `SavedSettings` and
    `SavedViews` only read and write entries. The app's starting `extraState` and `pinned` (taken in ngOnInit) are part
    of the defaults: an entry without them means "the starting value", a cleared one is stored as `extra: null` /
    `pinned: []`. Key, prefix or `saveAs` changed at run time: an effect shows the new entry's settings, and until
    then nothing is stored (bug: the old key's pins and `extraState` were written into the new key's entry).
    Showing settings never writes. Known: a starting `[(fontSize)]` or app-set toolbar picks aren't starting
    values (Discard or a key change clears them); a saved pill no longer in `options` is cleaned up with a write.
  - `ColumnList.restore()` and `clearFilters()` include the header rebuild (private `rebuildViews()`): don't call
    `remeasureColumns` from the grid. Several changes before a render make one rebuild, with the last one's sort.
    `sortChanges` / `columnFilterChanges` stay in the grid, bumped only by appfx's events: signals in
    `ColumnList` would only move the counters. Showing a *sorted* column again (`setVisible` / `showAll`) rebuilds
    too (its new header turned ascending into descending, saved); an unsorted one doesn't.
  - `grid/grid-keyboard.ts` (`followGridPattern(host)` → `{ keepOneTabStop, undo }`): pointer or keyboard focus, the one
    Tab stop, moving between and into cells. `maintainClarityHeaders` calls `keepOneTabStop` on every header pass.
    It relies on Clarity's `KeyNavigationGridController`: on an appfx/Clarity upgrade check it *and*
    `clarity-dom.ts`. Its spec runs on a hand-written ARIA grid. Fixed (2026-12-18): after F2 + Escape (or Tab out and
    back), an arrow at the grid's edge focused the control, not the cell: `inside` stayed set. Now any focus on a
    cell itself clears `inside` (`onFocusIn`).
  - `shared/dialog-panel.ts` (`<dg-panel>`, internal): the cog menu, views, team members and calendar. Position,
    theme, Escape/backdrop, focus trap, focus in (`cdkFocusInitial`, a task after the render: NVDA, as in the row
    menu) and back (what had it, else `origin`). Content in an `<ng-template>`: it exists only while open. An opener
    that disappears must hand the focus on *before* opening (`openCalendar` focuses the search box; a click
    outside used to lose it). Not on it, on purpose: the row menu, Clarity's dropdowns, the floating calendar button.
    `nearestTheme()` (`shared/theme.ts`) is the one `cds-theme` lookup.
- Keep the public API small: adopters shouldn't need to know about appfx `ColumnDefinition`s.
- Library modules (refactor of 2026-12-05, user's request "do all of them" after an architecture review):
  `data-grid.ts` is the component and wiring only. Behind it: `saved-settings.ts` (`SavedSettings`: read/write the
  entry, legacy font-size entry; `sameSettings` compares *by meaning*: key order and empty parts don't count;
  `settingsOf` and `applySettings` are
  the one definition of the stored shape), `toolbar-filters.ts` (`ToolbarFilters`: filter registration, row tests,
  picks, Reset all), `column-list.ts` (`ColumnList`: the only way the column definitions change), `clarity-dom.ts`
  (everything depending on appfx/Clarity DOM or private fields: header fixes, row alignment, pager, rebuild,
  toolbar layout; the checklist for an appfx/Clarity upgrade, with `grid-keyboard.ts`).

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
- `saveMode` (user's request): `'auto'` (default) or `'manual'` (demo Tasks). Every change calls
  `settings.changed()` (`GridSettings`), which in manual only sets `unsavedChanges`;
  the toolbar **Save** button (only with manual + storageKey) and public `save()` write it.
- Save as (user's request, 2026-12-15): `saveAs` input (default off: saving as before; demo Features checkbox, off
  for the e2e tests). Named settings, "views" on screen. `settings/saved-views.ts` (`SavedViews`): entry
  `<key>-views` `{ version, active, views: [{ name, settings }] }` beside the untouched plain entry, which shows as
  "My settings" until the first write; every write re-reads the entry (other tabs). `active: null` = Default (the
  app's settings, not savable). `grid/view-menu.ts` (`ViewMenu`): picker + one panel (list / name / rename / delete
  / unsaved question); it only asks, the grid acts on its outputs. Always saves by button, whatever `saveMode`.
  Save on Default asks for a name; picking another view with unsaved changes asks Save / Discard / Cancel (nothing
  could undo it). Default has the app's starting `extraState` and pins (`GridSettings`).
- Reset all (user's request, 2026-12-04): `reset()` = columns (`ColumnList.restore`) + font size + toolbar
  filters + page size + page; keeps `extraState`. `resetColumns()` stays public (columns only).
- UX pass (2026-12-05, user's "do them all" after my review): one `applyState(state | null)` puts settings on
  columns, font size and toolbar filters (`ToolbarFilters.apply(picks)`: each filter's `onReset(picks)` now
  takes picks back, `undefined` = clear). Used by Reset all (null) and **Discard** (manual mode, next to Save, grey link: stored settings + `extra`).
  No Undo and no confirm for Reset all (both tried and removed).
  **Clear filters** (`clearFilters()`, public) next to the total while `filtersActive()`: toolbar filters +
  header filters (`ColumnList.clearFilters(uid?)`, header rebuild included: appfx's filter input reads its
  text only when created). Header filters in use show as chips in the filter row (`activeColumnFilters`), and
  count toward showing the total and the toolbar. No-match message (`noMatches()`, host `dg-no-matches`) over
  the rows inside `.dg-body`, hiding Clarity's placeholder. Bulk actions (replaced a "N selected · Delete ·
  Clear selection" bar, user's request): `bulkActions: GridBulkAction<T>[]` (`{ label, run?(items), icon?, id?,
  separatorBefore?, disabled?(items) }`), `bulkActionsLabel`, `(bulkAction)` `{ action, items }`; toolbar button
  "Bulk actions [N] ▾" (Clarity dropdown, theme copied), disabled with nothing selected, needs `selection`. Last
  entry, after a divider, always: "Clear selection" (`clearSelectionLabel`; footer's Deselect all stays). Pills with count 0 get `dg-pill-none` (dimmed).
  `compactRowActions`: ⋯ icon button, actions column 72px. Demo: short intro + "How to use" details, column
  order moved into the server panel, bulk actions (Mark as read, Delete), loading note overlays the nav's bottom edge.
- UI checklist pass (2026-12-05, "do all"): colour variables in one rule for `.dg-data-grid, .dg-column-menu,
  .dg-date-fab` (light) and the dark selector list (same pattern per root), plus `--dg-surface` (panels) and
  `--dg-on-accent`; overlays use them, no hex of their own (apps override on all three). Overlay text:
  `--dg-menu-size` 13px / `--dg-menu-small-size` 12px (the slider doesn't reach overlays). Zero-count pills:
  paler background + muted text (not opacity: contrast). `dg-hit-area` mixin: invisible 24px target on small ×
  buttons. Empty states: `emptyState()` 'no-rows' (`noRowsLabel`, not while loading) / 'no-matches'; host
  `dg-empty`. Labels: cog footer "Reset to defaults", member panel "Clear selected". 150ms fade-in on Clear
  filters, chips, selection bar, empty message. Demo: `ServerGridStorage.failed` → shell note with Reload.
- Virtual scrolling (user's request, 2026-12-05, for big tables): `virtualScroll` input (set once). appfx only
  virtual-scrolls in its server-driven mode, where Clarity neither sorts nor filters: the grid binds
  `serverDrivenDatagrid` + `virtualScrolling` + `dataRange` = `virtualRange()` (shown rows, all filters incl.
  header ones, sorted by `sortRows` in `shared/sort-rows.ts`: comparator or field, natural, empty last;
  re-run via `sortChanges`, bumped a microtask after `(columnSortOrderChange)`), `pageSize` 0 (no pager),
  `totalItems`. appfx hard-codes row height 25px: `fitVirtualRows` (clarity-dom.ts) sets Clarity's
  `clrDatagrid.virtualScroll.itemSize` to the tallest of the first drawn rows (not the first: it lacks the 1px top border). Every row equally tall (user's request: one-line
  rows lost subtitles): `virtualLines()` counts the most lines any row needs over all rows (`contentLines` in
  cells.ts: pills 1 / links or `each` entries / text, + subtext; cap 10), host `--dg-virtual-lines`; `.dg-virtual`
  CSS gives `dg-content-cell` that height, each line nowrap + ellipsis, undoes appfx's 16px `fixed-cell-height`.
  Rows scroll in their own box (`.datagrid-content-virtual`); Clarity ends the header with a 16px scrollbar
  stand-in (`.datagrid-row-sticky-scroll`): with overlay scrollbars the sticky Actions header sat 16px left of
  its cells (user's bug). `fitScrollbarSpacer` (clarity-dom.ts) sizes it to the real scrollbar and sets
  `--dg-virtual-scrollbar` on the host: the header box spans the rows' scrollbar, so the sticky Actions header
  gets `right: var(--dg-virtual-scrollbar)` (with real 15px scrollbars it sat 15px right of its cells). No header-filter delay in this mode. Demo: **Virtual scrolling** tab (`virtual-demo.ts`, route `virtual`,
  50,000 tasks, search + status pills; replaced Tasks `?virtual`). Two traps (found with Playwright, 2026-12-05):
  appfx renders as soon as it gets `gridItems`, and Angular sets inputs in template order, so `[virtualScrolling]`
  / `[serverDrivenDatagrid]` / `[dataRange]` come *before* `[gridItems]`, which is `noRows` in virtual mode
  (else every row was built through the paged template first: 50,000 crashed the tab). And picking All made
  Clarity draw every row paged before the grid switched: `interceptAllRowsPick` (clarity-dom.ts) catches that
  `change` in capture phase when All goes virtual and sets the page size itself.
  Column resize line: Clarity's dotted line lives in the header cell, and the virtual header box clips
  (`overflow: auto hidden`), so it ended at the header (user's bug). `mirrorResizeLine` (clarity-dom.ts) draws a
  copy (`.dg-resize-line`, absolute in the host, which is `position: relative`) following Clarity's line by a
  MutationObserver while virtual. Not `position: fixed` on Clarity's line: `.datagrid-table-wrapper` has
  `container-type`, so the header still clipped it.
  `alignCells` skips rows already aligned to the current header widths (WeakMap per row: widths + first/last cell).
- "All" page size (user's request, 2026-12-05): `showAllOption` + `showAllLabel`. Picking All switches to virtual
  mode live (`virtualMode()` = `virtualScroll() || (showAllOption && currentPageSize === ALL_ROWS)`, at any
  table size: user's choice, 2026-12-05, after a 1,000-row cutoff; user found All slow when a filter widened:
  Clarity builds every returning row). The pager stays (pageSize ALL_ROWS) so
  a page size switches back; ClrDatagridItems smartens Clarity's Items up again when re-created.
  Clarity's page size select only takes numbers and prints `{{ option }}`, so the grid appends `ALL_ROWS`
  (1e9, clarity-dom.ts) and `labelAllRowsOption` renames that option's text in `maintainClarityHeaders`'s
  mutation pass. Demo Tasks has it on.
- Paging is *not* saved (user's choice, 2026-12-05; it briefly was). The grid still follows Clarity's pager
  (`datagrid.clrDatagridPagination.page.change/sizeChange`, after first render; appfx's `pageSizeChange` only
  echoes its input) into `currentPageSize`/`currentPage`, so Reset all can put them back (`[pageSize]` binds
  `currentPageSize`).
- Saving: appfx keeps width/sort/filter on the column definitions; `(columnResize|SortOrderChange|FilterChange)`
  → `scheduleSave()` in a microtask (appfx emits the sort *before* updating `defaultSortOrder`).
  `GridSettings.changed()` writes only on a real change (user's bug: it saved during load): skips when the settings mean the
  same as the stored entry, or when nothing is stored and they're the defaults. (A text compare once flagged
  "Unsaved changes" on load because the filters re-reported their picks in another key order.) Restoring sets
  those fields in `applySettings()` before the first render. `gridColumns` reads storage only the first time (a key
  change goes through `GridSettings`); when `columns`/`rowColor`/`rowActions` change it keeps the user's current (unsaved) state, but only if the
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
- Feature toggles (user's request, 2026-12-12): `resizableColumns` (host `dg-no-resize` hides Clarity's
  `.datagrid-column-handle`) and `fontSizeControl` (hides the cog's slider), both default on; when off, that part
  (`widths` / `fontSize`) is neither restored nor saved (`unusedSettings` in the grid, `unused` in `GridSettings`).
  `verticalBorders` (default on; host `dg-no-vertical-borders`): lines between body cells made transparent, not
  removed, so widths and row alignment don't change. The header always keeps its lines (user's choice: they
  guide reordering and resizing).
  Column `filterable` (user's request, split from `sortable`): appfx shows the header filter whenever
  `sortAndFilterByField` is set, so `toDefinition` sets it only for both; sort alone = `sortComparator`
  (`keepOrder`; `sortRows` falls back to `column.field`), filter alone = `stringFilter`. `applySettings` restores
  a saved sort/filter only on a column that still has one.
  `<dg-search [datePicker]>` already existed (now takes `datePicker="false"` too). Demo Tasks (user's request:
  "all toggleable features"): a folded **Features** panel above the grid, every on/off feature as a checkbox in
  groups Grid / Rows / Toolbar (`FEATURES` in tasks-demo.ts, `needs` = greyed out while its parent is off), saved in
  localStorage `demo-tasks-features` (demo only, not the package; default all on except virtual scrolling, i.e. the
  old Tasks setup, which the e2e tests rely on). Virtual scrolling re-creates the grid (one-entry `@for` keyed on
  it), so the column order panel reads the grid through `viewChild`.
  Type and Status pills are separate switches (`pillFilters` computed). FilterPills only filters by groups
  in `filters` now: a group taken out keeps its picks (back when re-added) but doesn't filter unseen.
- Right-click row menu (user's request, 2026-12-12): `rowContextMenu` (default off, needs `rowActions`; demo
  Features checkbox, on). `grid/row-menu.ts` (`RowMenu`, `<dg-row-menu>` inside `.dg-body`): the same entries
  as the row's Actions menu in a CDK overlay anchored at the pointer (a `{x, y}` origin; flips at screen edges),
  title + `aria-label` from `rowLabel`, row gets `dg-context-row` (hover colour + accent outline) while open.
  Item lookup: `RowActionsCell` writes `rowItems` (WeakMap row element → item) after every render (rows are
  reused). Keyboard: Menu key / Shift+F10 in a row (keydown handled; a contextmenu event within 500 ms after is
  ignored), arrows/Home/End, Escape/Tab close and refocus the cell. Closes on any scroll (document, capture).
  Browser menu kept for links, form fields, text selected in the row, Shift+right-click (Firefox's convention;
  Ctrl would break Mac ctrl-click). appfx's own row `(contextmenu)` (`onContextMenu`) always prevents the browser
  menu and, with `selection`, *replaces the selection* with the clicked row: with the menu on, the grid catches
  row right-clicks in capture phase on the host (`catchRowMenuEvents`) and stops them; off, appfx is untouched.
- Pinned rows (user's request, 2026-12-12; trigger picked from a list: a pin icon on the row, not a menu entry,
  bulk action or a pin following the cursor): `pinnable` + `[(pinned)]` (ids, needs `trackBy`; dev error
  without), `pinLabel`/`unpinLabel`. A normal first column (`PIN_ID`, 36px, `PinCell` in cells.ts), not
  appfx's left pinning (our alignment fixes were never tried with its pinned container): `ColumnList` keeps it
  first like actions last, out of `managed` (cog menu, saved order). Sticky left (user's bug: it scrolled
  away sideways) at `--dg-row-controls-width`, measured by `fitPinColumn` (clarity-dom.ts) from Clarity's
  sticky checkbox cells, header (`--dg-header-controls-width`) and rows apart, like Clarity (which sets its own
  `--clr-datagrid-row-controls-width` only with appfx-pinned columns; the header is a `.datagrid-row-master`
  too, so rows are found as `clr-dg-row .datagrid-row-master`); opaque backgrounds shared with the Actions cell rules. Header (`tagPinHeader`, `dg-pin-column`):
  label visually hidden, a pin icon drawn by CSS (the header's own `::after`, absolutely centred: Clarity's
  inner flex box isn't full width, user's report; masked with `--dg-pin-icon`, data URLs built from Clarity's
  `pinIcon` in data-grid.ts; solid accent `--dg-pin-icon-solid` while host `dg-has-pins`). Scrolled sideways,
  host `dg-scrolled-x` (`trackRowsScroll`, capture-phase scroll on `.datagrid` / `.datagrid-content-virtual`)
  gives the pin column `--dg-pin-shadow` so cells slide under it instead of looking cut (user asked for
  something better than the hard edge): appfx headers hold only text, and `cds-icon` is an
  Angular component, so it can't be added through the DOM. Button opacity 0 until row hover/focus, solid accent when pinned, 0.5 on
  touch. `PinCell` sets `data-dg-pinned` on its row; a doubled inset shadow (not a border: equal row heights)
  marks the first unpinned row. `sortedItems` puts pinned rows first, each part in the sort (page 1 only;
  filters still apply). Saved as `pinned` in the entry (`GridExtras.pinned`), left out (`unusedSettings`)
  when off; Reset all keeps them (not in `canReset`), Discard restores them. Deleted rows (2026-12-21): a pin whose
  row isn't in `items` stays, since the user's server sends 1,000 rows per request (missing may mean not loaded).
  With `allItemsLoaded` (app's word, default off; ignored while `loading` or without items) the next save drops it
  from the entry and `pinned`; `GridSettings` leaves such pins out of comparisons (`withoutGonePins`), so a deleted
  row alone is never a change. Host `dg-has-pins` only while a pinned row is in `items`. Demo: Features "Pin rows to the
  top", off by default because the e2e tests read some cells by position.
- `pagedItems()` (user's request, 2026-12-21; the user's server gives 1,000 rows per request): `data/paged-items.ts`,
  a helper beside the grid, which still fetches nothing. Pages in order, one at a time, so no gaps: a page that isn't
  full is the end (`allLoaded` → `[allItemsLoaded]`). `loadMore` / `loadAll` / `stop` / `refresh`, `background` (the
  toggle). A refresh or cached rows (`cacheKey`, `PagedItemsCache`: memory only, a root service so SSR users don't share
  it) are replaced only once as many pages are in again; stopped or failed, the old rows stay as `stale` and
  `allLoaded` false. IndexedDB, ETag and `updatedSince` were discussed, not built. Demo Tasks: `GET /api/tasks` on the
  mock server (4,400 tasks, `task-data.ts` imported as is by Node; the first 1,000 are what the e2e tests count
  on), Features "Load more / Load all buttons" (default on) and
  "Always load all tasks" and "Load all tasks in one request" (`pageSize` `Infinity`, no strip unless it failed; both
  default off). The buttons are part of the grid (user's request): `[pages]` →
  `grid/load-bar.ts` (`LoadBar`), a strip under the footer, so also in virtual mode; Load all / Stop is one button.
  Centred, Load more as the main (outline) button; a loading bar along the strip's top, not the header's (that
  one means the rows are being replaced).
- Back to top (user's request, 2026-12-12): `scrollTopButton` (default on; demo Features checkbox) +
  `scrollTopLabel`. A pill centred over the bottom of the rows (`.dg-scroll-top` in `.dg-body`), placed above
  the footer and sideways scrollbar (measured when it appears), shown past 300px. `trackRowsScroll`
  (clarity-dom.ts, capture-phase scroll on `.datagrid` / `.datagrid-content-virtual`) reports it and also sets
  `dg-scrolled-x`. Smooth unless over 4000px or reduced motion; from the keyboard, focus goes to the first cell.
- Cell focus outline (user's report: a blue box after clicking the pin): Clarity focuses a cell on every
  mousedown in it and outlines `.datagrid-cell:focus`; the grid hides it while host `dg-pointer-focus` (set on
  pointerdown, cleared on keydown: `followGridPattern`, grid-keyboard.ts). Not `:not(:focus-visible)`: Chromium counts
  Clarity's script focus after a click as visible (the e2e test caught it).
  Pinning from the keyboard puts focus back on the pin button after the row moves (`PinCell.toggle`, `detail` 0).
- Accessibility pass (user's request, 2026-12-13, after a WCAG 2.1 AA audit, "fix all of it"): light
  `--dg-accent` #1a60d0 (was #2d7ff9, 3.8:1: links, badge, calendar pick; now 4.5:1+ on every row background,
  tints and selected-hover included). `ariaLabel` input → Clarity's `[role="grid"]` (afterEveryRender, guarded;
  appfx has no input). CDK `LiveAnnouncer` for changes: pin/unpin ("X pinned to the top"), a cog-menu arrow-key
  move ("Name moved to position 2 of 3"), the empty message (not on first render), "Unsaved changes", "Settings
  saved"; `role="status"` removed from the empty message and the unsaved note (added with their text: often
  not read; "Showing X of Y" keeps its own, always in the page). Pin button: one name (`pinLabel`) +
  `aria-pressed`, the tooltip still flips. Pins at opacity 0.8 (3:1) on touch and while the keyboard is in the
  rows (`:not(.dg-pointer-focus) .datagrid:focus-within`). Back to top: host `dg-scroll-top-shown` adds
  `scroll-padding-bottom` + paged `.datagrid-table` bottom padding (48px). Search hint mentions Alt+Down only
  with `datePicker`, plus `aria-keyshortcuts`. Clarity's column resize handle already takes ←/→. Demo: every
  grid named, Delete announced (app's job: the grid doesn't know). README "Accessibility" section.
- Keyboard = WAI-ARIA grid pattern (user's choice, 2026-12-13, after trying "Tab along each row": checkboxes
  made tabbable; and before that our controls `tabindex="-1"` alone, which left multi-link cells unreachable).
  `keepOneTabStop` (grid-keyboard.ts, run by the header pass): every control in a cell or header `tabindex="-1"` (Clarity
  does it only for its own row controls; its sort/filter/resize buttons were Tab stops), resize handles get
  Clarity's `drag-handle` class (its grid navigation then leaves ←/→ to the handle). Clarity's scroll boxes
  (`.datagrid`, `.datagrid-content-virtual`, `.datagrid-header`) get `tabindex="-1"`: Chrome makes a scroller with
  nothing tabbable inside a Tab stop, so the 2nd Tab landed on the rows' box, no ring, Space scrolled (user's report). `followGridPattern`: keyboard focus stays on
  *cells* (user's NVDA test, 2026-12-13: on a checkbox/button/link NVDA stays in browse mode and arrows read
  letters; on a gridcell it switches to focus mode). Clarity's arrows focus a cell's first control: moved back to
  the cell; a control focused from the keyboard otherwise too (not by pointer: `dg-pointer-focus`). One-control
  cell: Space/Enter flips a checkbox or pin (focus stays), Enter follows a link / opens Actions. Header: Enter sorts, focus stays (inside, on the
  sort button, NVDA's arrows read letters); F2 goes in. Inside a cell, NVDA users move with Tab (browse mode on a
  control takes the arrows). On the resize slider NVDA is in focus mode and keeps the first Escape (to leave
  focus mode; it lets Escape through at once only in menus): Enter and F2 also leave the handle. Enter (several
  controls) or F2 (any) goes in (`inside`), arrows/Tab between, Escape/F2 out, Tab past the ends leaves the grid.
  Moving focus back to the cell uses `preventScroll` (Clarity
  focuses in virtual mode without scrolling while its scroller brings the row in; our scroll could swap the row
  out: focus fell out of the grid arrowing down, user's report). Tried and dropped the same day: the control as Tab stop (NVDA browse mode), focus moved into the control by
  script (Clarity's `outline-style: auto` checkbox ring didn't show). `makeTabStop`: the focused cell is the
  roving stop however it got focus, and follows Clarity's resetKeyGrid (header pass); with no stop left (its row
  filtered out: Tab skipped the grid, user's report, 2026-12-15) the first header cell. Shift+Space selects the row. Header:
  Enter, then Enter on the title sorts. `describeRows` (afterEveryRender): `aria-selected` on rows (Clarity
  sets none), and paged `aria-rowcount` (shown rows + header) / `aria-rowindex` (Clarity does both only in
  virtual mode). Not done: Ctrl+A, aria-colcount (hidden columns are out of the grid).
  Follow-up (user's "do it", 2026-12-13, after asking for the official basis of each finding): checkbox names
  via `selectName` (row config of PinCell + RowActionsCell, `aria-label` on Clarity's input: appfx names it after
  `item[first visible column.field]`, which with pins was the pin column's '' → "Select"; W3C APG naming
  guidance, not a strict WCAG fail). Announced (WCAG 4.1.3): Loading/Loaded, page change (`pageText`), "N
  selected". Not sort (APG's sortable table only moves `aria-sort`, which Clarity sets). No dev warning
  without `ariaLabel` (user skipped it). Header names (`nameHeaderControls`, header pass): filter button
  "<Column> filter" (Clarity lowercases it and sets it once in ngAfterViewInit, wrong after a reorder: header
  cells are reused), resize handle `role="slider"` "<Column> width",
  value = width px, min 96 (Clarity's MIN_COLUMN_WIDTH) (Clarity: a button named the same for all; on a button
  NVDA stays in browse mode and ←/→ read text instead of resizing, user's test), select-all "Select all
  <ariaLabel>", and the header cell itself `aria-label` = its column (NVDA read "Title Resize Title Use left or
  right key…": name from content took in the handle and its description). Roles: Clarity already renders grid/rowgroup/row/columnheader/gridcell; don't add any. Demo: unread tasks say "Unread ·" in the title's subtext (WCAG 1.4.1).
  Cell links get a `:focus-visible` ring + underline. Column resize: Clarity's handle is a `cdkDrag` inside
  appfx's header `cdkDrag`, so the CDK adds it to appfx's header drop list (appfx's drop math relies on that:
  "index … start from 1": don't remove them). Dragged, it sorted the list and auto-scrolled the grid
  sideways, the header sliding away (user: "that header disappears"). `keepHeadersStillWhileResizing`
  (clarity-dom.ts) sets the list's `sortingDisabled` + `autoScrollDisabled` on pointerdown on a handle and
  restores them on pointerup (the list copies both onto the drag at `beforeStarted`).
- Toolbar spacing (user's report, 2026-12-13): one `--dg-toolbar-gap` (space-6) for the toolbar's parts and
  the buttons in `.dg-toolbar-actions`; the parts had space-3, so "Showing X of Y" sat closer to Refresh than
  Refresh to the cog. The cog's padding is cancelled by negative margins, so the gap is measured to its icon.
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
- **Sorting:** the grid sorts the rows itself in both modes (`sortedItems` → `[gridItems]` and virtual
  `dataRange`; `sortRows` in `shared/sort-rows.ts`: numbers/dates as numbers, text natural + case-insensitive,
  objects by cached row text, empty values last *both ways*, user's choice). Every sortable column gets
  `sortComparator = keepOrder(id)` (all equal: Clarity shows arrows, reports the sort, its stable sort keeps our
  order; one object per column id: Clarity tells the sorted column by its comparator, and a shared one made a
  click on another header only clear the sort). Why: Clarity's default compared raw values (objects/arrays like Assigned to stayed in row order,
  user's bug), and Clarity reverses everything for descending, empties too. An app's `options.sortComparator`
  is used by `sortRows` (and Clarity) instead. Third click = no sort (user's request, 2026-12-15): appfx turns
  that off by default, so the template binds `[disableUnsort]="false"`. Not announced: NVDA says "not sorted" from
  `aria-sort` itself (user's test; our "Sort cleared" was said on top of it and removed).
- **Narrow windows (appfx "zoom" mode):** under 1200px appfx adds `zoom2x` (under 576px `zoom4x`, from
  `ZoomLevelService` in @clr/addons/a11y), and its styles then set `clr-datagrid.flex-clr-datagrid` to
  `height: auto; flex: 1 0 auto` with !important: the grid grew to its rows and the footer went off screen
  (user's bug, 2026-12-05). data-grid.scss overrides it back (more specific, !important), for the class on
  `appfx-datagrid` or on `clr-datagrid`.
- **Filter speed (2026-12-05, user's request):** `RowTextCache` (row-text.ts) keeps each row's text
  (`text(item, field, column)`) and pill values (`valuesOf`) per row *object* (WeakMap), built lazily. The grid's
  `rowText` computed (internal, public for the toolbar filters) is new when `columns` change or on public
  `rowsChanged()` (rows changed in place); header filters (`stringFilter`, set in `toDefinition` with the
  cache), the search index, pills and member filter all read it, so a replaced row (`{ ...row }`) is the only
  one rebuilt. `textMatches` splits the search once (last search remembered); `dateTexts` remembers written
  dates (cap 5000, then cleared). Header filter recount waits 150 ms of no typing only over 5000 rows
  (`BIG_TABLE`); Clarity filters the rows at once anyway.
- **Pinning is left-only**, so the right column uses CSS sticky. This works because `.datagrid-table` is a flex item
  with `min-width: auto` (rows are as wide as their content). Sticky cells need explicit backgrounds for every row state Clarity colours: hover, selected, pressed (`:active`), detail pane open (a white pin cell on a pressed row was a user report).
- **Cell renderers** are created with `createComponent` inside appfx's `appfx-dg-cell-container`, so in CSS a
  renderer is a *descendant* of `clr-dg-cell`, never a child: `clr-dg-cell:has(dg-pin-cell)`, not `:has(> …)`
  (that never matched: the pin cells scrolled away while their header stuck, user's bug 2026-12-12). `item`/`column`
  are assigned as plain properties (not signal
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
  have `min-width: 0` + `overflow: hidden`. Those fixed widths must not size the table (`.datagrid-rows` has
  `contain: inline-size`, paged mode): they kept it 15px too wide once the rows' scrollbar appeared, since the rows
  came after the header (2026-12-21, browser test).
- **Reset:** reuses the definitions (fresh objects put Clarity out of step; rebuilding the whole grid took ~2s), restores
  `hidden`, `defaultSortOrder` (appfx's live sort) and `width` (appfx's dragged width), then calls appfx's private
  `rebuildColumnViews` (guarded, falls back to `resize()`): only that clears Clarity's remembered dragged widths.
- **Rebuilding headers while sorted** (found 2026-12-15): a new header bound to "ascending" calls Clarity's `sort(false)`,
  which *toggles* when Clarity already sorts by that comparator (Discard and clearing a header filter turned an
  ascending sort around): `remeasureColumns` first clears Clarity's private `_sort._comparator`. And a restored
  sort on another column is wiped by the old header's "unsorted" event: `ColumnList.rebuildViews` puts it back before that.
- **Row colours (`rowColor`):** appfx's row template is fixed (no row class/style). Cells tint their row: `CellBase`
  sets `data-dg-row-color` on its `clr-dg-row` in `afterEveryRender` (not ngDoCheck: cells are created before
  Clarity projects them into the row, and OnPush skips later checks), so it follows in-place edits and reused rows.
  Only the `rowPainter` column's cells do it: the actions column, else the first visible ContentCell column. With
  `rowColor`, plain columns are rendered by ContentCell so there's always one (custom-renderer-only grids without
  row actions can't be tinted). data-grid.scss colours
  every `.datagrid-cell` (plus the sticky actions cell) via `--dg-row-<name>`; selected rows are left alone.
- **Loading:** appfx's `[loading]` is not used (2026-12-21, user's screenshot: Clarity's spinner covers the whole
  table and sat on the header). With no rows yet: "Loading…" in the rows area (`emptyState()` 'loading',
  `loadingLabel`, 0.3s late so quick loads don't flash). Always while loading, the host gets `dg-loading`: a `::after` bar on the sticky `.datagrid-header`, dimmed
  non-clickable rows, spinning Refresh icon; reduced motion turns the animations off.
- **Font size:** the slider changes `--dg-font-size` live; on release (`fontSize` changes) an effect calls appfx's
  public `resize()` (Clarity clears the widths it set, keeps dragged ones, re-measures). Don't re-create the grid
  for it (that was the old way: ~2s and it closed the cog menu).
- **Theme (light/dark):** follows the app's top-level state (user's choice): the nearest Clarity `cds-theme`
  attribute above the grid (demo: on `<html>`, toggled in the shell). Light colours on `.dg-data-grid`; dark ones (soft
  charcoal) in `[cds-theme~='dark'] .dg-data-grid:not([cds-theme~='light']), .dg-data-grid[cds-theme~='dark']`.
  Not CSS `light-dark()`: Angular 22's baseline targets include browsers without it and esbuild doesn't lower it. The optional
  `theme` input sets `cds-theme` on the host to override one grid. Overlays (cog menu, row dropdown) render outside
  the host, so they copy the nearest `cds-theme` (`nearestTheme()`) when they open. No theme switch in the
  cog menu and nothing saved: the app owns it.
- **Reorder from the cog menu:** CDK `cdkDropList` on the menu list (handle-only, `cdkDragPreviewContainer="parent"`
  because the menu is in the overlay and a body-level preview would sit under it); ↑/↓ on the handle too, refocusing
  it after the move. `ColumnList.move()` sets a new `gridColumns` array (actions last) and the grid saves, like a header drag.
- **Hiding columns:** set `column.hidden` in place, then set a new array. `trackByColumnId` uses `uid`.
- **Reorder:** `(columnOrderChange)` returns the grid's own array. Rebinding it avoids a re-render, but a new array is
  needed to change the order.
- **All ↔ pages (user's bug, 2026-12-07: Reset lagged, then header drags broke):** appfx swaps the header drop
  list's container with virtual scrolling, but CDK looks up scroll containers only on the first drag, so the next
  drag threw halfway: `refreshHeaderDropList` (clarity-dom.ts) clears CDK's private flag after each switch. And
  `setPaging` gives Clarity's pager the page size *before* the rows render when leaving All (else every row was
  drawn first). Both in `data-grid.spec.ts`; CDK's crash shows there as an unhandled error, not a failed test.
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

`npm test` = `ng test data-grid` (Vitest + jsdom via `@angular/build:unit-test`, buildTarget the library build;
`projects/data-grid/tsconfig.spec.json`). Specs: `data-grid.spec.ts` (saving with a memory store), `grid-storage.spec.ts`, `grid-search.spec.ts` (helpers exported, not public API),
`filter-pills.spec.ts` (fake DataGrid provider holding a real `ToolbarFilters`), `saved-settings.spec.ts`,
`toolbar-filters.spec.ts`, `column-list.spec.ts`. Important scenarios only (user's request). Polyfills for jsdom
are in `projects/data-grid/test-setup.ts` (`setupFiles`). Helpers used by several specs are in
`projects/data-grid/test-helpers.ts` (memory store, buttons by name, key presses, waiting for the whole grid); a
spec's own `click` or wait stays there: they differ on purpose. Coverage (2026-12-08, user's request: higher, but only
meaningful tests; 67% → 96% of lines): `data-grid-ui.spec.ts` (cog menu, row/bulk actions, header sort and filter,
messages, tints), `grid-search-ui.spec.ts`, `date-picker.spec.ts` drive the DOM by accessible name; sizes,
scrolling and dragging stay in the browser tests. appfx's header filter box listens to `keyup`, not `input`.
`npm run test:coverage` runs in CI, whose `coverage-badge` job writes `coverage.json` to the `badges` branch for
the README badge. READMEs have only the CI and coverage badges (user's choice). `npm run test:demo` for the demo.

Browser tests (2026-12-05, user's request): `npm run e2e` = Playwright (`playwright.config.ts`, `e2e/grid.spec.ts`)
on the Tasks demo. Own servers, apart from the user's `npm start`: mock API :3100 (`MOCK_API_PORT`), demo
:4300 (`e2e/proxy.conf.json`); reusing :4200 made tests start from the user's hand-saved settings (user's
report: headed run failed). `beforeEach` empties the test API's `taskScreen` record (PUT `contextValue: '{}'`).
One worker. Real scrollbars (`ignoreDefaultArgs: ['--hide-scrollbars']`): headless hid them, and with them a bug. Covers sorting (all rows, people by name, empty
values last both ways, pages = All), All ↔ pages, virtual rows (equal heights, no gaps, scroll area fits every
row, subtitles, Actions header over its cells, columns aligned), small tables virtual too, pills/search
totals, saved sort after reload, narrow window footer. Helpers read cells by header label. Found: virtual row
height was measured on the first row, 1px shorter (no top border): the last 16 of 1,000 rows were out of reach.

Lint (2026-12-07, user's request: offline security + code quality scan): `npm run lint` = ESLint
(`eslint.config.mjs`; `.mjs` because `.ts` needs jiti) with typescript-eslint `recommendedTypeChecked`,
angular-eslint (templates + accessibility), sonarjs, security. `--max-warnings 0` (the security plugin only
warns); runs in CI. **User's rule: fix the code, don't turn rules off** or add disable comments. Only
`security/detect-object-injection` is off (flags every `x[y]`; all 30 hits harmless); one disable comment, in
`isAllowedHref` (cells.ts: drops tabs/newlines anywhere and leading control characters, as browsers do).
Traps from fixing lint: the search box is a `<label [for]>` (without `for` a click on a chip hits the first
chip's × button); `GridRowColor` is `GridTagColor` exported under a second name (don't copy the list);
`<dg-filter-pills [filters]>` takes `AnyPillFilter` (`GridPillFilter<Task>` isn't assignable to `<unknown>`).
For the next release's notes (type-only breaks): `GridRowAction`/`GridBulkAction` default to `unknown` rows, not
`any`; `DataGrid<T, Extra = unknown>`, so `extraState()` through `viewChild<DataGrid<T>>` is `unknown`.
The code is *not* Prettier-formatted (`h =>` without parens, lines to ~120) although `.prettierrc` exists: never
run `prettier --write` on whole files (it once reformatted two specs, ~170 lines of churn). Browser tests never wait a fixed time: wait for a sign the action worked, then `settled(page)` (`e2e/settled.ts`).
Team member filter: `member-filter.spec.ts` + a browser test. fallow (unused code, duplication) was run once by
hand, 94/100: not added (about half its "unused" findings were wrong). `asn1js`, `pkijs`, `@angular/animations`
are peer dependencies of `@clr/addons`. `asn1js`/`pkijs` are *not* in package.json any more (2026-12-12):
Dependabot's v4 bumps broke `npm ci` (ERESOLVE, addons asks `^3`); unlisted, npm installs the optional peers at
addons' own versions, and they follow addons. Don't add them back. `dependabot.yml` ignores TypeScript minors and
majors (Angular allows one TS minor; it moves with `ng update`).

## Environment

Since 2026-12-05 the Claude sandbox runs Node (v26, from Vite+ in `~/.local/share/vite-plus`; pnpm in
`~/.local/share/pnpm`): `.claude/settings.local.json` (not committed) lets the sandbox read those and reach
the npm registry and Playwright downloads. So `npm test`, `npm run build` and `npm run build:demo` run here.
A dev server started in the sandbox can't be reached from the user's browser (private network per command).
