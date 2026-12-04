import { ChangeDetectionStrategy, Component, DOCUMENT, effect, inject, signal } from '@angular/core';
import { ClarityIcons, ClrIcon, moonIcon, sunIcon } from '@clr/angular/icon';
import { EmployeesDemo } from './demos/employees-demo';
import { ExamplesDemo } from './demos/examples-demo';

type Tab = 'employees' | 'examples';
type Theme = 'light' | 'dark';

ClarityIcons.addIcons(moonIcon, sunIcon);

/** Shell with two tabs: the full employee demo and the small `<dg-data-grid>` examples. */
@Component({
  selector: 'app-root',
  imports: [ClrIcon, EmployeesDemo, ExamplesDemo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="tabs" aria-label="Demo pages">
      <ul class="nav" role="tablist">
        @for (t of tabs; track t.id) {
          <li class="nav-item" role="presentation">
            <button
              type="button"
              class="btn btn-link nav-link"
              role="tab"
              [class.active]="tab() === t.id"
              [attr.aria-selected]="tab() === t.id"
              (click)="select(t.id)"
            >
              {{ t.label }}
            </button>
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

    <main [class.scrolls]="tab() === 'examples'">
      @switch (tab()) {
        @case ('employees') {
          <app-employees-demo />
        }
        @case ('examples') {
          <app-examples-demo />
        }
      }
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
    /* The employee demo fills the rest of the viewport; the examples page scrolls instead. */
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
  `,
})
export class App {
  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'employees', label: 'Employees demo' },
    { id: 'examples', label: 'Examples' },
  ];

  /** Kept in the URL hash, so a reload (or a shared link) opens the same tab. */
  protected readonly tab = signal<Tab>(location.hash === '#examples' ? 'examples' : 'employees');

  /**
   * The app's light/dark state, at the top: Clarity's cds-theme attribute on <html>. Every Clarity
   * component follows it, and so do the grids (they use the nearest cds-theme above them).
   */
  protected readonly theme = signal<Theme>(localStorage.getItem('demo-theme') === 'dark' ? 'dark' : 'light');

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    effect(() => {
      root.setAttribute('cds-theme', this.theme());
      localStorage.setItem('demo-theme', this.theme());
    });
  }

  protected toggleTheme(): void {
    this.theme.update(theme => (theme === 'dark' ? 'light' : 'dark'));
  }

  protected select(tab: Tab): void {
    this.tab.set(tab);
    history.replaceState(null, '', tab === 'examples' ? '#examples' : location.pathname);
  }
}
