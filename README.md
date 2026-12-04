# data-grid workspace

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

Open http://localhost:4200. The demo imports `@tontonton/clarity-grid-w-dnd`, which `tsconfig.json` maps to the
library's source, so edits to the library show up live; no library build is needed for the demo.

## Build the library

```bash
npm run build    # → dist/data-grid
npm run watch    # rebuild on change
```

## Where things are

| File | What it does |
| --- | --- |
| `projects/data-grid/src/public-api.ts` | What the package exports |
| `projects/data-grid/src/lib/data-grid.ts` | The `<dg-data-grid>` component: inputs/outputs, column order saving, cog menu |
| `projects/data-grid/src/lib/data-grid.types.ts` | `GridColumn`, `GridRowAction` and friends; `mailto()` helpers |
| `projects/data-grid/src/lib/cells.ts` | Internal cell renderers: the row Actions menu, and rich content cells |
| `projects/data-grid/src/lib/data-grid.scss` | All grid styles (unencapsulated, scoped to the `dg-data-grid` class) |
| `projects/data-grid/package.json`, `ng-package.json` | Package name, version, peer dependencies; build output |
| `projects/demo/src/app/app.ts` | Demo shell with two tabs: **Tasks demo** and **Examples** (`#examples`) |
| `projects/demo/src/app/demos/` | The task demo and the examples page |
| `angular.json` | Both projects; the demo loads `@clr/ui/clr-ui.min.css` in `styles` |
