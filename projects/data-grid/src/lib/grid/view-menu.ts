import { LiveAnnouncer } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ClrIcon } from '@clr/angular/icon';
import { DEFAULT_VIEW, VIEW_NAME_MAX } from '../settings/saved-views';
import { DialogPanel } from '../shared/dialog-panel';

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
  imports: [ClrIcon, DialogPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      #trigger
      type="button"
      class="btn btn-sm btn-outline dg-view-trigger"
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

    <dg-panel
      panelClass="dg-view-menu"
      [open]="!!panel()"
      [origin]="trigger"
      [label]="title()"
      [describedBy]="question() ? id + 'question' : null"
      (openChange)="close()"
    >
      <ng-template>
        <div class="dg-column-menu-header">
          <span role="heading" aria-level="3">{{ title() }}</span>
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
                    [attr.cdkFocusInitial]="view.active ? '' : null"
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
              <button type="button" class="btn btn-sm btn-primary" cdkFocusInitial (click)="saveThenGo()">Save</button>
              <button type="button" class="btn btn-sm btn-outline" (click)="go()">Discard</button>
              <button type="button" class="btn btn-sm btn-link" (click)="close()">Cancel</button>
            </div>
          }
          @case ('delete') {
            <div class="dg-view-buttons">
              <button type="button" class="btn btn-sm btn-primary" (click)="confirmDelete()">Delete</button>
              <button type="button" class="btn btn-sm btn-link" cdkFocusInitial (click)="close()">Cancel</button>
            </div>
          }
          @default {
            <form class="dg-view-form" (submit)="submitName($event, nameInput.value)">
              <label [for]="id + 'name'">Name</label>
              <input
                #nameInput
                type="text"
                autocomplete="off"
                cdkFocusInitial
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
      </ng-template>
    </dg-panel>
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

  private readonly announcer = inject(LiveAnnouncer);
  private readonly document = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.ownerDocument;
  private readonly dialog = viewChild.required(DialogPanel);

  /** Asks for a name to save under: Save as, and Save while Default is in use. */
  askName(): void {
    this.open({ kind: 'name' });
  }

  protected open(panel: Panel): void {
    const nextStep = !!this.panel();
    this.error.set(null);
    this.panel.set(panel);
    // Opening puts the focus in the panel; each step after that starts at its own control too.
    if (nextStep) this.dialog().focusContent();
  }

  protected close(): void {
    this.panel.set(null);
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
}
