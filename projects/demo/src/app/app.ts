import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { EmployeesDemo } from './demos/employees-demo';
import { ExamplesDemo } from './demos/examples-demo';

type Tab = 'employees' | 'examples';

/** Shell with two tabs: the full employee demo and the small `<dg-data-grid>` examples. */
@Component({
  selector: 'app-root',
  imports: [EmployeesDemo, ExamplesDemo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="tabs">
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
    </header>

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

  protected select(tab: Tab): void {
    this.tab.set(tab);
    history.replaceState(null, '', tab === 'examples' ? '#examples' : location.pathname);
  }
}
