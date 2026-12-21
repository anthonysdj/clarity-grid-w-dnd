import { DecimalPipe, DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, input, untracked, viewChild } from '@angular/core';
import { PagedItems } from '../data/paged-items';

/**
 * The strip under the grid's footer (`pages`): how many rows are loaded, Load more, and Load all, which is Stop
 * while it runs (one button, so the keyboard focus stays on it). The buttons are centred, where the eye ends up
 * after the last row, and stay put while the text beside them changes.
 */
@Component({
  selector: 'dg-load-bar',
  imports: [DecimalPipe],
  template: `
    @let rows = pages();
    @let count = rows.items().length;
    <span #status class="dg-load-status" role="status" tabindex="-1">
      @if (rows.loadingMore()) {
        Loading… {{ rows.fetched() | number }} rows
      } @else if (rows.error()) {
        Couldn't load the rows. Try again.
      } @else if (!rows.loading()) {
        {{ rows.allLoaded() && count ? 'All ' : '' }}{{ count | number }} {{ count === 1 ? 'row' : 'rows' }} loaded
      }
    </span>
    @if (!rows.allLoaded()) {
      <div class="dg-load-buttons">
        <!-- aria-disabled, not disabled: that would drop the keyboard focus. loadMore() does nothing meanwhile. -->
        <button
          type="button"
          class="btn btn-sm btn-outline"
          [attr.aria-disabled]="rows.loading() || rows.loadingMore()"
          (click)="rows.loadMore()"
        >
          Load more
        </button>
        <button
          type="button"
          class="btn btn-sm btn-link dg-load-all"
          (click)="rows.loadingMore() ? rows.stop() : rows.loadAll()"
        >
          {{ rows.loadingMore() ? 'Stop' : 'Load all' }}
        </button>
      </div>
    }
  `,
  host: { class: 'dg-load-bar', '[class.dg-loading-more]': 'pages().loadingMore()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadBar {
  readonly pages = input.required<PagedItems<unknown>>();
  private readonly status = viewChild.required<ElementRef<HTMLElement>>('status');

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const document = inject(DOCUMENT);
    // The buttons go once everything is loaded (this runs just before): the text takes their focus.
    effect(() => {
      if (!this.pages().allLoaded()) return;
      untracked(() => {
        if (host.contains(document.activeElement)) this.status().nativeElement.focus();
      });
    });
  }
}
