import { Directive } from '@angular/core';

/**
 * Marks content to show in the grid's toolbar, on the left (Refresh and the cog stay on the right), e.g.
 * status filter pills:
 *
 * ```html
 * <dg-data-grid [items]="rows()" [columns]="columns">
 *   <div dgToolbar>
 *     <button type="button" class="dg-pill" data-color="green" aria-pressed="true">
 *       Active <span class="dg-pill-count">12</span>
 *     </button>
 *   </div>
 * </dg-data-grid>
 * ```
 *
 * Import it next to `DataGrid`: the grid uses it to know there's toolbar content.
 */
@Directive({
  selector: '[dgToolbar]',
  host: { class: 'dg-toolbar-content' },
})
export class DataGridToolbar {}
