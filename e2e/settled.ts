import { Page } from '@playwright/test';

/** Waits until the grid has stopped changing: nothing in it touched for 100 ms. */
export async function settled(page: Page): Promise<void> {
  await page.locator('dg-data-grid').evaluate(
    grid =>
      new Promise<void>(resolve => {
        const done = () => {
          observer.disconnect();
          resolve();
        };
        let timer = setTimeout(done, 100);
        const observer = new MutationObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(done, 100);
        });
        observer.observe(grid, { subtree: true, childList: true, attributes: true, characterData: true });
      }),
  );
}
