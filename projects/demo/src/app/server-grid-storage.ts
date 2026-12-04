import { DestroyRef, inject, Injectable } from '@angular/core';
import { DataGridStore } from '@tontonton/clarity-grid-w-dnd';
import { ContextApi } from './context-api';

const CONTEXT_TYPE = 'taskScreen';

/**
 * Grid settings saved to the server (in the demo, the mock API in server/mock-api.mjs), like the README's
 * "Saving to a server". The grid reads and writes synchronously, so the settings are loaded once at app
 * start, kept in memory, and saved in the background a moment after the last change (or right away when
 * the page is closed or reloaded).
 */
@Injectable({ providedIn: 'root' })
export class ServerGridStorage implements DataGridStore {
  private readonly api = inject(ContextApi);
  /** The rest of the context's uiSettings (anything that isn't the grids'), kept so a save doesn't drop it. */
  private otherSettings: Record<string, unknown> = {};
  /** Each grid's SavedGridState, by key, as objects. */
  private grids: Record<string, unknown> = {};
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    // Closing or reloading the page within the second before a save: save now. keepalive lets the request
    // finish after the page is gone.
    const flush = () => {
      if (this.timer === undefined) return;
      clearTimeout(this.timer);
      this.save(true);
    };
    window.addEventListener('pagehide', flush);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('pagehide', flush));
  }

  /** At app start (provideAppInitializer). If it fails, the grids start from their defaults. */
  async load(): Promise<void> {
    try {
      const context = await this.api.get(CONTEXT_TYPE);
      const { grids, ...others } = JSON.parse(context?.contextValue ?? '{}').uiSettings ?? {};
      this.grids = grids && typeof grids === 'object' ? grids : {};
      this.otherSettings = others;
    } catch {
      // Server down (e.g. `npm run start:ui` without the mock API): defaults, and saves fail quietly.
      this.grids = {};
    }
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
    if (!(key in this.grids)) return;
    delete this.grids[key];
    this.saveSoon();
  }

  /** One request a second after the last change: dragging a width, or typing, changes it many times. */
  private saveSoon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), 1000);
  }

  private save(keepalive = false): void {
    this.timer = undefined;
    this.api
      .put(
        {
          // Sent like the real app does; the server ignores it and takes the user from the session.
          userLoginName: 'demo.user',
          contextType: CONTEXT_TYPE,
          contextValue: JSON.stringify({ uiSettings: { ...this.otherSettings, grids: this.grids } }),
        },
        { keepalive },
      )
      .catch(() => {
        // Not saved (offline, server error): the settings still apply in this session; the next change retries.
      });
  }
}
