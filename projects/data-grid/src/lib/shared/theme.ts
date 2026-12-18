/**
 * The Clarity theme in effect at an element: the nearest `cds-theme` at or above it (the grid's own `theme`, or
 * the app's). What opens in the CDK overlay is outside the grid, so it has to carry the theme itself.
 */
export function nearestTheme(element: Element): string | null {
  return element.closest('[cds-theme]')?.getAttribute('cds-theme') ?? null;
}
