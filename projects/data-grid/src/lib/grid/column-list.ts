import { moveItemInArray } from '@angular/cdk/drag-drop';
import { computed, WritableSignal } from '@angular/core';
import { ColumnDefinition } from '@clr/addons/datagrid';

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
 */
export class ColumnList<T> {
  /** Every column the user manages: all but the actions and pin columns, in the current order. */
  readonly managed = computed(() => this.columns().filter(c => c !== this.actions() && c !== this.pin()));

  /**
   * @param columns What the grid renders (it binds this signal).
   * @param actions The actions column when the grid has one.
   * @param pin The pin column when the grid has one.
   */
  constructor(
    private readonly columns: WritableSignal<ColumnDefinition<T>[]>,
    private readonly actions: () => ColumnDefinition<T> | null,
    private readonly pin: () => ColumnDefinition<T> | null = () => null,
  ) {}

  /** The grid's own array after a header drag (or keyboard move). Puts the pin and actions columns back in place. */
  adoptOrder(columns: ColumnDefinition<T>[]): void {
    const actions = this.actions();
    const pin = this.pin();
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
    column.hidden = !visible;
    this.columns.set([...this.columns()]);
  }

  showAll(): void {
    this.columns().forEach(c => (c.hidden = false));
    this.columns.set([...this.columns()]);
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
  }

  /**
   * Clears the header filter text of the column `uid`, or of every column. appfx's filter inputs only read the
   * text when they're created: the grid rebuilds the column views afterwards (see remeasureColumns).
   * Whether anything was cleared.
   */
  clearFilters(uid?: string): boolean {
    let cleared = false;
    for (const column of this.managed()) {
      if ((uid === undefined || column.uid === uid) && column.defaultFilterValue !== undefined) {
        column.defaultFilterValue = undefined;
        cleared = true;
      }
    }
    if (cleared) this.columns.set([...this.columns()]);
    return cleared;
  }

  /** The visible definitions, for appfx to rebuild its views from. */
  visible(): ColumnDefinition<T>[] {
    return this.columns().filter(c => !c.hidden);
  }

  private setManaged(managed: ColumnDefinition<T>[]): void {
    const actions = this.actions();
    const pin = this.pin();
    this.columns.set([...(pin ? [pin] : []), ...managed, ...(actions ? [actions] : [])]);
  }
}
