import { inject, Injectable } from '@angular/core';
import { DataGridStore } from '@tontonton/clarity-grid-w-dnd';
import { FakeContextApi } from './fake-backend';

const CONTEXT_TYPE = 'taskScreen';

/**
 * Grid settings saved to the server (here the in-memory fake), like the README's "Saving to a server".
 * The grid reads and writes synchronously, so the settings are loaded once at app start, kept in memory,
 * and saved in the background a moment after the last change.
 */
@Injectable({ providedIn: 'root' })
export class ServerGridStorage implements DataGridStore {
  private readonly api = inject(FakeContextApi);
  /** The rest of the context's uiSettings (anything that isn't the grids'), kept so a save doesn't drop it. */
  private otherSettings: Record<string, unknown> = {};
  /** Each grid's SavedGridState, by key, as objects. */
  private grids: Record<string, unknown> = {};
  private timer?: ReturnType<typeof setTimeout>;

  /** At app start (provideAppInitializer). If it fails, the grids start from their defaults. */
  async load(): Promise<void> {
    try {
      const context = await this.api.get(CONTEXT_TYPE, 'demo.user');
      const { grids, ...others } = JSON.parse(context?.contextValue ?? '{}').uiSettings ?? {};
      this.grids = grids && typeof grids === 'object' ? grids : {};
      this.otherSettings = others;
    } catch {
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

  private save(): void {
    this.api
      .put({
        userLoginName: 'demo.user',
        contextType: CONTEXT_TYPE,
        contextValue: JSON.stringify({ uiSettings: { ...this.otherSettings, grids: this.grids } }),
      })
      .catch(() => {
        // Not saved (offline, server error): the settings still apply in this session; the next change retries.
      });
  }
}
