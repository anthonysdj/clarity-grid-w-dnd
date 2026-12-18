import { A11yModule, CdkTrapFocus } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { nearestTheme } from './theme';

/**
 * Internal. A dialog that opens next to a control: the cog menu, the views, the team members, the search's
 * calendar. It owns what they share: where it goes (kept inside the window), the theme in effect at the grid,
 * closing (Escape, a click outside), and the focus, which stays in it while open and goes back where it was.
 *
 * ```html
 * <button #trigger (click)="open.set(true)">…</button>
 * <dg-panel [(open)]="open" [origin]="trigger" label="Settings">
 *   <ng-template>… <button cdkFocusInitial>…</button> …</ng-template>
 * </dg-panel>
 * ```
 *
 * The content is an `<ng-template>`, so it exists only while the panel is open. Mark the control to start at
 * with `cdkFocusInitial` (else the first one). Closing needs nothing more than `open` set to false.
 */
@Component({
  selector: 'dg-panel',
  imports: [A11yModule, NgTemplateOutlet, OverlayModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Nothing to see here: the dialog is in the overlay. Hidden, it takes no gap in the toolbar's flex rows.
  host: { hidden: '' },
  template: `
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin()"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions()"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      (backdropClick)="open.set(false)"
      (overlayKeydown)="$event.key === 'Escape' && open.set(false)"
      (detach)="open.set(false)"
    >
      <div
        #box
        class="dg-column-menu"
        [class]="panelClass()"
        role="dialog"
        cdkTrapFocus
        [attr.cds-theme]="theme()"
        [attr.aria-label]="label()"
        [attr.aria-describedby]="describedBy()"
      >
        <ng-container [ngTemplateOutlet]="content()" />
      </div>
    </ng-template>
  `,
})
export class DialogPanel {
  readonly open = model(false);
  /** What it opens next to. Gets the focus on closing if what had it before is gone or disabled. */
  readonly origin = input.required<HTMLElement>();
  /** The dialog's name for screen readers. */
  readonly label = input.required<string>();
  /** The id of the text in the content that describes the dialog (a question), if any. */
  readonly describedBy = input<string | null>(null);
  readonly panelClass = input('');
  /** Which edges line up with the origin's. `start` changes to `end` where the window ends. */
  readonly align = input<'start' | 'end'>('start');
  /** With `start`: how far from the origin's start edge (px). */
  readonly offsetX = input(0);

  protected readonly content = contentChild.required(TemplateRef);
  /** Below the origin, or above it when there's no room below. If none fits, it's pushed back inside the window. */
  protected readonly positions = computed<ConnectedPosition[]>(() => {
    const offsetX = this.offsetX();
    const end: ConnectedPosition[] = [
      { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
      { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
    ];
    if (this.align() === 'end') return end;
    return [
      { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetX, offsetY: 4 },
      { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetX, offsetY: -4 },
      ...end,
    ];
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly overlay = viewChild.required(CdkConnectedOverlay);
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');
  private readonly trap = viewChild(CdkTrapFocus);

  constructor() {
    let opener: HTMLElement | null = null;
    let wasOpen = false;
    effect(() => {
      const open = this.open();
      if (open === wasOpen) return;
      wasOpen = open;
      if (open) {
        // The root's, not the document's: inside a shadow root, the document only knows the root's host.
        opener = (this.host.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null;
        untracked(() => this.focusContent());
      } else {
        const returnTo = opener;
        opener = null;
        this.afterRender(() => this.returnFocus(returnTo));
      }
    });
  }

  /**
   * Puts the focus where the content says to start. Done on opening; call it when the content moves on to another
   * step. A task after the render, as Clarity's dropdown does: focused in the same render, NVDA hears the control
   * before the dialog, and keeps the first Escape for itself.
   */
  focusContent(): void {
    this.afterRender(() =>
      setTimeout(() => {
        const start = this.box()?.nativeElement.querySelector<HTMLElement>('[cdkFocusInitial]');
        if (start) start.focus();
        else this.trap()?.focusTrap?.focusFirstTabbableElement();
        if (start instanceof HTMLInputElement) start.select();
      }),
    );
  }

  /** Places it again: the origin moved, or the content changed size. */
  reposition(): void {
    this.overlay().overlayRef?.updatePosition();
  }

  /** Read again on every render while open, so it follows a theme switch. */
  protected theme(): string | null {
    return nearestTheme(this.host);
  }

  private returnFocus(opener: HTMLElement | null): void {
    // A Save button, say, is disabled once there's nothing left to save, and can't take the focus.
    const usable = opener?.isConnected && opener !== opener.ownerDocument.body && !opener.matches(':disabled');
    (usable ? opener : this.origin()).focus();
  }

  private afterRender(run: () => void): void {
    afterNextRender(run, { injector: this.injector });
  }
}
