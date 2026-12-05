import { ChangeDetectionStrategy, Component, DestroyRef, DOCUMENT, effect, inject, signal } from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { ClarityIcons, ClrIcon, moonIcon, sunIcon } from '@clr/angular/icon';

type Theme = 'light' | 'dark';

ClarityIcons.addIcons(moonIcon, sunIcon);

/**
 * Shell with two tabs, each a lazy-loaded route with its own settings context (app.routes.ts): the full task
 * demo and the small `<dg-data-grid>` examples.
 */
@Component({
  selector: 'app-root',
  imports: [ClrIcon, RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="tabs" aria-label="Demo pages">
      <ul class="nav" role="tablist">
        @for (t of tabs; track t.path) {
          <li class="nav-item" role="presentation">
            <a
              class="nav-link"
              role="tab"
              [routerLink]="t.path"
              routerLinkActive="active"
              #link="routerLinkActive"
              [attr.aria-selected]="link.isActive"
            >
              {{ t.label }}
            </a>
          </li>
        }
      </ul>
      <button
        type="button"
        class="btn btn-sm btn-link theme-toggle"
        [attr.aria-pressed]="theme() === 'dark'"
        (click)="toggleTheme()"
      >
        <cds-icon [shape]="theme() === 'dark' ? 'sun' : 'moon'" aria-hidden="true"></cds-icon>
        {{ theme() === 'dark' ? 'Light theme' : 'Dark theme' }}
      </button>
    </nav>

    <!-- While a page loads its code and its settings context (the route's resolver), before it shows. -->
    @if (loadingPage(); as page) {
      <div class="page-loading" role="status">Loading {{ page }} settings…</div>
    }

    <main [class.scrolls]="url().startsWith('/examples')">
      <router-outlet />
    </main>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100vh;
    }
    .tabs {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex: 0 0 auto;
      padding: 0 var(--cds-global-space-9);
    }
    /* The task demo fills the rest of the viewport; the examples page scrolls instead. */
    main {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }
    .theme-toggle {
      display: inline-flex;
      align-items: center;
      gap: var(--cds-global-space-3);
      margin: 0;
    }
    main.scrolls {
      display: block;
      overflow: auto;
    }
    .page-loading {
      flex: 0 0 auto;
      padding: var(--cds-global-space-3) var(--cds-global-space-9);
      font-size: var(--cds-global-typography-font-size-2, 12px);
      color: var(--cds-alias-object-interaction-color, inherit);
      background: var(--cds-alias-object-container-background-shade, transparent);
    }
  `,
})
export class App {
  protected readonly tabs = [
    { path: '/tasks', label: 'Tasks demo' },
    { path: '/examples', label: 'Examples' },
  ];

  /** The page on show (the router's URL). */
  protected readonly url = signal(location.pathname);
  /** The tab being opened while its route resolves (loads its code and settings context); null when none. */
  protected readonly loadingPage = signal<string | null>(null);

  /**
   * The app's light/dark state, at the top: Clarity's cds-theme attribute on <html>. Every Clarity
   * component follows it, and so do the grids (they use the nearest cds-theme above them).
   */
  protected readonly theme = signal<Theme>(localStorage.getItem('demo-theme') === 'dark' ? 'dark' : 'light');

  constructor() {
    // Clicking another tab while one loads cancels the first navigation (NavigationCancel). Only the latest
    // navigation's end clears the bar, so it keeps naming the page you're going to.
    let latest = 0;
    const events = inject(Router).events.subscribe(event => {
      if (event instanceof NavigationStart) {
        latest = event.id;
        this.loadingPage.set(this.tabs.find(t => event.url.startsWith(t.path))?.label ?? 'page');
      } else if (event instanceof NavigationEnd) {
        this.url.set(event.urlAfterRedirects);
        if (event.id === latest) this.loadingPage.set(null);
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        if (event.id === latest) this.loadingPage.set(null);
      }
    });
    inject(DestroyRef).onDestroy(() => events.unsubscribe());

    const root = inject(DOCUMENT).documentElement;
    effect(() => {
      root.setAttribute('cds-theme', this.theme());
      localStorage.setItem('demo-theme', this.theme());
    });
  }

  protected toggleTheme(): void {
    this.theme.update(theme => (theme === 'dark' ? 'light' : 'dark'));
  }
}
