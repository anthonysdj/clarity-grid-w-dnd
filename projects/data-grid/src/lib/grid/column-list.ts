import { moveItemInArray } from '@angular/cdk/drag-drop';
import { afterNextRender, AfterRenderRef, computed, inject, Injector, WritableSignal } from '@angular/core';
import { ColumnDefinition, DatagridComponent } from '@clr/addons/datagrid';
import { remeasureColumns } from './clarity-dom';

/** What ColumnList works with, besides the definitions. */
export interface ColumnListGrid<T> {
  /** The actions column when the grid has one. */
  actions(): ColumnDefinition<T> | null;
  /** The pin column when the grid has one. */
  pin(): ColumnDefinition<T> | null;
  /** appfx's grid, once it's on screen. */
  datagrid(): DatagridComponent<T> | undefined;
}

/**
 * The grid's column definitions, and the only way to change them. appfx and Clarity are particular:
 *
 * - Reuse the definitions the grid holds. Fresh objects leave Clarity's per-column state out of step, so rows
 *   stop lining up with the header.
 * - Change a definition in place, then set a new array: the new array is what makes the grid re-render.
 * - The actions column (if any) is always last: it's pinned to the right edge. The pin column (if any) is
 *   always first.
 * - After the header drag, keep the array appfx gives back when the order is already right, so binding it
 *   back doesn't re-render the grid.
 * - A header takes its filter text only when created, and keeps a dragged width; and a new header for a sorted
 *   column turns the sort around. So `restore()`, `clearFilters()` and showing a sorted column again also have
 *   appfx build its headers again, after the next render (see rebuildViews): nothing for the caller to do.
 *
 * appfx owns the width, sort and filter text: it keeps them on the definitions, changed in place.
 * Create it in an injection context.
 */
export class ColumnList<T> {
  /** Every column the user manages: all but the actions and pin columns, in the current order. */
  readonly managed = computed(() => this.columns().filter(c => c !== this.grid.actions() && c !== this.grid.pin()));

  private readonly injector = inject(Injector);
  /** The rebuild waiting for the next render. */
  private rebuild?: AfterRenderRef;

  /** @param columns What the grid renders (it binds this signal). */
  constructor(
    private readonly columns: WritableSignal<ColumnDefinition<T>[]>,
    private readonly grid: ColumnListGrid<T>,
  ) {}

  /** The grid's own array after a header drag (or keyboard move). Puts the pin and actions columns back in place. */
  adoptOrder(columns: ColumnDefinition<T>[]): void {
    const actions = this.grid.actions();
    const pin = this.grid.pin();
    const actionsOut = actions && columns.includes(actions) && columns[columns.length - 1] !== actions;
    const pinOut = pin && columns.includes(pin) && columns[0] !== pin;
    if (actionsOut || pinOut) {
      this.setManaged(columns.filter(c => c !== actions && c !== pin));
    } else {
      this.columns.set(columns);
    }
  }

  /** Moves a managed column from one position to another (the cog menu's drag, or ↑/↓). */
  move(from: number, to: number): void {
    if (from === to) return;
    const managed = [...this.managed()];
    moveItemInArray(managed, from, to);
    this.setManaged(managed);
  }

  setVisible(column: ColumnDefinition<T>, visible: boolean): void {
    this.show(visible ? [column] : [], visible ? [] : [column]);
  }

  showAll(): void {
    this.show(this.columns(), []);
  }

  /**
   * Back to `defaults` (fresh default definitions, in the default order): the definitions already held take
   * their order, visibility, sort, width and filter. appfx keeps the live sort in `defaultSortOrder` and a
   * dragged width and the filter text on the definition, so this clears them (or restores a default sort).
   */
  restore(defaults: ColumnDefinition<T>[]): void {
    const current = new Map(this.managed().map(c => [c.uid, c]));
    this.setManaged(
      defaults.map(fresh => {
        const existing = current.get(fresh.uid);
        if (!existing) return fresh;
        existing.hidden = fresh.hidden;
        existing.defaultSortOrder = fresh.defaultSortOrder;
        existing.width = fresh.width;
        existing.defaultFilterValue = fresh.defaultFilterValue as unknown;
        return existing;
      }),
    );
    this.rebuildViews();
  }

  /**
   * Clears the header filter text of the column `uid`, or of every column. Whether anything was cleared.
   */
  clearFilters(uid?: string): boolean {
    let cleared = false;
    for (const column of this.managed()) {
      if ((uid === undefined || column.uid === uid) && column.defaultFilterValue !== undefined) {
        column.defaultFilterValue = undefined;
        cleared = true;
      }
    }
    if (cleared) {
      this.columns.set([...this.columns()]);
      this.rebuildViews();
    }
    return cleared;
  }

  /**
   * After the next render, has appfx build its headers again from the definitions, sorted as they are now. In
   * that render, the header of a column that was sorted before can report its sort gone, and appfx then takes
   * the sort off every definition, one just restored too: it's put back first. By id, as the app may pass new
   * columns in the same render. Several changes before a render make one rebuild, with the last one's sort.
   */
  private rebuildViews(): void {
    const sorts = new Map(this.managed().map(c => [c.uid, c.defaultSortOrder]));
    this.rebuild?.destroy();
    this.rebuild = afterNextRender(
      () => {
        this.rebuild = undefined;
        for (const column of this.managed()) {
          if (sorts.has(column.uid)) column.defaultSortOrder = sorts.get(column.uid);
        }
        remeasureColumns(this.grid.datagrid(), this.columns().filter(c => !c.hidden));
      },
      { injector: this.injector },
    );
  }

  /**
   * Shows the columns in `shown` and hides those in `hidden`. Clarity builds a new header for a column shown
   * again, and a new header bound to a sort Clarity already has turns it around (ascending → descending): when a
   * column shown again is sorted, the headers are rebuilt.
   */
  private show(shown: ColumnDefinition<T>[], hidden: ColumnDefinition<T>[]): void {
    const sortedReturns = shown.some(c => c.hidden && !!c.defaultSortOrder);
    shown.forEach(c => (c.hidden = false));
    hidden.forEach(c => (c.hidden = true));
    this.columns.set([...this.columns()]);
    if (sortedReturns) this.rebuildViews();
  }

  private setManaged(managed: ColumnDefinition<T>[]): void {
    const actions = this.grid.actions();
    const pin = this.grid.pin();
    this.columns.set([...(pin ? [pin] : []), ...managed, ...(actions ? [actions] : [])]);
  }
}
