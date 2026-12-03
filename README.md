# data-grid workspace

An Angular workspace with two projects:

| Project | Where | What |
| --- | --- | --- |
| `data-grid` | `projects/data-grid/` | The library, published as `@tontonton/clarity-grid-w-dnd`. Its README is the package docs. |
| `demo` | `projects/demo/` | A demo app: a full employee grid, plus small samples with their code (Examples tab). |

## Run the demo

Requires Node `^22.22.3`, `^24.15.0` or `>=26` (Angular 22's requirement).

```bash
npm install
npm start
```

Open http://localhost:4200. The demo imports `@tontonton/clarity-grid-w-dnd`, which `tsconfig.json` maps to the
library's source, so edits to the library show up live; no library build is needed for the demo.

## Build and publish the library

```bash
npm run build                 # → dist/data-grid
cd dist/data-grid
npm publish                   # public: set by publishConfig in projects/data-grid/package.json
```

`npm run watch` rebuilds the library on change. To try the built package in another app before publishing:
`npm pack` in `dist/data-grid`, then `npm install path/to/tontonton-clarity-grid-w-dnd-0.1.0.tgz` there.

## Where things are

| File | What it does |
| --- | --- |
| `projects/data-grid/src/public-api.ts` | What the package exports |
| `projects/data-grid/src/lib/data-grid.ts` | The `<dg-data-grid>` component: inputs/outputs, column order saving, cog menu |
| `projects/data-grid/src/lib/data-grid.types.ts` | `GridColumn`, `GridRowAction` and friends; `mailto()` helpers |
| `projects/data-grid/src/lib/cells.ts` | Internal cell renderers: the row Actions menu, and rich content cells |
| `projects/data-grid/src/lib/data-grid.scss` | All grid styles (unencapsulated, scoped to the `dg-data-grid` class) |
| `projects/data-grid/package.json`, `ng-package.json` | Package name, version, peer dependencies; build output |
| `projects/demo/src/app/app.ts` | Demo shell with two tabs: **Employees demo** and **Examples** (`#examples`) |
| `projects/demo/src/app/demos/` | The employee demo and the examples page |
| `angular.json` | Both projects; the demo loads `@clr/ui/clr-ui.min.css` in `styles` |
