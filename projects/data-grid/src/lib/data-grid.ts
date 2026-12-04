import type { Observable } from 'rxjs';
import { A11yModule } from '@angular/cdk/a11y';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { CdkConnectedOverlay, ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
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
  untracked,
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
import {
  angleIcon,
  checkIcon,
  ClarityIcons,
  ClrIcon,
  cogIcon,
  dragHandleIcon,
  floppyIcon,
  refreshIcon,
  windowCloseIcon,
} from '@clr/angular/icon';
import { ContentCell, ContentCellConfig, resolveIcon, RowActionsCell, RowActionsConfig } from './cells';
import { DATA_GRID_STORAGE, parseSavedState, SavedGridState } from './grid-storage';
import { DataGridToolbar } from './toolbar';
import {
  GridColumn,
  GridColumnState,
  GridRowAction,
  GridRowActionEvent,
  GridRowColor,
  GridSelection,
  GridTheme,
} from './data-grid.types';

ClarityIcons.addIcons(
  angleIcon,
  checkIcon,
  cogIcon,
  dragHandleIcon,
  floppyIcon,
  refreshIcon,
  windowCloseIcon,
);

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
  imports: [
    AppfxDatagridModule,
    OverlayModule,
    A11yModule,
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    ClrCheckboxModule,
    ClrIcon,
  ],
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
    // Only when overridden: otherwise the grid follows the nearest cds-theme above it (see `theme`).
    '[attr.cds-theme]': 'theme() ?? null',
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

  /**
   * Remembers the user's settings under this key: column order, hidden columns, widths, sort, filter text
   * and font size. Give each grid in the app its own key (`'orders-grid'`, `'users-grid'`). Without it,
   * nothing is saved. Storage and an app-wide key prefix are set with `provideDataGridStorage()`.
   */
  readonly storageKey = input<string>();
  /**
   * When the settings are stored: `'auto'` on every change, or `'manual'` only when the user presses the
   * toolbar's **Save** button (or the app calls `save()`). Changes apply right away either way; in manual mode
   * a reload goes back to the last saved settings.
   */
  readonly saveMode = input<'auto' | 'manual'>('auto');
  /** Manual save mode: whether the settings differ from the stored ones. Enables the Save button. */
  readonly unsavedChanges = signal(false);
  protected readonly showSaveButton = computed(() => this.saveMode() === 'manual' && !!this.storageKey());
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

  /**
   * Your own value, saved and restored with the grid's settings (needs a `storageKey`), e.g. the status
   * filter picked in the toolbar: `[(extraState)]="filters"`. Anything JSON can hold. Restored when the
   * grid starts; "Reset all" leaves it alone (it's the app's).
   */
  readonly extraState = model<any>(undefined);

  /** The total shown with toolbar filters (search, pills, team member), e.g. for another language. */
  readonly filterTotalLabel = input<(shown: number, total: number) => string>(
    (shown, total) => `Showing ${shown} of ${total}`,
  );

  /**
   * @internal The toolbar filters (`<dg-filter-pills>`, `<dg-member-filter>`), by key: which rows each
   * lets through. The grid shows the rows all of them let through.
   */
  readonly toolbarRowFilters = signal<Record<string, (item: T) => boolean>>({});
  /** @internal What each toolbar filter picked, by key: saved and restored with the grid's settings. */
  readonly toolbarState = signal<Record<string, unknown>>({});

  /** @internal Sets (or with `null`, removes) a toolbar filter's row test. */
  setToolbarFilter(key: string, filter: ((item: T) => boolean) | null): void {
    this.toolbarRowFilters.update(({ [key]: _old, ...rest }) => (filter ? { ...rest, [key]: filter } : rest));
  }

  /** @internal Sets (or with `undefined`, removes) a toolbar filter's saved picks. */
  setToolbarState(key: string, value: unknown): void {
    this.toolbarState.update(({ [key]: _old, ...rest }) => (value === undefined ? rest : { ...rest, [key]: value }));
  }

  /**
   * @internal The rows every toolbar filter but `key` lets through: a filter counts its options on these,
   * so its counts follow the other filters' picks.
   */
  rowsWithout(key: string): T[] {
    const filters = Object.entries(this.toolbarRowFilters())
      .filter(([k]) => k !== key)
      .map(([, filter]) => filter);
    const items = this.items();
    return filters.length ? items.filter(item => filters.every(filter => filter(item))) : items;
  }

  /** The rows the grid renders: `items`, less any the toolbar filters leave out. */
  protected readonly shownItems = computed(() => this.rowsWithout(''));
  /** Whether a toolbar filter is in use: then the toolbar shows "Showing X of Y". */
  /** @internal Counts "Reset all"s: toolbar filters watch it and clear their picks. */
  readonly toolbarResets = signal(0);
  /** @internal How many toolbar filters (search, pills, team member) the grid has, picked or not. */
  readonly toolbarFilterCount = signal(0);
  /**
   * The text that sizes the "Showing X of Y" slot: its widest form (every row shown), so the slot keeps one
   * width as the numbers change and doesn't shift the toolbar.
   */
  protected readonly filterTotalSizer = computed(() =>
    this.filterTotalLabel()(this.items().length, this.items().length),
  );

  /**
   * Leave it unset to follow the app: the grid uses the nearest Clarity `cds-theme` attribute above it
   * (usually on `<html>` or `<body>`), so a top-level light/dark switch themes it with the rest of the app.
   * Set `'light'` or `'dark'` to fix this grid's theme regardless.
   */
  readonly theme = input<GridTheme>();
  protected readonly fontSizeMin = 10;
  protected readonly fontSizeMax = 24;
  /** Follows `fontSize`, and the slider while it's being dragged. Drives the CSS (see host). */
  protected readonly liveFontSize = linkedSignal(() => this.fontSize());
  /** The theme's cell font size in px, measured after render: where the slider starts and resets to. */
  protected readonly defaultFontSize = signal(13);

  // ---- Paging --------------------------------------------------------------------------------

  /** Rows per page to start with. The user can pick another (saved with a `storageKey`). */
  readonly pageSize = input(25);
  readonly pageSizeOptions = input<number[]>([10, 25, 50, 100]);
  /** Rows per page as the user has it: `pageSize`, the saved one, or what they picked in the footer. */
  protected readonly currentPageSize = linkedSignal(() => this.pageSize());
  /** The page on show, from 1 (Clarity's pager reports it). */
  private readonly currentPage = signal(1);
  /** A saved page to go to once there are rows to page through (0: none). */
  private pendingPage = 0;

  // ---- Public state --------------------------------------------------------------------------

  /** The columns as the user has them now: order, labels and hidden state (actions column left out). */
  readonly columnState = computed<GridColumnState[]>(() =>
    this.managedColumns().map(c => ({ id: c.uid!, label: this.labelOf(c), hidden: !!c.hidden })),
  );

  ngOnInit(): void {
    // Inputs are set by now, so storageKey is known.
    const state = this.readState();
    const saved = state?.fontSize;
    if (saved !== undefined && saved >= this.fontSizeMin && saved <= this.fontSizeMax) this.fontSize.set(saved);
    if (state?.extra !== undefined) this.extraState.set(state.extra);
    if (state?.toolbar) this.toolbarState.set(state.toolbar);
    if (state?.pageSize) this.currentPageSize.set(state.pageSize);
    if (state?.page && state.page > 1) this.pendingPage = state.page;
  }

  /**
   * The theme in effect here: the override, or the nearest `cds-theme` above. The cog menu renders in the
   * CDK overlay, outside this element, so it carries this itself.
   */
  protected effectiveTheme(): string | null {
    return this.host.nativeElement.closest('[cds-theme]')?.getAttribute('cds-theme') ?? null;
  }

  /**
   * Whether anything differs from the defaults: the columns (order, visibility, widths, sort, filters), the
   * font size, the toolbar filters' picks, rows per page or the page. Enables the cog menu's "Reset all".
   * A method, not a computed: appfx changes widths, sort and filters on the definitions in place, outside
   * any signal; the menu re-checks it whenever it renders.
   */
  protected canReset(): boolean {
    return (
      this.isCustomized() ||
      this.fontSize() !== null ||
      !isEmptyPick(this.toolbarState()) ||
      this.currentPageSize() !== this.pageSize() ||
      this.currentPage() > 1
    );
  }

  /** Whether the columns differ from the defaults. */
  protected isCustomized(): boolean {
    const defaults = this.columns().map(toDefinition);
    const managed = this.managedColumns();
    if (managed.length !== defaults.length) return true;
    const empty = (value: unknown) => value === undefined || value === null || value === '';
    return managed.some((column, i) => {
      const initial = defaults[i];
      return (
        column.uid !== initial.uid ||
        !!column.hidden !== !!initial.hidden ||
        (column.width ?? '') !== (initial.width ?? '') ||
        (column.defaultSortOrder || 0) !== (initial.defaultSortOrder || 0) ||
        (empty(column.defaultFilterValue) ? '' : column.defaultFilterValue) !==
          (empty(initial.defaultFilterValue) ? '' : initial.defaultFilterValue)
      );
    });
  }

  /**
   * The cog menu's "Reset all": the columns (see resetColumns), the font size, the toolbar filters (search,
   * pills, team member), rows per page and the page all back to the defaults, and the saved settings
   * forgotten. The app's own `extraState` is kept.
   */
  reset(): void {
    this.restoreDefaultColumns();
    this.liveFontSize.set(null);
    this.fontSize.set(null);
    // The filters clear their picks (and row tests) in their effects; the saved picks go now, so this saves
    // once, as the defaults (which removes the entry).
    this.toolbarResets.update(n => n + 1);
    this.toolbarState.set({});
    this.pendingPage = 0;
    this.currentPageSize.set(this.pageSize());
    this.currentPage.set(1);
    // Once the page size is bound (it can move the page), back to the first page.
    setTimeout(() => this.goToPage(1));
    this.saveState();
    afterNextRender(() => this.remeasureColumns(), { injector: this.injector });
  }

  /**
   * Back to the default column order, visibility, widths, sort and filters, and save that. The font size,
   * the toolbar filters and paging are kept (Reset all does those too).
   */
  resetColumns(): void {
    this.restoreDefaultColumns();
    this.saveState();
    // Once the new order and sort are rendered, measure the columns from scratch.
    afterNextRender(() => this.remeasureColumns(), { injector: this.injector });
  }

  private restoreDefaultColumns(): void {
    // Reuse the definitions the grid already holds: put them back in the default order with the default
    // visibility, like a drag does. Fresh definition objects (or a whole new grid) leave Clarity's
    // per-column state out of step, so rows stop lining up with the header, or are slow to rebuild.
    const current = new Map(this.gridColumns().map(c => [c.uid, c]));
    this.gridColumns.set(
      this.buildColumns(null).map(fresh => {
        const existing = current.get(fresh.uid);
        if (!existing) return fresh;
        existing.hidden = fresh.hidden;
        // appfx keeps the current sort in defaultSortOrder and binds `defaultSortOrder || UNSORTED` to
        // Clarity, so putting the default back clears the sort and its arrow (or restores a default sort).
        existing.defaultSortOrder = fresh.defaultSortOrder;
        // appfx also keeps a width the user dragged to, and the filter text, on the definition.
        existing.width = fresh.width;
        existing.defaultFilterValue = fresh.defaultFilterValue;
        return existing;
      }),
    );
  }

  // ---- Paging --------------------------------------------------------------------------------

  /** Clarity's pager inside appfx (its `page` service reports changes), once rendered. */
  private pager(): ClarityPager | undefined {
    return (this.datagrid() as unknown as { clrDatagridPagination?: ClarityPager } | undefined)
      ?.clrDatagridPagination;
  }

  /** Follows the footer's page and "items per page", to save them. */
  private watchPaging(destroyRef: DestroyRef): void {
    const page = this.pager()?.page;
    if (!page) return;
    const subscriptions = [
      page.sizeChange.subscribe(size => {
        if (size > 0 && size !== this.currentPageSize()) {
          this.currentPageSize.set(size);
          this.saveState();
        }
      }),
      page.change.subscribe(current => {
        if (current !== this.currentPage()) {
          this.currentPage.set(current);
          this.saveState();
        }
      }),
    ];
    destroyRef.onDestroy(() => subscriptions.forEach(s => s.unsubscribe()));
  }

  /** Past the last page is fine: Clarity brings it back to the last one once it has counted the rows. */
  private goToPage(page: number): void {
    const pager = this.pager();
    if (pager) pager.currentPage = Math.max(1, page);
  }

  // ---- Internals -----------------------------------------------------------------------------

  protected readonly layoutModel: GridLayoutModel = { stretchToParentHeight: true };
  /** The built-in "Manage Columns" footer button is replaced by the cog in the header. */
  protected readonly footerModel: GridFooterModel = { showFooter: true, hideColumnToggle: true };

  /** Only with row actions: Refresh and the settings cog live in the toolbar above the grid. */
  private readonly hasActionsColumn = computed(() => this.rowActions().length > 0);

  /**
   * The column whose cells tint their rows for `rowColor` (appfx has no row hook, see CellBase): the
   * actions column when there is one, else the first visible column the grid renders itself.
   */
  private readonly rowPainter = computed(() =>
    this.hasActionsColumn()
      ? ACTIONS_ID
      : this.managedColumns().find(c => !c.hidden && c.columnRenderer === ContentCell)?.uid,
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
      rowPainter: this.rowPainter,
      onAction: (action, item) => {
        action.run?.(item);
        this.rowAction.emit({ action: action.id ?? action.label, item });
      },
    } satisfies RowActionsConfig<T>,
  };

  /** What the grid renders. Rebuilt (from the saved order) when the `columns` input changes. */
  protected readonly gridColumns = linkedSignal(() => this.buildColumns(this.readState()));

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
  private readonly columnMenuOverlay = viewChild(CdkConnectedOverlay);
  private readonly datagrid = viewChild(DatagridComponent);
  private readonly toolbarStart = viewChild<ElementRef<HTMLElement>>('toolbarStart');
  private readonly toolbarSearch = viewChild<ElementRef<HTMLElement>>('toolbarSearch');
  private readonly injector = inject(Injector);
  private readonly storageOptions = inject(DATA_GRID_STORAGE, { optional: true });
  /** Content the app put in the toolbar (`<div dgToolbar>`): the toolbar shows even without Refresh or the cog. */
  protected readonly toolbarContent = contentChild(DataGridToolbar);

  constructor() {
    // Toolbar layout, on scroll and whenever anything in it resizes (window, counts, picks):
    // 1. With a search and filters, two lines (dg-toolbar-stacked): search with Refresh and the cog on top,
    //    the filters and their total below.
    // 2. The filter row scrolls sideways if it still doesn't fit: fade the edge(s) with more to see
    //    (dg-more-start / dg-more-end).
    // Classes set directly: nothing else in the view depends on them.
    effect(onCleanup => {
      const row = this.toolbarStart()?.nativeElement;
      const search = this.toolbarSearch()?.nativeElement;
      const toolbar = row?.closest<HTMLElement>('.dg-toolbar');
      if (!row || !search || !toolbar) return;
      const actions = toolbar.querySelector<HTMLElement>('.dg-toolbar-actions');
      const update = () => {
        // With a search and filters: always two lines (user's choice), so picking filters never moves the
        // search. A search alone (its total next to it) stays on one line.
        toolbar.classList.toggle(
          'dg-toolbar-stacked',
          search.childElementCount > 0 && !!row.querySelector('.dg-toolbar-content'),
        );
        const max = row.scrollWidth - row.clientWidth;
        row.classList.toggle('dg-more-start', row.scrollLeft > 1);
        row.classList.toggle('dg-more-end', row.scrollLeft < max - 1);
      };
      row.addEventListener('scroll', update, { passive: true });
      // From a ResizeObserver, update on the next frame, not in the callback: update changes the layout
      // (two lines, fades), and changing it inside the callback makes the browser report a
      // "ResizeObserver loop" error. Several resizes in one frame make one update.
      let frame = 0;
      const resizes = new ResizeObserver(() => {
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          update();
        });
      });
      for (const el of [toolbar, search, row, actions, ...Array.from(row.children), ...Array.from(search.children)]) {
        if (el) resizes.observe(el);
      }
      onCleanup(() => {
        cancelAnimationFrame(frame);
        row.removeEventListener('scroll', update);
        resizes.disconnect();
      });
    });

    // A saved page: go there once there are rows (the toolbar filters' restored picks have applied by then,
    // a tick later). Clarity keeps it within the last page.
    effect(() => {
      if (!this.pendingPage || !this.shownItems().length) return;
      setTimeout(() => {
        const page = this.pendingPage;
        this.pendingPage = 0;
        if (page) this.goToPage(page);
      });
    });

    // Save the app's own state and the toolbar filters' picks when they change. Skips the first run: that's
    // the restored (or initial) value.
    let firstExtra = true;
    effect(() => {
      this.extraState();
      this.toolbarState();
      if (firstExtra) {
        firstExtra = false;
        return;
      }
      untracked(() => this.saveState());
    });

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
      this.watchPaging(destroyRef);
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
      // On the next frame, not in the callback: decorateHeaders writes cell widths, and layout changes
      // inside a ResizeObserver callback make the browser report a "ResizeObserver loop" error.
      let frame = 0;
      this.resizeObserver = new ResizeObserver(() => {
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          this.decorateHeaders();
        });
      });
      this.resizeObserver.observe(this.host.nativeElement);
      this.decorateHeaders();
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(frame);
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
    this.saveState();
  }

  /** A column dropped at a new place in the cog menu's list. */
  protected onMenuDrop(event: CdkDragDrop<unknown>): void {
    this.moveColumn(event.previousIndex, event.currentIndex);
  }

  /** ↑/↓ on a column's handle in the cog menu moves it, and keeps focus on the handle. */
  protected onHandleKey(event: KeyboardEvent, index: number): void {
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    const target = index + step;
    if (!step) return;
    event.preventDefault();
    if (target < 0 || target >= this.managedColumns().length) return;
    const uid = this.managedColumns()[index].uid!;
    const list = (event.target as HTMLElement).closest('ul');
    this.moveColumn(index, target);
    // The row moves in the DOM, which can drop focus: put it back on the same handle.
    afterNextRender(
      () => list?.querySelector<HTMLElement>(`[data-dg-handle="${CSS.escape(uid)}"]`)?.focus(),
      { injector: this.injector },
    );
  }

  /** Moves a column in the order (like dragging its header) and saves the order. Actions stay last. */
  private moveColumn(from: number, to: number): void {
    if (from === to) return;
    const managed = [...this.managedColumns()];
    moveItemInArray(managed, from, to);
    // A new array, so the grid re-renders the columns in this order.
    this.gridColumns.set(this.hasActionsColumn() ? [...managed, this.actionsColumn] : managed);
    this.saveState();
  }

  /** On release of the slider (or reset, with `null`): keep the size and re-render the grid at it. */
  protected commitFontSize(size: number | null): void {
    if (size === this.defaultFontSize()) size = null;
    this.liveFontSize.set(size);
    this.fontSize.set(size);
    this.saveState();
  }

  protected toggleColumn(column: ColumnDefinition<T>, visible: boolean): void {
    // The grid wants the definition changed in place, then a new array.
    column.hidden = !visible;
    this.gridColumns.set([...this.gridColumns()]);
    this.saveState();
  }

  /**
   * After a width, sort or filter change in the grid. appfx keeps those on the column definitions, but
   * reports a sort before it updates the definition, so save once its handler has finished.
   */
  protected scheduleSave(): void {
    queueMicrotask(() => this.saveState());
  }

  protected showAllColumns(): void {
    this.gridColumns().forEach(c => (c.hidden = false));
    this.gridColumns.set([...this.gridColumns()]);
    this.saveState();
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
    this.tagActionsHeader(headerCells);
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

  /** The actions column's header sticks to the right edge like its cells (data-grid.scss). */
  private tagActionsHeader(headerCells: NodeListOf<HTMLElement>): void {
    const actionsHeader = this.hasActionsColumn() ? headerCells[headerCells.length - 1] : undefined;
    // Clarity reuses header cells when columns move, so a column briefly dropped last gets tagged: untag
    // every other header.
    headerCells.forEach(cell => cell.classList.toggle('dg-actions-column', cell === actionsHeader));
  }


  /** Column definitions for the grid: the defaults, with the user's saved settings (if any) applied. */
  private buildColumns(state: SavedGridState | null): ColumnDefinition<T>[] {
    const defs = this.columns().map(toDefinition);
    // Row tinting needs a cell of ours in each row: with rowColor, plain columns use ContentCell too
    // (it shows the value the same way), and every ContentCell can tint (see rowPainter).
    const rowColor = this.rowColor();
    for (const def of defs) {
      if (rowColor && !def.columnRenderer) {
        def.columnRenderer = ContentCell;
        def.columnRendererConfig = {};
      }
      if (def.columnRenderer === ContentCell) {
        def.columnRendererConfig = { ...def.columnRendererConfig, rowColor: this.rowColor, rowPainter: this.rowPainter };
      }
    }
    const savedOrder = state?.order ?? [];
    for (const def of defs) {
      const id = def.uid!;
      // Hidden state only for columns the user has seen (in the saved order): new ones keep their default.
      if (state?.hidden && savedOrder.includes(id) && def.hideable !== false) def.hidden = state.hidden.includes(id);
      const width = state?.widths?.[id];
      if (width) def.width = width;
      if (state?.filters && id in state.filters) def.defaultFilterValue = state.filters[id];
      if (state?.sort?.column === id && def.sortAndFilterByField) def.defaultSortOrder = state.sort.order;
    }
    // Never restore a grid with every column hidden.
    if (defs.length && defs.every(d => d.hidden)) defs[0].hidden = false;
    const byId = new Map(defs.map(d => [d.uid!, d]));
    const ordered = [
      ...savedOrder.map(id => byId.get(id)).filter(d => d !== undefined),
      // Columns added since the order was saved go at the end.
      ...defs.filter(d => !savedOrder.includes(d.uid!)),
    ];
    return this.hasActionsColumn() ? [...ordered, this.actionsColumn] : ordered;
  }

  /**
   * Saves the current settings (from the column definitions, where appfx keeps them) under the key. Only
   * when they changed: while the grid loads, appfx reports widths and the toolbar filters report their
   * (restored or empty) picks, which would otherwise write the same settings back, or the defaults.
   */
  /**
   * After any change: stores the settings in auto mode; in manual mode, only notes whether they differ from
   * the stored ones (the Save button).
   */
  private saveState(): void {
    const change = this.pendingChange();
    if (this.saveMode() === 'manual') {
      this.unsavedChanges.set(change !== undefined);
      return;
    }
    if (change !== undefined) this.writeState(change);
  }

  /**
   * Stores the current settings now: the toolbar's Save button in manual save mode. Works in auto mode too
   * (there's rarely anything left to store).
   */
  save(): void {
    const change = this.pendingChange();
    if (change !== undefined) this.writeState(change);
    this.unsavedChanges.set(false);
  }

  /**
   * What storing the settings now would do: write this state, remove the entry (`null`: back to the
   * defaults), or nothing (`undefined`: same as stored, or no `storageKey`). Only real changes count:
   * while the grid loads, appfx reports widths and the toolbar filters report their (restored or empty)
   * picks, which would otherwise write the same settings back, or the defaults.
   */
  private pendingChange(): SavedGridState | null | undefined {
    if (!this.fullKey()) return undefined;
    const state = this.stateOf(this.managedColumns());
    state.fontSize = this.fontSize() ?? undefined;
    state.extra = this.extraState();
    const toolbar = this.toolbarState();
    if (Object.keys(toolbar).length) state.toolbar = toolbar;
    if (this.currentPageSize() !== this.pageSize()) state.pageSize = this.currentPageSize();
    // A saved page not gone to yet (the rows aren't there yet) is still the page.
    const page = this.pendingPage || this.currentPage();
    if (page > 1) state.page = page;
    const text = JSON.stringify(state);
    const stored = this.readRaw(this.fullKey()!);
    if (text === stored) return undefined;
    // Back to (or still at) the defaults: nothing to keep.
    if (text === this.defaultStateText()) return stored === null ? undefined : null;
    return state;
  }

  /** The column part of the settings, for these column definitions. */
  private stateOf(columns: ColumnDefinition<T>[]): SavedGridState {
    const defaults = new Map(this.columns().map(c => [c.id ?? c.field, c.width]));
    const managed = columns.filter(c => c.uid !== ACTIONS_ID);
    const state: SavedGridState = {
      version: 1,
      order: managed.map(c => c.uid!),
      hidden: managed.filter(c => c.hidden).map(c => c.uid!),
    };
    const widths: Record<string, string> = {};
    const filters: Record<string, unknown> = {};
    for (const column of managed) {
      const id = column.uid!;
      if (column.width && column.width !== defaults.get(id)) widths[id] = column.width;
      const filter = column.defaultFilterValue;
      if (filter !== undefined && filter !== null && filter !== '') filters[id] = filter;
      const sort = column.defaultSortOrder as number | undefined;
      if (sort === 1 || sort === -1) state.sort = { column: id, order: sort };
    }
    if (Object.keys(widths).length) state.widths = widths;
    if (Object.keys(filters).length) state.filters = filters;
    return state;
  }

  /**
   * The settings of an untouched grid, as saveState would write them: the default columns, and toolbar
   * filters with nothing picked (they report empty picks as they start).
   */
  private defaultStateText(): string {
    const state = this.stateOf(this.buildColumns(null));
    const toolbar = this.toolbarState();
    const keys = Object.keys(toolbar);
    if (keys.some(k => !isEmptyPick(toolbar[k]))) return '';
    if (keys.length) state.toolbar = toolbar;
    // An app's own state counts as a change once it's set; the font size, once moved off the default.
    if (this.extraState() !== undefined || this.fontSize() !== null) return '';
    if (this.currentPageSize() !== this.pageSize() || (this.pendingPage || this.currentPage()) > 1) return '';
    return JSON.stringify(state);
  }

  private readState(): SavedGridState | null {
    const key = this.fullKey();
    if (!key) return null;
    let state: SavedGridState | null = null;
    try {
      state = parseSavedState(JSON.parse(this.storage()?.getItem(key) ?? 'null'));
    } catch {
      // Unreadable: start from the defaults.
    }
    // Older versions kept the font size in an entry of its own.
    const legacyFontSize = Number(this.readRaw(`${key}-font-size`));
    if (legacyFontSize > 0 && state?.fontSize === undefined) state = { ...(state ?? { version: 1 }), fontSize: legacyFontSize };
    return state;
  }

  /** Writes the entry, or removes it for `null` (and the older separate font-size entry either way). */
  private writeState(state: SavedGridState | null): void {
    const key = this.fullKey();
    if (!key) return;
    try {
      const storage = this.storage();
      if (state === null) {
        if (storage?.getItem(key) !== null) storage?.removeItem(key);
      } else {
        storage?.setItem(key, JSON.stringify(state));
      }
      if (storage?.getItem(`${key}-font-size`) != null) storage?.removeItem(`${key}-font-size`);
    } catch {
      // Storage can be unavailable (private mode) or full; the settings just won't persist.
    }
  }

  /** The grid's key with the app-wide prefix, or nothing when there's no `storageKey`. */
  private fullKey(): string | undefined {
    const key = this.storageKey();
    if (!key) return undefined;
    const prefix = this.storageOptions?.prefix;
    return (typeof prefix === 'function' ? prefix() : (prefix ?? '')) + key;
  }

  private storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
    if (this.storageOptions?.storage) return this.storageOptions.storage;
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null; // Reading localStorage itself throws in some sandboxed frames.
    }
  }

  private readRaw(key: string): string | null {
    try {
      return this.storage()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
}

/** What the grid uses of Clarity's pager (ClrDatagridPagination and its Page service). */
interface ClarityPager {
  currentPage: number;
  page: {
    change: Observable<number>;
    sizeChange: Observable<number>;
  };
}

/** A toolbar filter's picks with nothing picked: empty text, arrays and objects of those, all the way down. */
function isEmptyPick(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return value.every(isEmptyPick);
  if (typeof value === 'object') return Object.values(value).every(isEmptyPick);
  return false;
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
