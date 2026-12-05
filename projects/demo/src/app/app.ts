import { ChangeDetectionStrategy, Component, computed, DestroyRef, DOCUMENT, effect, inject, signal } from '@angular/core';
import { ServerGridStorage } from './server-grid-storage';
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
      <!--
        While a page loads its code and its settings context (the route's resolver), before it shows. Over the
        page's top edge, not above it, so nothing moves when it comes and goes.
      -->
      @if (loadingPage(); as page) {
        <div class="page-loading" role="status">
          <span>Loading {{ page }} settings…</span>
        </div>
      }
    </nav>

    <!-- The settings server couldn't be reached: say so, rather than quietly showing the defaults. -->
    @if (settingsFailed()) {
      <div class="settings-failed" role="alert">
        Couldn't load your saved grid settings, so the grids start from their defaults.
        <button type="button" class="btn btn-sm btn-link" (click)="reloadPage()">Reload to try again</button>
      </div>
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
      position: relative;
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
    .settings-failed {
      display: flex;
      align-items: center;
      gap: var(--cds-global-space-5);
      flex: 0 0 auto;
      margin: var(--cds-global-space-5) var(--cds-global-space-9) 0;
      padding: var(--cds-global-space-3) var(--cds-global-space-5);
      border-left: 3px solid var(--cds-alias-status-warning, #c25400);
      background: var(--cds-alias-status-warning-tint, #fff4e5);
      color: var(--cds-global-typography-color-400, inherit);
      font-size: 13px;
    }
    .settings-failed .btn {
      margin: 0;
    }
    main.scrolls {
      display: block;
      overflow: auto;
    }
    /* A thin moving bar along the nav's bottom edge, and a small note under it on the right. */
    .page-loading {
      position: absolute;
      z-index: 10;
      top: 100%;
      left: 0;
      right: 0;
      height: 2px;
      background: linear-gradient(90deg, transparent, var(--cds-alias-status-info, #2d7ff9), transparent) no-repeat;
      background-size: 40% 100%;
      animation: page-loading 1.2s ease-in-out infinite;
      pointer-events: none;
    }
    .page-loading span {
      position: absolute;
      top: var(--cds-global-space-3);
      right: var(--cds-global-space-9);
      padding: var(--cds-global-space-1) var(--cds-global-space-4);
      border-radius: 999px;
      font-size: 12px;
      white-space: nowrap;
      color: var(--cds-alias-object-interaction-color, inherit);
      background: var(--cds-alias-object-container-background, #fff);
      box-shadow: 0 1px 4px rgb(0 0 0 / 15%);
    }
    @keyframes page-loading {
      from {
        background-position: -40% 0;
      }
      to {
        background-position: 140% 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .page-loading {
        animation: none;
        background-size: 100% 100%;
      }
    }
  `,
})
export class App {
  protected readonly tabs = [
    { path: '/tasks', label: 'Tasks demo' },
    { path: '/examples', label: 'Examples' },
    { path: '/virtual', label: 'Virtual scrolling' },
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

  private readonly storage = inject(ServerGridStorage);
  /** Whether any page's settings failed to load (the mock API is down, e.g. `npm run start:ui`). */
  protected readonly settingsFailed = computed(() => this.storage.failed().size > 0);

  protected reloadPage(): void {
    location.reload();
  }

  protected toggleTheme(): void {
    this.theme.update(theme => (theme === 'dark' ? 'light' : 'dark'));
  }
}
