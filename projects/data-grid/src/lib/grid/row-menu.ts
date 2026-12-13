import { CdkConnectedOverlay, ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ClrIcon } from '@clr/angular/icon';
import { RowActionView } from './cells';
import { GridRowAction } from './data-grid.types';

/** Where the right-click menu is open: for which row and item, at which point. */
interface OpenMenu<T> {
  row: Element;
  item: T;
  x: number;
  y: number;
  /** Focus goes back here when the menu closes with Escape or a pick (opened from the keyboard). */
  returnFocus: HTMLElement | null;
}

/** How long after a key opened the menu the browser's own contextmenu event for it may come (ms). */
const KEY_EVENT_WINDOW = 500;

/** Class on the row whose menu is open: it stays highlighted (data-grid.scss). */
const OPEN_ROW_CLASS = 'dg-context-row';

/**
 * Elements whose own browser menu matters more than ours: links (open in a new tab, copy the address) and
 * form fields (paste, spelling). Right-clicking them keeps the browser's menu.
 */
const NATIVE_MENU_TARGETS = 'a[href], input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * The row menu at the pointer (`rowContextMenu`): right-click a row, or press the Menu key or Shift+F10 in it,
 * for the same entries as its Actions button. The grid hands the rows' events here (right-clicks before
 * appfx's own row handler sees them, see DataGrid.catchRowMenuEvents).
 *
 * The browser's own menu stays for links, form fields, text selected in the row, and Shift+right-click (as
 * in Firefox, where it skips the page's menu anyway).
 *
 * Rows are found by element: Clarity reuses row elements (with virtual scrolling, all the time), so each
 * row's Actions cell records which item it holds in `rowItems` on every render (see RowActionsCell).
 */
@Component({
  selector: 'dg-row-menu',
  imports: [OverlayModule, ClrIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin()"
      [cdkConnectedOverlayOpen]="!!menu()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      (overlayOutsideClick)="onOutsideClick($event)"
      (overlayKeydown)="onMenuKey($event)"
      (detach)="close(false)"
    >
      <div
        #panel
        class="dg-column-menu dg-row-menu"
        role="menu"
        [attr.cds-theme]="theme()"
        [attr.aria-label]="menuLabel()"
      >
        @if (title(); as title) {
          <div class="dg-row-menu-title" aria-hidden="true" [title]="title">{{ title }}</div>
        }
        <!-- Positions in the whole menu: Chrome counts each part between dividers apart. -->
        @for (action of actions(); track $index; let i = $index, count = $count) {
          @if (action.separatorBefore) {
            <div class="dg-row-menu-divider" role="separator"></div>
          }
          <button
            type="button"
            class="dg-row-menu-item"
            role="menuitem"
            tabindex="-1"
            [attr.aria-posinset]="i + 1"
            [attr.aria-setsize]="count"
            (click)="pick(action)"
          >
            @if (action.iconView; as icon) {
              <cds-icon [shape]="icon.name" [status]="icon.status!" [solid]="icon.solid" size="16" aria-hidden="true"></cds-icon>
            }
            {{ action.label }}
          </button>
        }
      </div>
    </ng-template>
  `,
})
export class RowMenu<T> {
  /** The entries: the grid's `rowActions`, icons resolved. */
  readonly actions = input<RowActionView<T>[]>([]);
  /** Which item each row element holds, kept up to date by the rows' Actions cells. */
  readonly rowItems = input.required<WeakMap<Element, T>>();
  /** Names the row: the menu's title, and its accessible name ("Actions for Ana Santos"). */
  readonly rowLabel = input<((item: T) => string) | undefined>();
  readonly buttonLabel = input('Actions');
  /** The theme in effect at the grid: the menu renders in the overlay, outside it. */
  readonly theme = input<string | null>(null);
  /** An entry was picked for this item. */
  readonly picked = output<{ action: GridRowAction<T>; item: T }>();

  protected readonly menu = signal<OpenMenu<T> | null>(null);
  protected readonly origin = computed(() => {
    const menu = this.menu();
    return { x: menu?.x ?? 0, y: menu?.y ?? 0 };
  });
  protected readonly title = computed(() => {
    const menu = this.menu();
    return menu ? (this.rowLabel()?.(menu.item) ?? '') : '';
  });
  protected readonly menuLabel = computed(() =>
    this.title() ? `${this.buttonLabel()} for ${this.title()}` : this.buttonLabel(),
  );

  /** Down and right of the pointer, flipping up and/or left where the screen ends. */
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'top' },
    { originX: 'start', originY: 'top', overlayX: 'end', overlayY: 'top' },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom' },
    { originX: 'start', originY: 'top', overlayX: 'end', overlayY: 'bottom' },
  ];

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly overlay = viewChild(CdkConnectedOverlay);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  /** When the menu last opened from the Menu key or Shift+F10 (event time). */
  private keyboardOpenedAt = -Infinity;

  constructor() {
    // Scrolling moves the row out from under the menu: close it. Any scroll but the menu's own, caught in
    // the capture phase because scroll events don't bubble (the rows scroll in Clarity's own box).
    effect(onCleanup => {
      if (!this.menu()) return;
      const document = this.host.nativeElement.ownerDocument;
      const onScroll = (event: Event): void => {
        if (!this.panel()?.nativeElement.contains(event.target as Node)) this.close(false);
      };
      document.addEventListener('scroll', onScroll, { capture: true, passive: true });
      onCleanup(() => document.removeEventListener('scroll', onScroll, { capture: true }));
    });
    inject(DestroyRef).onDestroy(() => this.close(false));
  }

  /** A right-click in the grid's body: opens the menu at the pointer, or leaves the browser's menu be. */
  onContextMenu(event: MouseEvent): void {
    // The browser's own event for the key that just opened the menu (some send it even so): already open.
    if (this.menu() && event.timeStamp - this.keyboardOpenedAt < KEY_EVENT_WINDOW) {
      event.preventDefault();
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const row = target?.closest('clr-dg-row');
    if (!target || !row || event.shiftKey || !this.actions().length || this.wantsNativeMenu(target, row)) {
      this.close(false);
      return;
    }
    if (!this.rowItems().has(row)) {
      this.close(false);
      return;
    }
    event.preventDefault();
    // A context menu from the keyboard (Windows sends one for the Menu key) has no pointer position.
    const fromKeyboard = event.clientX === 0 && event.clientY === 0;
    this.open(row, target, fromKeyboard ? null : { x: event.clientX, y: event.clientY });
  }

  /** The Menu key or Shift+F10 in a row: the menu opens under the focused cell. */
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    const row = target?.closest('clr-dg-row');
    if (!target || !row || !this.actions().length || !this.rowItems().has(row)) return;
    if (target.matches(NATIVE_MENU_TARGETS)) return;
    // Also keeps the browser from sending its own contextmenu event for the key.
    event.preventDefault();
    this.keyboardOpenedAt = event.timeStamp;
    this.open(row, target, null);
  }

  /** Closes the menu; with `restoreFocus`, focus goes back where it was when it opened from the keyboard. */
  close(restoreFocus: boolean): void {
    const menu = this.menu();
    if (!menu) return;
    menu.row.classList.remove(OPEN_ROW_CLASS);
    this.menu.set(null);
    if (restoreFocus && menu.returnFocus?.isConnected) menu.returnFocus.focus();
  }

  protected pick(action: RowActionView<T>): void {
    const menu = this.menu();
    if (!menu) return;
    this.close(true);
    this.picked.emit({ action, item: menu.item });
  }

  /**
   * A click outside closes the menu, but not a right-click on a row of this grid: `onContextMenu` takes that
   * one (moves the menu to the new row, or closes it for the browser's menu).
   */
  protected onOutsideClick(event: MouseEvent): void {
    const grid = this.host.nativeElement.closest('.dg-data-grid');
    const row = event.target instanceof Element ? event.target.closest('clr-dg-row') : null;
    if (event.type === 'contextmenu' && row && grid?.contains(row)) return;
    this.close(false);
  }

  /** Arrow keys, Home and End move through the entries; Escape and Tab close the menu. */
  protected onMenuKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(true);
      return;
    }
    if (event.key === 'Tab') {
      this.close(true);
      return;
    }
    const items = this.menuItems();
    if (!items.length) return;
    const index = items.indexOf(this.host.nativeElement.ownerDocument.activeElement as HTMLElement);
    const last = items.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowUp: index <= 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const next = moves[event.key] ?? -1;
    if (next < 0) return;
    event.preventDefault();
    items[next].focus();
  }

  private open(row: Element, target: Element, point: { x: number; y: number } | null): void {
    const item = this.rowItems().get(row) as T;
    const current = this.menu();
    current?.row.classList.remove(OPEN_ROW_CLASS);
    row.classList.add(OPEN_ROW_CLASS);
    const at = point ?? bottomLeft(target);
    const active = this.host.nativeElement.ownerDocument.activeElement;
    this.menu.set({
      row,
      item,
      ...at,
      // Opened from a cell that had focus (the keyboard): back there afterwards. From the mouse, only if
      // focus was in this row anyway.
      returnFocus: active instanceof HTMLElement && row.contains(active) ? active : (current?.returnFocus ?? null),
    });
    // Focus the first entry once the panel is there, so the arrow keys and Enter work at once. A task later, as
    // Clarity's dropdown does: focused in the same render, NVDA heard the entry before the menu opening, took
    // the menu for the focus, and used the first Escape for itself (user's test: two Escapes to close it).
    afterNextRender(
      () => {
        this.overlay()?.overlayRef?.updatePosition();
        setTimeout(() => {
          if (this.menu()) this.menuItems()[0]?.focus();
        });
      },
      { injector: this.injector },
    );
  }

  private menuItems(): HTMLElement[] {
    return Array.from(this.panel()?.nativeElement.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  }

  /** Text selected in the row (to copy it) or a link or field under the pointer: the browser's menu. */
  private wantsNativeMenu(target: Element, row: Element): boolean {
    if (target.closest(NATIVE_MENU_TARGETS)) return true;
    const selection = target.ownerDocument.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount || !selection.toString().trim()) return false;
    return selection.getRangeAt(0).intersectsNode(row);
  }
}

/** Under the element, at its left edge: where a keyboard-opened menu goes. */
function bottomLeft(element: Element): { x: number; y: number } {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.bottom };
}
