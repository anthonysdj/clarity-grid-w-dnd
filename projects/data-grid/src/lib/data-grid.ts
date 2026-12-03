import { A11yModule } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  OnInit,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  AppfxDatagridModule,
  ColumnDefinition,
  DatagridComponent,
  GridFooterModel,
  GridLayoutModel,
} from '@clr/addons/datagrid';
import { ClrCheckboxModule } from '@clr/angular/forms/checkbox';
import { angleIcon, ClarityIcons, ClrIcon, cogIcon, refreshIcon, windowCloseIcon } from '@clr/angular/icon';
import { ContentCell, ContentCellConfig, resolveIcon, RowActionsCell, RowActionsConfig } from './cells';
import {
  GridColumn,
  GridColumnState,
  GridRowAction,
  GridRowActionEvent,
  GridRowColor,
  GridSelection,
} from './data-grid.types';

ClarityIcons.addIcons(angleIcon, cogIcon, refreshIcon, windowCloseIcon);

/** uid of the sticky right-hand column: row menus, with the column menu (cog) in its header. */
const ACTIONS_ID = '__actions';

/**
 * A Clarity datagrid with the usual setup done for you: drag-to-reorder columns (saved if you give a
 * `storageKey`), a cog menu to show and hide columns, an Actions menu on each row, a fixed header and footer
 * with only the rows scrolling, and columns that keep their width (the grid scrolls sideways instead).
 *
 * ```html
 * <dg-data-grid
 *   [items]="employees()"
 *   [columns]="columns"
 *   trackBy="id"
 *   storageKey="employee-grid"
 *   [rowActions]="rowActions"
 *   (rowAction)="onRowAction($event)"
 * />
 * ```
 *
 * The grid fills its own box, so give it a height: `height: 600px`, or `flex: 1` in a flex column.
 */
@Component({
  selector: 'dg-data-grid',
  imports: [AppfxDatagridModule, OverlayModule, A11yModule, ClrCheckboxModule, ClrIcon],
  templateUrl: './data-grid.html',
  styleUrl: './data-grid.scss',
  // The styles reach into Clarity's own elements, so they can't be encapsulated. They're all scoped to
  // the `dg-data-grid` class on the host (and the column menu's own class in the overlay).
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'dg-data-grid',
    // While the slider moves, liveFontSize changes the text at once; the grid re-renders on release.
    '[style.--dg-font-size]': "liveFontSize() ? liveFontSize() + 'px' : null",
    // Loading with rows on screen: they stay, dimmed, under a progress bar (data-grid.scss).
    '[class.dg-loading]': 'loading()',
    '[attr.aria-busy]': 'loading()',
  },
})
export class DataGrid<T> implements OnInit {
  // ---- Data ----------------------------------------------------------------------------------

  /** The rows. */
  readonly items = input.required<T[]>();
  /**
   * The columns, in their default order. Not `input.required`: the public `columnState()` can be read
   * from a template before this input is set (a toolbar above the grid), and a required input throws then.
   */
  readonly columns = input<GridColumn<T>[]>([]);
  /** The property that identifies a row, e.g. `'id'`. Keeps selection stable when `items` changes. */
  readonly trackBy = input<keyof T & string>();
  /**
   * Loading: a progress bar under the header, rows dimmed and not clickable, and the Refresh button
   * disabled with its icon spinning. With no rows yet, Clarity's spinner instead.
   */
  readonly loading = input(false);
  /**
   * Shows a Refresh button in the footer, which emits `(refresh)`: re-fetch there, with `loading` set
   * while it runs. The grid doesn't fetch anything itself.
   */
  readonly refreshButton = input(false, { transform: booleanAttribute });
  /** The Refresh button was clicked. */
  readonly refresh = output<void>();

  // ---- Columns -------------------------------------------------------------------------------

  /** Save the user's column order in localStorage under this key. Without it, the order isn't saved. */
  readonly storageKey = input<string>();
  /** Show the cog that lets the user show and hide columns. */
  readonly columnMenu = input(true);

  // ---- Rows ----------------------------------------------------------------------------------

  /** Entries for each row's Actions menu. Without any, rows have no menu. */
  readonly rowActions = input<GridRowAction<T>[]>([]);
  /** Text of each row's menu button. */
  readonly rowActionsLabel = input('Actions');
  /** Names a row for screen readers, e.g. `e => e.name` reads "Actions for Ana Santos". */
  readonly rowLabel = input<(item: T) => string>();
  /**
   * Tints rows from their data, e.g. `e => !e.isRead && 'blue'` for new items. Return a `GridRowColor`, or
   * nothing for the normal background. Checked on every change detection, so it follows changes to the
   * items (replaced or edited in place). Selected rows keep the selection colour.
   */
  readonly rowColor = input<(item: T) => GridRowColor | null | undefined | false>();
  /** Fires when the user picks an entry from a row's menu. */
  readonly rowAction = output<GridRowActionEvent<T>>();

  /** `'single'` or `'multi'` adds a checkbox/radio column. */
  readonly selection = input<GridSelection>('none');
  /** The selected rows. Bind it two-way: `[(selected)]="selected"`. */
  readonly selected = model<T[]>([]);

  // ---- Font size -----------------------------------------------------------------------------

  /**
   * Cell text size in px; headers and footer scale with it. `null` keeps Clarity's own size. The user
   * changes it with the slider in the cog menu; it's saved when there's a `storageKey`. Bind it two-way
   * to control it yourself: `[(fontSize)]`.
   */
  readonly fontSize = model<number | null>(null);
  protected readonly fontSizeMin = 10;
  protected readonly fontSizeMax = 24;
  /** Follows `fontSize`, and the slider while it's being dragged. Drives the CSS (see host). */
  protected readonly liveFontSize = linkedSignal(() => this.fontSize());
  /** The theme's cell font size in px, measured after render: where the slider starts and resets to. */
  protected readonly defaultFontSize = signal(13);

  // ---- Paging --------------------------------------------------------------------------------

  readonly pageSize = input(25);
  readonly pageSizeOptions = input<number[]>([10, 25, 50, 100]);

  // ---- Public state --------------------------------------------------------------------------

  /** The columns as the user has them now: order, labels and hidden state (actions column left out). */
  readonly columnState = computed<GridColumnState[]>(() =>
    this.managedColumns().map(c => ({ id: c.uid!, label: this.labelOf(c), hidden: !!c.hidden })),
  );

  ngOnInit(): void {
    // Inputs are set by now, so storageKey is known.
    const saved = Number(this.readStorage(this.fontSizeKey()));
    if (saved >= this.fontSizeMin && saved <= this.fontSizeMax) this.fontSize.set(saved);
  }

  /** Back to the default column order, visibility, sort and widths, and forget the saved order. */
  resetColumns(): void {
    this.writeSavedOrder(null);
    // Reuse the definitions the grid already holds: put them back in the default order with the default
    // visibility, like a drag does. Fresh definition objects (or a whole new grid) leave Clarity's
    // per-column state out of step, so rows stop lining up with the header, or are slow to rebuild.
    const current = new Map(this.gridColumns().map(c => [c.uid, c]));
    this.gridColumns.set(
      this.buildColumns([]).map(fresh => {
        const existing = current.get(fresh.uid);
        if (!existing) return fresh;
        existing.hidden = fresh.hidden;
        // appfx keeps the current sort in defaultSortOrder and binds `defaultSortOrder || UNSORTED` to
        // Clarity, so putting the default back clears the sort and its arrow (or restores a default sort).
        existing.defaultSortOrder = fresh.defaultSortOrder;
        // appfx also keeps a width the user dragged to on the definition.
        existing.width = fresh.width;
        return existing;
      }),
    );
    // Once the new order and sort are rendered, measure the columns from scratch.
    afterNextRender(() => this.remeasureColumns(), { injector: this.injector });
  }

  // ---- Internals -----------------------------------------------------------------------------

  protected readonly layoutModel: GridLayoutModel = { stretchToParentHeight: true };
  /** The built-in "Manage Columns" footer button is replaced by the cog in the header. */
  protected readonly footerModel: GridFooterModel = { showFooter: true, hideColumnToggle: true };

  // The actions cell is also what tints its row (appfx has no row hook), so rowColor needs the column too.
  private readonly hasActionsColumn = computed(
    () => this.columnMenu() || this.rowActions().length > 0 || !!this.rowColor(),
  );

  /** The row menu's entries with icons resolved once (not per row). */
  private readonly rowActionViews = computed(() =>
    this.rowActions().map(action => ({ ...action, iconView: resolveIcon(action.icon) })),
  );

  /** Built once, so the grid sees the same definition every time. */
  private readonly actionsColumn: ColumnDefinition<T> = {
    uid: ACTIONS_ID,
    displayName: 'Actions',
    field: '',
    hideable: false,
    // Fits the "Actions ▾" button. Set here because Clarity only measures the header, which holds the cog.
    width: '112px',
    columnRenderer: RowActionsCell,
    columnRendererConfig: {
      actions: this.rowActionViews,
      rowLabel: this.rowLabel,
      buttonLabel: this.rowActionsLabel,
      rowColor: this.rowColor,
      onAction: (action, item) => {
        action.run?.(item);
        this.rowAction.emit({ action: action.id ?? action.label, item });
      },
    } satisfies RowActionsConfig<T>,
  };

  /** What the grid renders. Rebuilt (from the saved order) when the `columns` input changes. */
  protected readonly gridColumns = linkedSignal(() => this.buildColumns(this.readSavedOrder()));

  /** Columns listed in the cog menu: every one except the actions column. */
  /** Full labels by column id. The grid's `displayName` is the short label where there is one. */
  private readonly fullLabels = computed(
    () => new Map(this.columns().map(c => [c.id ?? c.field, c.label ?? humanize(c.field)] as const)),
  );
  /** Full labels by short label, to put back on the header cells (see decorateHeaders). */
  private readonly labelsByShortLabel = computed(
    () =>
      new Map(
        this.columns()
          .filter(c => c.shortLabel)
          .map(c => [c.shortLabel!, c.label ?? humanize(c.field)] as const),
      ),
  );

  protected labelOf(column: ColumnDefinition<T>): string {
    return this.fullLabels().get(column.uid!) ?? column.displayName;
  }

  protected readonly managedColumns = computed(() => this.gridColumns().filter(c => c.uid !== ACTIONS_ID));
  protected readonly visibleCount = computed(() => this.managedColumns().filter(c => !c.hidden).length);
  protected readonly allVisible = computed(() => this.managedColumns().every(c => !c.hidden));

  protected readonly columnMenuOpen = signal(false);
  protected readonly columnMenuPositions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
  ];

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly gridSettings = viewChild<ElementRef<HTMLElement>>('gridSettings');
  private readonly columnMenuOverlay = viewChild(CdkConnectedOverlay);
  private readonly datagrid = viewChild(DatagridComponent);
  private readonly injector = inject(Injector);

  constructor() {
    // A new font size changes how wide the columns need to be. Clarity can measure them again in place
    // (`resize()` clears the widths it set and keeps ones the user dragged); alignCells then updates the
    // rows. Much faster than re-creating the grid, and the open cog menu stays open. Skips the first run:
    // the grid measures itself when it first renders.
    let firstRun = true;
    effect(() => {
      this.fontSize();
      if (firstRun) {
        firstRun = false;
        return;
      }
      afterNextRender(
        () => {
          this.datagrid()?.resize();
          // Columns may have changed width, moving the cog: keep the open menu next to it.
          this.columnMenuOverlay()?.overlayRef?.updatePosition();
        },
        { injector: this.injector },
      );
    });

    // appfx-datagrid has no slot for header content, so the cog is rendered in this template and moved
    // into the actions column's header cell. Header cells get re-created (reordering, hiding columns),
    // so watch the grid and move it back whenever it's no longer there.
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.defaultFontSize.set(measureBaseFontSize(this.host.nativeElement));
      this.decorateHeaders();
      const observer = new MutationObserver(() => this.decorateHeaders());
      // Style changes too: Clarity sets column widths as inline styles (when it measures, or the user
      // resizes a column), and the body cells have to follow (see alignCells).
      observer.observe(this.host.nativeElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style'],
      });
      // Size changes without DOM changes: when the grid gets wider (browser resize), Clarity's headers stretch
      // to fill it (flex-grow), which no mutation reports, so the body cells would keep the old widths.
      this.resizeObserver = new ResizeObserver(() => this.decorateHeaders());
      this.resizeObserver.observe(this.host.nativeElement);
      this.decorateHeaders();
      destroyRef.onDestroy(() => {
        observer.disconnect();
        this.resizeObserver?.disconnect();
      });
    });
  }

  /** After a column is dragged (or moved with the keyboard) to a new position. */
  protected onColumnOrderChange(event: { columns: ColumnDefinition<any>[] }): void {
    const columns = event.columns as ColumnDefinition<T>[];
    const actionsIndex = columns.findIndex(c => c.uid === ACTIONS_ID);
    if (actionsIndex !== -1 && actionsIndex !== columns.length - 1) {
      // The actions column is pinned to the right edge, so put it back at the end. A new array is
      // needed so the grid re-renders the columns in this order.
      this.gridColumns.set([...columns.filter(c => c.uid !== ACTIONS_ID), this.actionsColumn]);
    } else {
      // Keep the array the grid already holds, so binding it back doesn't re-render the grid.
      this.gridColumns.set(columns);
    }
    this.writeSavedOrder(this.managedColumns().map(c => c.uid!));
  }

  /** On release of the slider (or reset, with `null`): keep the size and re-render the grid at it. */
  protected commitFontSize(size: number | null): void {
    if (size === this.defaultFontSize()) size = null;
    this.liveFontSize.set(size);
    this.fontSize.set(size);
    this.writeStorage(this.fontSizeKey(), size === null ? null : String(size));
  }

  protected toggleColumn(column: ColumnDefinition<T>, visible: boolean): void {
    // The grid wants the definition changed in place, then a new array.
    column.hidden = !visible;
    this.gridColumns.set([...this.gridColumns()]);
  }

  protected showAllColumns(): void {
    this.gridColumns().forEach(c => (c.hidden = false));
    this.gridColumns.set([...this.gridColumns()]);
  }

  /** Space and Enter on the cog must not reach the header, which would grab the column to move it. */
  protected stopHeaderKeys(event: KeyboardEvent): void {
    if (event.key === ' ' || event.key === 'Enter') {
      event.stopPropagation();
    }
  }

  /**
   * Back to measured widths. Clarity remembers a width the user dragged a column to in that column's
   * header (and keeps forcing it), so the header views have to be re-created. appfx has exactly that:
   * `rebuildColumnViews` re-creates column and cell views, binds sort/filter/width back from the
   * definitions and re-measures. It's private in its typings, so call it guarded, and fall back to the
   * public `resize()` (re-measures, but keeps dragged widths) if a later appfx renames it.
   */
  private remeasureColumns(): void {
    const grid = this.datagrid() as unknown as
      | { rebuildColumnViews?: (visible: ColumnDefinition<T>[]) => void; resize(): void }
      | undefined;
    if (!grid) return;
    if (typeof grid.rebuildColumnViews === 'function') {
      grid.rebuildColumnViews(this.gridColumns().filter(c => !c.hidden));
    } else {
      grid.resize();
    }
  }

  /** Header changes appfx-datagrid has no option for. Runs again whenever the grid's DOM changes. */
  /** Re-aligns the body when header cells change size (see the constructor). */
  private resizeObserver?: ResizeObserver;

  private decorateHeaders(): void {
    // Real header cells only. While a column is dragged, CDK adds a copy of it to the header row (appfx sets
    // the preview container to 'parent'), as its last cell, plus a placeholder where it was. Counting the
    // copy would make it "the last header": it would get the cog and lose its title, so you'd drag the cog.
    const headerCells = this.host.nativeElement.querySelectorAll<HTMLElement>(
      '.datagrid-header .datagrid-row-scrollable > clr-dg-column:not(.cdk-drag-preview, .cdk-drag-placeholder)',
    );
    this.showFullLabels(headerCells);
    this.placeGridSettings(headerCells);
    this.alignCells(headerCells);
    this.observeHeaderSizes(headerCells);
  }

  private observedHeaders = new Set<HTMLElement>();

  /** Header cells are re-created as columns change: watch the current ones, drop the ones that are gone. */
  private observeHeaderSizes(headerCells: NodeListOf<HTMLElement>): void {
    const observer = this.resizeObserver;
    if (!observer) return;
    const current = new Set(headerCells);
    for (const cell of this.observedHeaders) {
      if (!current.has(cell)) observer.unobserve(cell);
    }
    for (const cell of current) {
      if (!this.observedHeaders.has(cell)) observer.observe(cell);
    }
    this.observedHeaders = current;
  }

  /**
   * Gives every body cell the width of its header cell, so rows always line up with the header.
   *
   * Clarity hands each header's measured width to the cells by position, at several moments (rows
   * created, headers changed, columns re-measured). After drags, sorts and resets those get out of step,
   * and each row lays out its own way. Copying the header's rendered width onto the cells, whenever the
   * grid's DOM or a width changes, keeps them in line whatever Clarity's state is. `flex-basis`, not
   * `width`: Clarity sets `width` itself and clears it when it re-measures.
   */
  private alignCells(headerCells: NodeListOf<HTMLElement>): void {
    const rows = this.host.nativeElement.querySelectorAll<HTMLElement>(
      '.datagrid-rows .datagrid-row-scrollable > .datagrid-scrolling-cells',
    );
    if (!rows.length || !headerCells.length) return;
    // Read every width first, then write, so the browser lays out once.
    const flex = Array.from(headerCells, cell => `0 0 ${cell.getBoundingClientRect().width}px`);
    rows.forEach(row => {
      const cells = row.querySelectorAll<HTMLElement>(':scope > clr-dg-cell');
      if (cells.length !== flex.length) return;
      cells.forEach((cell, index) => {
        // Only write when it changes: each write is a style mutation that calls this again. Compared with
        // what we last wrote (a data attribute, not watched), since the browser may reformat style.flex.
        if (cell.dataset['dgFlex'] !== flex[index]) {
          cell.dataset['dgFlex'] = flex[index];
          cell.style.flex = flex[index];
        }
      });
    });
  }

  /**
   * Headers with a `shortLabel` get the full label as their tooltip (on the whole header cell) and as the
   * title's accessible name. Header cells are reused as columns move, so match them by their label text,
   * and clear what no longer applies.
   */
  private showFullLabels(headerCells: NodeListOf<HTMLElement>): void {
    const labels = this.labelsByShortLabel();
    headerCells.forEach(cell => {
      const title = cell.querySelector<HTMLElement>('.datagrid-column-title');
      if (!title) return;
      // Only the title's own text: it also holds the sort icon, whose SVG has text of its own.
      const text = Array.from(title.childNodes)
        .filter(node => node.nodeType === Node.TEXT_NODE)
        .map(node => node.textContent)
        .join('')
        .trim();
      const full = labels.get(text);
      if (full) {
        cell.title = full;
        cell.setAttribute('data-dg-full-label', '');
        title.setAttribute('aria-label', full);
      } else if (cell.hasAttribute('data-dg-full-label')) {
        // Only undo what this method set, never Clarity's own attributes.
        cell.removeAttribute('title');
        cell.removeAttribute('data-dg-full-label');
        title.removeAttribute('aria-label');
      }
    });
  }

  private placeGridSettings(headerCells: NodeListOf<HTMLElement>): void {
    if (!this.hasActionsColumn()) return;
    const actionsHeader = headerCells[headerCells.length - 1];
    if (!actionsHeader) return;
    // Clarity reuses header cells when columns move. A column dropped after the actions column is last for
    // a moment (until onColumnOrderChange puts the actions column back), so it gets tagged here; untag it,
    // or its title stays hidden like the actions column's.
    headerCells.forEach(cell => {
      if (cell !== actionsHeader) cell.classList.remove('dg-actions-column');
    });
    actionsHeader.classList.add('dg-actions-column');

    const settings = this.gridSettings()?.nativeElement;
    const target = actionsHeader.querySelector('.datagrid-column-flex') ?? actionsHeader;
    if (settings && settings.parentElement !== target) {
      target.appendChild(settings);
    }
  }

  /** Column definitions for the grid, in `savedOrder` (ids) where given, then any others. */
  private buildColumns(savedOrder: string[]): ColumnDefinition<T>[] {
    const defs = this.columns().map(toDefinition);
    const byId = new Map(defs.map(d => [d.uid!, d]));
    const ordered = [
      ...savedOrder.map(id => byId.get(id)).filter(d => d !== undefined),
      // Columns added since the order was saved go at the end.
      ...defs.filter(d => !savedOrder.includes(d.uid!)),
    ];
    return this.hasActionsColumn() ? [...ordered, this.actionsColumn] : ordered;
  }

  private readSavedOrder(): string[] {
    try {
      const saved = JSON.parse(this.readStorage(this.storageKey()) ?? '[]');
      return Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }

  private writeSavedOrder(order: string[] | null): void {
    this.writeStorage(this.storageKey(), order && JSON.stringify(order));
  }

  private fontSizeKey(): string | undefined {
    const key = this.storageKey();
    return key && `${key}-font-size`;
  }

  private readStorage(key: string | undefined): string | null {
    if (!key) return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  /** Stores `value` under `key`, or removes it for `null`. Does nothing without a key. */
  private writeStorage(key: string | undefined, value: string | null): void {
    if (!key) return;
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Storage can be unavailable (private mode); the setting just won't persist.
    }
  }
}

/** Turns the short `GridColumn` form into appfx-datagrid's `ColumnDefinition`. Always a fresh object. */
function toDefinition<T>(column: GridColumn<T>): ColumnDefinition<T> {
  // The per-field function types (value: T[K]) don't survive the generic; ContentCell passes the field's value.
  const content: ContentCellConfig<T> = {
    format: column.format as ContentCellConfig<T>['format'],
    link: column.link as ContentCellConfig<T>['link'],
    icon: column.icon as ContentCellConfig<T>['icon'],
    subtext: column.subtext as ContentCellConfig<T>['subtext'],
    each: column.each as ContentCellConfig<T>['each'],
    tag: column.tag,
  };
  const definition: ColumnDefinition<T> = {
    uid: column.id ?? column.field,
    displayName: column.shortLabel ?? column.label ?? humanize(column.field),
    field: column.field,
    hidden: column.hidden ?? false,
    hideable: column.hideable ?? true,
  };
  if (column.sortable ?? true) definition.sortAndFilterByField = column.field;
  if (column.width) definition.width = column.width;
  if (column.renderer) {
    definition.columnRenderer = column.renderer;
    definition.columnRendererConfig = column.rendererConfig;
  } else if (content.format || content.link || content.icon || content.subtext || content.each || content.tag) {
    definition.columnRenderer = ContentCell;
    definition.columnRendererConfig = content;
  }
  return { ...definition, ...column.options };
}

/**
 * The theme's cell font size in px (`--dg-base-font-size`, which the slider doesn't change),
 * measured on a probe inside the grid's host.
 */
function measureBaseFontSize(host: HTMLElement): number {
  const probe = document.createElement('span');
  probe.style.fontSize = 'var(--dg-base-font-size)';
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  host.appendChild(probe);
  const size = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  return Number.isFinite(size) && size > 0 ? Math.round(size) : 13;
}

/** `startDate` → "Start date", `first_name` → "First name". */
function humanize(field: string): string {
  const words = field
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
