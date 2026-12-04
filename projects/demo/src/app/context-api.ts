import { Injectable, signal } from '@angular/core';

/** What the context API stores and returns, like the real app's: `contextValue` is JSON text. */
export interface UserContext {
  contextType: string;
  contextValue: string;
}

/**
 * The app's settings API (a context store, e.g. backed by Redis). In the demo it's the mock server in
 * `server/mock-api.mjs`, which keeps everything in memory: settings survive a page reload, and are gone
 * when the server stops. `npm start` runs it, and the dev server proxies `/api` to it.
 */
@Injectable({ providedIn: 'root' })
export class ContextApi {
  /** The last context read from or saved to the server, by type. A signal, so the demo can show it. */
  readonly records = signal<Record<string, UserContext>>({});
  /** How many saves the server accepted in this page, for the demo's display. */
  readonly saves = signal(0);

  /**
   * GET /api/context?contextType=…: the signed-in user's context, or null if there's none.
   * The server takes the user from the session, so the request doesn't name one.
   */
  async get(contextType: string): Promise<UserContext | null> {
    const response = await fetch(`/api/context?contextType=${encodeURIComponent(contextType)}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    const record = (await response.json()) as UserContext;
    this.records.update(records => ({ ...records, [contextType]: record }));
    return record;
  }

  /**
   * PUT /api/context: replaces the signed-in user's context of that type. `keepalive` lets the request finish
   * after the page is gone (for a last save on `pagehide`); such requests are limited to 64 KB.
   */
  async put(body: UserContext & { userLoginName?: string }, options: { keepalive?: boolean } = {}): Promise<void> {
    const response = await fetch('/api/context', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: options.keepalive,
    });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    const record: UserContext = { contextType: body.contextType, contextValue: body.contextValue };
    this.records.update(records => ({ ...records, [body.contextType]: record }));
    this.saves.update(n => n + 1);
  }
}
