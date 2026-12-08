// Runs before every spec file (angular.json, setupFiles).
// jsdom has no ResizeObserver, IntersectionObserver, matchMedia or CSS.escape; the grid and Clarity only need them to
// exist here (nothing in these tests depends on sizes or visibility).
class NoopObserver {
  readonly root = null;
  readonly rootMargin = '';
  readonly thresholds: number[] = [];
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}
globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver;
globalThis.IntersectionObserver ??= NoopObserver as unknown as typeof IntersectionObserver;

/** Adds what `target` doesn't have yet. */
function polyfill(target: object, missing: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(missing)) {
    if (!(name in target)) Object.defineProperty(target, name, { value, configurable: true, writable: true });
  }
}
polyfill(Element.prototype, { scrollIntoView: () => {}, getAnimations: () => [] });
polyfill(window, {
  matchMedia: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});
// Enough for the ids the specs use (plain words).
polyfill(globalThis, { CSS: {} });
polyfill(CSS, { escape: (text: string) => text });

export {};
