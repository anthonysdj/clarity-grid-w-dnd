# Project notes for Claude

## Goal

An Angular workspace (since 2026-12-03) with the reusable grid as an npm library and a demo app:

- `projects/data-grid/`: the library `@tontonton/clarity-grid-w-dnd`, published **public** on npm
  (`publishConfig.access: public`). Built with `@angular/build:ng-packagr` (`npm run build` → `dist/data-grid`).
  Public API in `src/public-api.ts`; code in `src/lib/`.
- Releases are done by the user only (bump version, tag `vX.Y.Z` on main → `.github/workflows/publish.yml`
  publishes with provenance via npm Trusted Publishing). Don't put publishing steps in the READMEs.
- `projects/demo/`: the demo app (`npm start`). It imports `@tontonton/clarity-grid-w-dnd`, mapped in the root
  `tsconfig.json` `paths` to the library **source**, so library edits show live.
- Prefix is `dg` (user's choice): `<dg-data-grid>`, classes `dg-…`, CSS variables `--dg-…`, cell selectors
  `dg-row-actions` / `dg-content-cell`. The grid's CSS is in `projects/data-grid/src/lib/data-grid.scss` with `ViewEncapsulation.None`,
  scoped to the host's `dg-data-grid` class and the overlay menu's `dg-column-menu` class.
- Keep the public API small: adopters shouldn't need to know about appfx `ColumnDefinition`s.

## What's built (agreed with the user)

- Header and footer stay fixed; only the rows scroll. The grid has a bounded height
  (`layoutModel.stretchToParentHeight`, and the page fills the viewport). The wrappers don't scroll; only `.datagrid` does.
- The footer "Manage Columns" button is turned off (`footerModel.hideColumnToggle`). It's replaced by a **cog** in the
  header of a last **actions** column, which opens a CDK-overlay show/hide menu (with "Select all"; you can't hide the last visible column).
- The actions column sticks to the right (`position: sticky; right: 0`) and always stays last on reorder. Each row
  has an **Actions** button menu (View/Edit/Delete; label from `rowActionsLabel`) built from the `rowActions` input and reported through `(rowAction)`. In the demo, View/Edit are placeholders.
- Columns don't shrink, so a narrow grid scrolls sideways. Header labels don't wrap. Max column width is
  `--dg-column-max-width` (20rem), and longer cell text wraps (`overflow-wrap: anywhere`).
- Column order is saved in localStorage under the `storageKey` input (demo: `employee-grid-column-order`). Hidden columns are **not** saved.

- Look: Airtable-like (user's request): thin lines on every cell, pale grey header, 13px cells, compact rows,
  soft blue hover/selection, square corners. Theme variables at the top of `data-grid.scss`. All text sizes and row
  height derive from `--dg-cell-size` (base 13px, or the font-size slider's inline value).
- Column options for content: `format`, `link`, `icon`, `subtext`, `each` (array → one line per entry), `tag` (pills).

## appfx-datagrid / Clarity 18 gotchas (learned from node_modules source)

- **No header slot.** appfx-datagrid's template is fixed: header cells only render `displayName`. The cog is rendered
  in the grid's own template and **moved into the last header `clr-dg-column` by DOM** (`placeGridSettings()` plus a
  MutationObserver, because header cells get re-created). Header cells are also *reused* when columns move, so a
  column briefly dropped last keeps the `dg-actions-column` class unless it's removed from non-last headers.
  appfx puts the CDK drag preview *in the header row* (`previewContainer = 'parent'`), as the last cell: header queries
  must skip `.cdk-drag-preview` and `.cdk-drag-placeholder`, or the preview gets the cog. The cog wrapper must stop `mousedown`/`touchstart` and
  Space/Enter `keydown` from bubbling, or the header's cdkDrag or keyboard grab will start moving the column.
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
- **Row colours (`rowColor`):** appfx's row template is fixed (no row class/style). The actions cell
  (`RowActionsCell`, in every row) sets `data-dg-row-color` on its `clr-dg-row` in `afterEveryRender` (not ngDoCheck:
  the cell is created before Clarity projects it into the row, and OnPush skips later checks), so it follows
  in-place edits and reused rows; `rowColor` therefore also turns the actions column on. data-grid.scss colours
  every `.datagrid-cell` (plus the sticky actions cell) via `--dg-row-<name>`; selected rows are left alone.
- **Loading:** appfx's `[loading]` (Clarity's spinner over the rows) only gets `loading && !items.length`.
  Otherwise the host gets `dg-loading`: a `::after` bar on the sticky `.datagrid-header`, dimmed
  non-clickable rows, spinning Refresh icon; reduced motion turns the animations off.
- **Font size:** the slider changes `--dg-font-size` live; on release (`fontSize` changes) an effect calls appfx's
  public `resize()` (Clarity clears the widths it set, keeps dragged ones, re-measures). Don't re-create the grid
  for it (that was the old way: ~2s and it closed the cog menu).
- **Hiding columns:** set `column.hidden` in place, then set a new array. `trackByColumnId` uses `uid`.
- **Reorder:** `(columnOrderChange)` returns the grid's own array. Rebinding it avoids a re-render, but a new array is
  needed to change the order.
- Clarity dropdowns and popovers render in the CDK overlay (no clipping). Clarity `.btn` hides overflow: don't give icon
  buttons `height: auto; line-height: 1`, or the icon gets clipped.
- **Public signals vs required inputs:** a parent can read `grid.columnState()` (via `#grid`) earlier in its template
  than the grid's own input bindings, i.e. before inputs are set. Anything a public signal reads must not be an
  `input.required` (NG0950), which is why `columns` defaults to `[]`.
- Register icons with `ClarityIcons.addIcons(...)` from `@clr/angular/icon`.

## Environment

The Claude sandbox here has **no Node/npm**, and its headless Chrome is missing `libnspr4.so`, so it can't build, test
or take screenshots. Verify by reading library source and CSS in `node_modules`. The user runs `npm start` and shares
screenshots. Re-check this each session, since it may have changed.
