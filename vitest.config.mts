// For running specs with plain Vitest, e.g. a VS Code test extension. `npm test` (ng test) doesn't use this
// file: Angular's unit-test builder sets up Vitest itself, the same way (globals, jsdom).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // describe / it / expect / vi without imports, as under ng test.
    globals: true,
    environment: 'jsdom',
    include: ['projects/**/*.spec.ts'],
    exclude: [
      '**/node_modules/**',
      // Angular component tests need Angular's compiler and TestBed setup, which only ng test provides.
      'projects/data-grid/src/lib/grid/data-grid.spec.ts',
      'projects/data-grid/src/lib/toolbar/filter-pills.spec.ts',
      'projects/demo/**',
    ],
  },
});
