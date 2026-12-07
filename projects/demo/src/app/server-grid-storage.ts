import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { DataGridStore } from '@tontonton/clarity-grid-w-dnd';
import { ContextApi } from './context-api';

/** One context (one screen's settings record on the server): its grids, the rest of its uiSettings, its load. */
interface Context {
  /** Each grid's SavedGridState, by storageKey, as objects. */
  grids: Record<string, unknown>;
  /** The rest of the context's uiSettings (anything that isn't the grids'), kept so a save doesn't drop it. */
  other: Record<string, unknown>;
  /** The load in progress or done: every caller gets this same promise (one request per context). */
  loading?: Promise<void>;
  /** A save waiting for changes to settle. */
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * Grid settings saved to the server (in the demo, the mock API in server/mock-api.mjs), one context per screen,
 * like the README's "Saving to a server".
 *
 * - Each route says which context its grids use (see app.routes.ts): its grids get the prefix `'<context>:'`, so
 *   a grid with `storageKey="tasks-grid"` on the Tasks page reads and writes `'taskScreen:tasks-grid'`, and this
 *   storage files it under context `taskScreen`, grid `tasks-grid`.
 * - The grid reads and writes synchronously, so a route loads its context before it shows (a resolver calls
 *   `load(context)`). Each context is loaded once: later calls, and calls while it's still loading, share the
 *   same request. Different contexts load in parallel.
 * - Changes are kept in memory and saved a moment after the last one, per context (only that context is sent),
 *   or right away when the page is closed or reloaded.
 */
@Injectable({ providedIn: 'root' })
export class ServerGridStorage implements DataGridStore {
  private readonly api = inject(ContextApi);
  private readonly contexts = new Map<string, Context>();
  /** Contexts whose last load failed (server unreachable): their grids started from the defaults. */
  readonly failed = signal<ReadonlySet<string>>(new Set());

  constructor() {
    // Closing or reloading the page within the second before a save: save now. keepalive lets the request
    // finish after the page is gone.
    const flush = () => {
      for (const [type, context] of this.contexts) {
        if (context.timer === undefined) continue;
        clearTimeout(context.timer);
        this.save(type, context, true);
      }
    };
    window.addEventListener('pagehide', flush);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('pagehide', flush));
  }

  /**
   * Loads a context from the server, once: the first call starts the request; later calls (another visit, or a
   * second route while it's still loading) get the same promise. Never rejects: if the server can't be reached,
   * the grids start from their defaults, and the next call tries again.
   */
  load(contextType: string): Promise<void> {
    const context = this.context(contextType);
    context.loading ??= this.fetch(contextType, context);
    return context.loading;
  }

  // The grid gives and expects JSON text: give back exactly what it set.
  getItem(key: string): string | null {
    const { context, grid } = this.split(key);
    return grid in context.grids ? JSON.stringify(context.grids[grid]) : null;
  }

  setItem(key: string, value: string): void {
    const { type, context, grid } = this.split(key);
    context.grids[grid] = JSON.parse(value);
    this.saveSoon(type, context);
  }

  removeItem(key: string): void {
    const { type, context, grid } = this.split(key);
    if (!(grid in context.grids)) return;
    delete context.grids[grid];
    this.saveSoon(type, context);
  }

  private async fetch(type: string, context: Context): Promise<void> {
    try {
      const record = await this.api.get(type);
      const saved = JSON.parse(record?.contextValue ?? '{}') as { uiSettings?: Record<string, unknown> };
      const { grids, ...other } = saved.uiSettings ?? {};
      context.grids = grids && typeof grids === 'object' ? (grids as Record<string, unknown>) : {};
      context.other = other;
      this.failed.update(set => new Set([...set].filter(t => t !== type)));
    } catch {
      // Server down (e.g. `npm run start:ui` without the mock API): defaults now, and the next load() retries.
      context.loading = undefined;
      this.failed.update(set => new Set([...set, type]));
    }
  }

  /** `'taskScreen:tasks-grid'` → context `taskScreen`, grid `tasks-grid` (the prefix names the context). */
  private split(key: string): { type: string; context: Context; grid: string } {
    const at = key.indexOf(':');
    const type = at === -1 ? 'default' : key.slice(0, at);
    return { type, context: this.context(type), grid: key.slice(at + 1) };
  }

  private context(type: string): Context {
    let context = this.contexts.get(type);
    if (!context) {
      context = { grids: {}, other: {} };
      this.contexts.set(type, context);
    }
    return context;
  }

  /** One request a second after the last change: dragging a width, or typing, changes it many times. */
  private saveSoon(type: string, context: Context): void {
    clearTimeout(context.timer);
    context.timer = setTimeout(() => this.save(type, context), 1000);
  }

  private save(type: string, context: Context, keepalive = false): void {
    context.timer = undefined;
    this.api
      .put(
        {
          // Sent like the real app does; the server ignores it and takes the user from the session.
          userLoginName: 'demo.user',
          contextType: type,
          contextValue: JSON.stringify({ uiSettings: { ...context.other, grids: context.grids } }),
        },
        { keepalive },
      )
      .catch(() => {
        // Not saved (offline, server error): the settings still apply in this session; the next change retries.
      });
  }
}
