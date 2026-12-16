import { A11yModule, LiveAnnouncer } from '@angular/cdk/a11y';
import { ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ClrIcon } from '@clr/angular/icon';
import { DEFAULT_VIEW, VIEW_NAME_MAX } from '../settings/saved-views';

/**
 * What the panel shows: the list of views, the name to save or rename under, or a question. `next` is the view
 * to go to once the unsaved changes are dealt with (`null`: Default; left out: stay).
 */
type Panel =
  | { kind: 'list' }
  | { kind: 'name'; next?: string | null }
  | { kind: 'rename'; view: string }
  | { kind: 'delete'; view: string }
  | { kind: 'unsaved'; next: string | null };

let nextId = 0;

/**
 * The view picker in the toolbar (`saveAs`): a button with the view in use, opening the list to pick, rename and
 * delete views. The same panel asks for a name (Save as, and Save on Default), and what to do with unsaved
 * changes before another view replaces them: nothing could bring those back. It only asks; the grid does
 * the work (outputs).
 */
@Component({
  selector: 'dg-view-menu',
  imports: [OverlayModule, A11yModule, ClrIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      #trigger="cdkOverlayOrigin"
      #triggerButton
      type="button"
      class="btn btn-sm btn-outline dg-view-trigger"
      cdkOverlayOrigin
      aria-haspopup="dialog"
      [attr.aria-expanded]="!!panel()"
      [attr.aria-label]="'View: ' + activeName()"
      [title]="activeName()"
      (click)="open({ kind: 'list' })"
    >
      <span class="dg-view-prefix">View:</span>
      <span class="dg-view-name">{{ activeName() }}</span>
      <cds-icon shape="angle" direction="down" size="12" aria-hidden="true"></cds-icon>
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="trigger"
      [cdkConnectedOverlayOpen]="!!panel()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      (backdropClick)="close()"
      (overlayKeydown)="$event.key === 'Escape' && close()"
      (detach)="close()"
    >
      <div
        #box
        class="dg-column-menu dg-view-menu"
        role="dialog"
        cdkTrapFocus
        [attr.cds-theme]="theme()"
        [attr.aria-labelledby]="id + 'title'"
        [attr.aria-describedby]="question() ? id + 'question' : null"
      >
        <div class="dg-column-menu-header">
          <span role="heading" aria-level="3" [id]="id + 'title'">{{ title() }}</span>
          <button type="button" class="btn btn-sm btn-link btn-icon" aria-label="Close" (click)="close()">
            <cds-icon shape="window-close"></cds-icon>
          </button>
        </div>
        @if (question(); as question) {
          <p class="dg-view-question" [id]="id + 'question'">{{ question }}</p>
        }
        @switch (panel()?.kind) {
          @case ('list') {
            <ul class="dg-view-list" aria-label="Views">
              @for (view of list(); track view.name) {
                <li [class.dg-view-active]="view.active">
                  <button
                    type="button"
                    class="dg-view-pick"
                    [attr.aria-current]="view.active ? 'true' : null"
                    [attr.data-dg-focus]="view.active ? '' : null"
                    (click)="pick(view.value)"
                  >
                    <cds-icon shape="check" size="14" aria-hidden="true"></cds-icon>
                    <span class="dg-view-name">{{ view.name }}</span>
                  </button>
                  @if (view.value !== null) {
                    <button
                      type="button"
                      class="dg-view-tool"
                      title="Rename"
                      [attr.aria-label]="'Rename ' + view.name"
                      (click)="open({ kind: 'rename', view: view.name })"
                    >
                      <cds-icon shape="pencil" size="14" aria-hidden="true"></cds-icon>
                    </button>
                    <button
                      type="button"
                      class="dg-view-tool"
                      title="Delete"
                      [attr.aria-label]="'Delete ' + view.name"
                      (click)="open({ kind: 'delete', view: view.name })"
                    >
                      <cds-icon shape="trash" size="14" aria-hidden="true"></cds-icon>
                    </button>
                  }
                </li>
              }
            </ul>
          }
          @case ('unsaved') {
            <div class="dg-view-buttons">
              <button type="button" class="btn btn-sm btn-primary" data-dg-focus (click)="saveThenGo()">Save</button>
              <button type="button" class="btn btn-sm btn-outline" (click)="go()">Discard</button>
              <button type="button" class="btn btn-sm btn-link" (click)="close()">Cancel</button>
            </div>
          }
          @case ('delete') {
            <div class="dg-view-buttons">
              <button type="button" class="btn btn-sm btn-primary" (click)="confirmDelete()">Delete</button>
              <button type="button" class="btn btn-sm btn-link" data-dg-focus (click)="close()">Cancel</button>
            </div>
          }
          @default {
            <form class="dg-view-form" (submit)="submitName($event, nameInput.value)">
              <label [for]="id + 'name'">Name</label>
              <input
                #nameInput
                type="text"
                autocomplete="off"
                data-dg-focus
                [id]="id + 'name'"
                [attr.maxlength]="maxLength"
                [value]="renaming() ?? ''"
                [attr.aria-invalid]="error() ? 'true' : null"
                [attr.aria-describedby]="error() ? id + 'error' : null"
                (input)="error.set(null)"
              />
              @if (error(); as error) {
                <span class="dg-view-error" [id]="id + 'error'">{{ error }}</span>
              }
              <div class="dg-view-buttons">
                <button type="submit" class="btn btn-sm btn-primary">{{ renaming() ? 'Rename' : 'Save' }}</button>
                <button type="button" class="btn btn-sm btn-link" (click)="close()">Cancel</button>
              </div>
            </form>
          }
        }
      </div>
    </ng-template>
  `,
})
export class ViewMenu {
  /** The saved views' names (Default left out). */
  readonly names = input<string[]>([]);
  /** The view in use, `null` for Default. */
  readonly active = input<string | null>(null);
  /** Whether there are changes picking another view would lose. */
  readonly unsaved = input(false);
  /** Why a name can't be used, or `null`; the second argument is the view being renamed. */
  readonly nameError = input.required<(name: string, renaming?: string) => string | null>();
  /** The theme in effect at the grid: the panel renders in the overlay, outside it. */
  readonly theme = input<string | null>(null);

  readonly picked = output<string | null>();
  /** Save into the view in use. */
  readonly saved = output<void>();
  readonly savedAs = output<string>();
  readonly renamed = output<{ from: string; to: string }>();
  readonly deleted = output<string>();

  protected readonly panel = signal<Panel | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly id = `dg-view-${nextId++}-`;
  protected readonly maxLength = VIEW_NAME_MAX;
  protected readonly activeName = computed(() => this.active() ?? DEFAULT_VIEW);
  protected readonly list = computed(() => [
    { name: DEFAULT_VIEW, value: null, active: this.active() === null },
    ...this.names().map(name => ({ name, value: name, active: name === this.active() })),
  ]);
  /** The view being renamed, if that's what the panel is for. */
  protected readonly renaming = computed(() => {
    const panel = this.panel();
    return panel?.kind === 'rename' ? panel.view : undefined;
  });
  protected readonly title = computed(() => {
    const titles = {
      list: 'Views',
      name: 'Save view as',
      rename: 'Rename view',
      delete: 'Delete view',
      unsaved: 'Unsaved changes',
    };
    return titles[this.panel()?.kind ?? 'list'];
  });
  protected readonly question = computed(() => {
    const panel = this.panel();
    if (panel?.kind === 'delete') return `Delete “${panel.view}”? This can’t be undone.`;
    if (panel?.kind !== 'unsaved') return null;
    return this.active() === null
      ? 'Save your changes as a new view first?'
      : `Save your changes to “${this.activeName()}” first?`;
  });

  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  ];

  private readonly injector = inject(Injector);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly document = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.ownerDocument;
  private readonly triggerButton = viewChild.required<ElementRef<HTMLButtonElement>>('triggerButton');
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');
  /** What had focus when the panel opened (the picker, or the toolbar's Save or Save as): focus returns there. */
  private opener: HTMLElement | null = null;

  /** Asks for a name to save under: Save as, and Save while Default is in use. */
  askName(): void {
    this.open({ kind: 'name' });
  }

  protected open(panel: Panel): void {
    if (!this.panel()) this.opener = this.document.activeElement as HTMLElement | null;
    this.error.set(null);
    this.panel.set(panel);
    // Each step of the panel starts at its own control. A task later, so a screen reader hears the dialog first.
    this.afterRender(() =>
      setTimeout(() => {
        const target = this.box()?.nativeElement.querySelector<HTMLElement>('[data-dg-focus]');
        target?.focus();
        if (target instanceof HTMLInputElement) target.select();
      }),
    );
  }

  protected close(): void {
    if (!this.panel()) return;
    this.panel.set(null);
    const opener = this.opener;
    this.opener = null;
    // Save is disabled once there's nothing left to save, and can't take the focus: the picker then.
    this.afterRender(() => {
      const usable = opener?.isConnected && opener !== this.document.body && !opener.matches(':disabled');
      (usable ? opener : this.triggerButton().nativeElement).focus();
    });
  }

  protected pick(view: string | null): void {
    if (view === this.active()) this.close();
    else if (this.unsaved()) this.open({ kind: 'unsaved', next: view });
    else this.goTo(view);
  }

  /** Unsaved changes: save them, then on to the picked view. From Default that needs a name first. */
  protected saveThenGo(): void {
    const panel = this.panel();
    if (panel?.kind !== 'unsaved') return;
    if (this.active() === null) {
      this.open({ kind: 'name', next: panel.next });
      return;
    }
    this.saved.emit();
    this.goTo(panel.next);
  }

  /** Unsaved changes: drop them. */
  protected go(): void {
    const panel = this.panel();
    if (panel?.kind === 'unsaved') this.goTo(panel.next);
  }

  protected confirmDelete(): void {
    const panel = this.panel();
    if (panel?.kind !== 'delete') return;
    this.deleted.emit(panel.view);
    this.close();
  }

  protected submitName(event: Event, name: string): void {
    event.preventDefault();
    const panel = this.panel();
    if (panel?.kind !== 'name' && panel?.kind !== 'rename') return;
    const error = this.nameError()(name, this.renaming());
    this.error.set(error);
    if (error) {
      void this.announcer.announce(error, 'assertive');
      this.document.getElementById(`${this.id}name`)?.focus();
      return;
    }
    if (panel.kind === 'rename') {
      this.renamed.emit({ from: panel.view, to: name });
    } else {
      this.savedAs.emit(name);
      if (panel.next !== undefined) this.picked.emit(panel.next);
    }
    this.close();
  }

  private goTo(view: string | null): void {
    this.picked.emit(view);
    this.close();
  }

  private afterRender(run: () => void): void {
    afterNextRender(run, { injector: this.injector });
  }
}
