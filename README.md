# data-grid workspace

[![CI](https://github.com/anthonysdj/clarity-grid-w-dnd/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/anthonysdj/clarity-grid-w-dnd/actions/workflows/ci.yml)
[![coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/anthonysdj/clarity-grid-w-dnd/badges/coverage.json)](https://github.com/anthonysdj/clarity-grid-w-dnd/actions/workflows/ci.yml)

An Angular workspace with two projects:

| Project | Where | What |
| --- | --- | --- |
| `data-grid` | `projects/data-grid/` | The library, published as `@tontonton/clarity-grid-w-dnd`. Its README is the package docs. |
| `demo` | `projects/demo/` | A demo app: a full task grid (test elements and instances), plus small samples with their code (Examples tab). |

## Run the demo

Requires Node `^22.22.3`, `^24.15.0` or `>=26` (Angular 22's requirement).

```bash
npm install
npm start
```

`npm start` runs the demo's dev server and a mock settings API (`server/mock-api.mjs`, plain Node, port 3000;
the dev server proxies `/api` to it). The grid settings are saved there, in memory: they survive page reloads
and are gone when you stop `npm start`. `npm run start:ui` runs the demo alone (settings then aren't saved), and
`npm run api` the mock API alone.

Each tab is a lazy route with its own settings record (context) on the mock API, loaded when you first open
it. `npm run start:slow` makes the mock API answer reads 1.5 s late, so you can watch it: switch tabs while one
is loading and both load at once (different contexts), and coming back is instant (loaded once).

Open http://localhost:4200. The demo imports `@tontonton/clarity-grid-w-dnd`, which `tsconfig.json` maps to the
library's source, so edits to the library show up live; no library build is needed for the demo.

## Build the library

```bash
npm run build    # → dist/data-grid
npm run watch    # rebuild on change
npm test         # the library's unit tests (Vitest, jsdom)
npm run test:coverage   # the same, with a coverage report
```

The tests (`*.spec.ts` next to each file in `projects/data-grid/src/lib/`) cover what matters most: saved settings (nothing written
while loading, auto and manual save, Reset all), reading saved entries, search matching (dates included) and
the filter pills' rules and counts.

## Where things are

| File | What it does |
| --- | --- |
| `projects/data-grid/src/public-api.ts` | What the package exports |
| `projects/data-grid/src/lib/grid/` | The `<dg-data-grid>` component (`data-grid.ts`, `.html`, `.scss`: all styles, unencapsulated, scoped to the `dg-data-grid` class), its types (`data-grid.types.ts`: `GridColumn`, `GridRowAction`, `mailto()` helpers), cell renderers (`cells.ts`), column changes (`column-list.ts`), the keyboard (`grid-keyboard.ts`) and the Clarity DOM workarounds (`clarity-dom.ts`) |
| `projects/data-grid/src/lib/settings/` | Saved settings: storage options and the saved format (`grid-storage.ts`), what to save and restore, and when (`grid-settings.ts`), the plain entry (`saved-settings.ts`) and the named views (`saved-views.ts`) |
| `projects/data-grid/src/lib/toolbar/` | The toolbar: `dgToolbar`, how filters connect to the grid (`toolbar-filters.ts`), search with its calendar, filter pills, team member filter |
| `projects/data-grid/src/lib/shared/` | Reading row values by dotted path, shared by the toolbar filters, the `GridPath<T>` type that checks paths, and the panel the dialogs open in (`dialog-panel.ts`) |
| `projects/data-grid/package.json` | Package name, version, entry point, peer dependencies (the build output is set in `angular.json`) |
| `projects/demo/src/app/app.ts`, `app.routes.ts` | Demo shell with two tabs, each a lazy route (`/tasks`, `/examples`) with its own settings context on the mock server |
| `projects/demo/src/app/demos/` | The task demo and the examples page |
| `server/mock-api.mjs`, `server/start.mjs` | The demo's mock settings API (in memory), and `npm start`, which runs it with the dev server |
| `projects/demo/src/app/task-data.ts` | The demo's tasks; the mock API imports it too (Node 22.18 or later runs it as is) and serves them by page |
| `projects/demo/src/app/context-api.ts`, `server-grid-storage.ts` | The demo's client for it, and the grid storage that loads and saves through it |
| `angular.json` | Both projects; the demo loads `@clr/ui/clr-ui.min.css` in `styles` |
