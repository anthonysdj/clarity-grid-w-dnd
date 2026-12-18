import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DialogPanel } from './dialog-panel';

@Component({
  imports: [DialogPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div [attr.cds-theme]="theme()">
      <button #trigger class="trigger" (click)="open.set(true)">Open</button>
      <button class="save" [disabled]="saved()" (click)="open.set(true)">Save</button>
      <dg-panel panelClass="mine" label="Settings" [(open)]="open" [origin]="trigger">
        <ng-template>
          <button class="close" (click)="open.set(false)">Close</button>
          @if (step() === 1) {
            <input class="one" value="Name" cdkFocusInitial />
          } @else {
            <input class="two" cdkFocusInitial />
          }
        </ng-template>
      </dg-panel>
    </div>
  `,
})
class Host {
  readonly open = signal(false);
  readonly theme = signal<string | null>(null);
  readonly saved = signal(false);
  readonly step = signal(1);
}

describe('DialogPanel', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    await update();
  });

  async function update() {
    fixture.detectChanges();
    await fixture.whenStable();
    // The focus moves a task after the render.
    await new Promise(resolve => setTimeout(resolve));
  }

  const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
  const dialog = () => find('[role=dialog]');

  async function openFrom(selector: string) {
    find(selector).focus();
    find(selector).click();
    await update();
  }

  it('creates its content only while open, and starts at the marked control, its text selected', async () => {
    expect([dialog(), find('.close')]).toEqual([null, null]);
    await openFrom('.trigger');
    expect(dialog().getAttribute('aria-label')).toBe('Settings');
    expect(dialog().className).toBe('dg-column-menu mine');
    const input = find('.one') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 4]);
  });

  it.each([
    {
      name: 'Escape',
      close: () => dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    },
    { name: 'a click outside', close: () => find('.cdk-overlay-backdrop').click() },
    { name: 'its own button', close: () => find('.close').click() },
  ])('closes with $name, and puts the focus back', async ({ close }) => {
    await openFrom('.save');
    close();
    await update();
    expect([host.open(), dialog()]).toEqual([false, null]);
    expect(document.activeElement).toBe(find('.save'));
  });

  it('puts the focus on the origin when what had it is disabled by then', async () => {
    await openFrom('.save');
    host.saved.set(true);
    host.open.set(false);
    await update();
    expect(document.activeElement).toBe(find('.trigger'));
  });

  it('moves the focus to the next step on request', async () => {
    await openFrom('.trigger');
    host.step.set(2);
    const panel = fixture.debugElement.query(node => node.name === 'dg-panel').componentInstance as DialogPanel;
    panel.focusContent();
    await update();
    expect(document.activeElement).toBe(find('.two'));
  });

  it('carries the theme in effect where it stands, as it is on each opening', async () => {
    for (const theme of ['dark', null, 'light']) {
      host.theme.set(theme);
      await openFrom('.trigger');
      expect(dialog().getAttribute('cds-theme')).toBe(theme);
      host.open.set(false);
      await update();
    }
  });
});
