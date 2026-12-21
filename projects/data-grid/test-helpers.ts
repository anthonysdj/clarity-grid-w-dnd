import { ComponentFixture } from '@angular/core/testing';
import { DataGridStore } from './src/lib/settings/grid-storage';

// Helpers shared by the spec files. Only what means the same everywhere: a spec's own way to click or wait stays
// in that spec.

/** Storage in memory: starts with `initial` (values as objects, not JSON text), and records every write. */
export function memoryStore(initial: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(key);
    }),
  } satisfies DataGridStore & { data: Map<string, string> };
}

/** Renders, and gives Clarity's timeouts (some outside Angular) time to run. For specs with the whole grid. */
export async function settleGrid(fixture: ComponentFixture<unknown>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise(resolve => setTimeout(resolve, 20));
  fixture.detectChanges();
}

/** An element's text as it reads on screen: line breaks and runs of spaces are one space. */
export const textOf = (element: Element): string => element.textContent.replace(/\s+/g, ' ').trim();

/** The button with this accessible name or text, if there is one. */
export const findButton = (name: string, within: ParentNode = document): HTMLButtonElement | undefined =>
  Array.from(within.querySelectorAll('button')).find(b => (b.getAttribute('aria-label') ?? textOf(b)) === name);

/** The button with this accessible name or text. Fails the test if there's none. */
export function getButton(name: string, within: ParentNode = document): HTMLButtonElement {
  const found = findButton(name, within);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

/** Presses a key on `target`. Gives the event, to see whether it was handled (`defaultPrevented`). */
export function pressKey(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}
