import { inject, Type } from '@angular/core';
import { Route, Routes } from '@angular/router';
import { provideDataGridStorage } from '@tontonton/clarity-grid-w-dnd';
import { ServerGridStorage } from './server-grid-storage';

/**
 * A lazy-loaded page whose grids keep their settings in their own server context (one record per screen).
 *
 * - `providers`: the page's grids save under `'<context>:' + storageKey`, which ServerGridStorage files under that
 *   context. Only grids inside this route get this; another route can name another context.
 * - `resolve`: the router waits for the context before it shows the page (the grids read their settings
 *   synchronously when they start). Loaded once: coming back is instant. Leaving for another page while it's
 *   still loading starts that page's own request alongside (another context), or shares it (the same one).
 */
function screen(path: string, context: string, page: () => Promise<Type<unknown>>): Route {
  return {
    path,
    loadComponent: page,
    providers: [provideDataGridStorage(() => ({ prefix: `${context}:`, storage: inject(ServerGridStorage) }))],
    resolve: { context: () => inject(ServerGridStorage).load(context) },
  };
}

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tasks' },
  screen('tasks', 'taskScreen', () => import('./demos/tasks-demo').then(m => m.TasksDemo)),
  screen('examples', 'examplesScreen', () => import('./demos/examples-demo').then(m => m.ExamplesDemo)),
  screen('virtual', 'virtualScreen', () => import('./demos/virtual-demo').then(m => m.VirtualDemo)),
  { path: '**', redirectTo: 'tasks' },
];
