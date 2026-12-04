import { Injectable, signal } from '@angular/core';

/** What the context API stores and returns, like the real app's: `contextValue` is JSON text. */
export interface UserContext {
  contextType: string;
  contextValue: string;
}

/** The signed-in user, as the server knows them from the session (cookie or token), not from the request. */
const SESSION_USER = 'demo.user';

/**
 * A stand-in for the app's settings API (a context store, e.g. backed by Redis), for the demo. Everything is
 * kept in memory: switching demo tabs keeps it, a page reload starts empty. Calls take a moment, like a
 * network request.
 */
@Injectable({ providedIn: 'root' })
export class FakeContextApi {
  /** What the "server" holds, by user and context type. A signal, so the demo can show it. */
  readonly records = signal<Record<string, UserContext>>({});
  /** How many saves it has received, for the demo's display. */
  readonly saves = signal(0);

  /** GET /api/context?contextType=…: the signed-in user's context, or null. */
  async get(contextType: string, _userLoginName?: string): Promise<UserContext | null> {
    await delay(300);
    // The user comes from the session. A user name in the request is ignored: trusting it would let anyone
    // read anyone's settings by changing it.
    return structuredClone(this.records()[key(SESSION_USER, contextType)] ?? null);
  }

  /** PUT /api/context: replaces the signed-in user's context of that type. */
  async put(body: UserContext & { userLoginName?: string }): Promise<void> {
    await delay(200);
    if (typeof body?.contextType !== 'string' || typeof body.contextValue !== 'string') {
      throw new Error('400 Bad Request');
    }
    // A real server would also limit the size and check it's valid JSON.
    if (body.contextValue.length > 100_000) throw new Error('413 Payload Too Large');
    const record: UserContext = { contextType: body.contextType, contextValue: body.contextValue };
    this.records.update(records => ({ ...records, [key(SESSION_USER, body.contextType)]: record }));
    this.saves.update(n => n + 1);
  }
}

const key = (user: string, contextType: string) => `${user}:${contextType}`;
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
