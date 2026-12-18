import { A11yModule, LiveAnnouncer } from '@angular/cdk/a11y';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, DragDropRegistry } from '@angular/cdk/drag-drop';
import { CdkConnectedOverlay, ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import {
  afterEveryRender,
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
  isDevMode,
  linkedSignal,
  model,
  OnInit,
  output,
  Signal,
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
import { ClrDropdownModule } from '@clr/angular/popover/dropdown';
import {
  angleIcon,
  arrowIcon,
  checkIcon,
  ClarityIcons,
  ClrIcon,
  cogIcon,
  copyIcon,
  dragHandleIcon,
  ellipsisHorizontalIcon,
  filterIcon,
  floppyIcon,
  pencilIcon,
  pinIcon,
  refreshIcon,
  trashIcon,
  windowCloseIcon,
} from '@clr/angular/icon';
import {
  ContentCell,
  ContentCellConfig,
  contentLines,
  PinCell,
  PinCellConfig,
  resolveIcon,
  RowActionsCell,
  RowActionsConfig,
} from './cells';
import { RowMenu } from './row-menu';
import { ViewMenu } from './view-menu';
import {
  ALL_ROWS,
  clarityPager,
  describeRows,
  interceptAllRowsPick,
  keepHeadersStillWhileResizing,
  maintainClarityHeaders,
  maintainToolbarLayout,
  measureBaseFontSize,
  mirrorResizeLine,
  refreshHeaderDropList,
  remeasureColumns,
  rowScrollBoxes,
  trackRowsScroll,
} from './clarity-dom';
import { followGridPattern } from './grid-keyboard';
import { ColumnList } from './column-list';
import { DATA_GRID_STORAGE, DataGridStore, SavedGridState } from '../settings/grid-storage';
import { applySettings, NO_EXTRAS, SavedSettings, sameSettings, settingsOf } from '../settings/saved-settings';
import { SavedViews } from '../settings/saved-views';
import { fieldText, RowTextCache, textMatches } from '../shared/row-text';
import { valueAt } from '../shared/paths';
import { keepOrder, sortRows } from '../shared/sort-rows';
import { DataGridToolbar } from '../toolbar/toolbar';
import { ToolbarFilters } from '../toolbar/toolbar-filters';
import {
  GridBulkAction,
  GridBulkActionEvent,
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
  arrowIcon,
  checkIcon,
  cogIcon,
  copyIcon,
  dragHandleIcon,
  ellipsisHorizontalIcon,
  filterIcon,
  floppyIcon,
  pencilIcon,
  pinIcon,
  refreshIcon,
  trashIcon,
  windowCloseIcon,
);


/** Virtual scrolling: rows are at most this many lines tall (see virtualLines). */
const VIRTUAL_MAX_LINES = 10;

/** Rows past which the counts wait for a pause in typing in a header filter. */
const BIG_TABLE = 5000;

/** uid of the sticky right-hand column that holds each row's Actions menu. */
const ACTIONS_ID = '__actions';
/** The Back to top button shows once the rows are scrolled down this far (px). */
const SCROLL_TOP_AFTER = 300;
/** Farther than this (px), Back to top jumps instead of scrolling smoothly. */
const SMOOTH_SCROLL_MAX = 4000;

/** uid of the narrow first column that holds each row's pin button (`pinnable`). */
const PIN_ID = '__pin';
/**
 * Clarity's pin, as a CSS image for the pin column's header (data-grid.scss masks it): appfx headers show
 * only text, so an icon component can't go in.
 */
const pinShapes = pinIcon[1] as { outline: string; solid: string };
const svgUrl = (paths: string) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">${paths}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};
const PIN_ICON_URL = svgUrl(pinShapes.outline);
/** The solid pin: the header's while rows are pinned. */
const PIN_ICON_SOLID_URL = svgUrl(pinShapes.solid);

let nextId = 0;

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
    ClrDropdownModule,
    ClrIcon,
    RowMenu,
    ViewMenu,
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
    // No rows, or none the filters let through: the grid's own message replaces Clarity's (data-grid.html).
    '[class.dg-empty]': 'emptyState() !== null',
    '[class.dg-virtual]': 'virtualMode()',
    '[class.dg-no-resize]': '!resizableColumns()',
    '[class.dg-no-vertical-borders]': '!verticalBorders()',
    '[style.--dg-virtual-lines]': 'virtualLines()',
    '[style.--dg-pin-icon]': 'canPin() ? pinIconUrl : null',
    '[style.--dg-pin-icon-solid]': 'canPin() ? pinIconSolidUrl : null',
    '[class.dg-has-pins]': 'pinnedIds().size > 0',
    // Room under the last row for Back to top (data-grid.scss).
    '[class.dg-scroll-top-shown]': 'showScrollTop()',
  },
})
export class DataGrid<T, Extra = unknown> implements OnInit {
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
   * Shows a Refresh button in the toolbar, which emits `(refresh)`: re-fetch there, with `loading` set
   * while it runs. The grid doesn't fetch anything itself.
   */
  readonly refreshButton = input(false, { transform: booleanAttribute });
  /** The Refresh button was clicked. */
  readonly refresh = output<void>();

  // ---- Saved settings ------------------------------------------------------------------------

  /**
   * Remembers the user's settings under this key: column order, hidden columns, widths, sort, filter text,
   * font size and the toolbar filters' picks. Give each grid in the app its own key (`'orders-grid'`,
   * `'users-grid'`). Without it, nothing is saved. Storage and an app-wide key prefix are set with
   * `provideDataGridStorage()`.
   */
  readonly storageKey = input<string>();
  /**
   * When the settings are stored: `'auto'` on every change, or `'manual'` only when the user presses the
   * toolbar's **Save** button (or the app calls `save()`). Changes apply right away either way; in manual mode
   * a reload goes back to the last saved settings.
   */
  readonly saveMode = input<'auto' | 'manual'>('auto');
  /**
   * Lets the user save the settings under names ("views"): a view picker and **Save as…** in the toolbar, next to
   * **Save**, which saves into the view in use and asks for a name the first time. Needs a `storageKey`. Always
   * saves from the buttons, whatever `saveMode` says: saving every change would overwrite the view, with
   * nothing to go back to. Off: one set of settings, as `saveMode` says.
   */
  readonly saveAs = input(false, { transform: booleanAttribute });
  protected readonly viewsOn = computed(() => this.saveAs() && !!this.storageKey());
  /** Manual save mode (or `saveAs`): whether the settings differ from the stored ones. Enables the Save button. */
  readonly unsavedChanges = signal(false);
  protected readonly showSaveButton = computed(
    () => this.viewsOn() || (this.saveMode() === 'manual' && !!this.storageKey()),
  );
  /** Show the cog that lets the user show and hide columns. */
  readonly columnMenu = input(true);
  /**
   * Let the user drag (or move with the keyboard) the edge of a column header to resize it. Off: no handles,
   * and dragged widths are neither saved nor restored.
   */
  readonly resizableColumns = input(true, { transform: booleanAttribute });
  /**
   * Show the font size slider in the cog menu. Off: no slider, and the user's font size is neither saved nor
   * restored (a `fontSize` you bind still applies).
   */
  readonly fontSizeControl = input(true, { transform: booleanAttribute });
  /** Lines between the columns in the rows. Off: only the lines between rows (the header always keeps its lines). */
  readonly verticalBorders = input(true, { transform: booleanAttribute });

  // ---- Rows ----------------------------------------------------------------------------------

  /** Entries for each row's Actions menu. Without any, rows have no menu (and there's no actions column). */
  readonly rowActions = input<GridRowAction<T>[]>([]);
  /** Text of each row's menu button. */
  readonly rowActionsLabel = input('Actions');
  /**
   * Each row's menu opens from a small ⋯ icon button instead of the "Actions ▾" text button, so the sticky
   * actions column takes less width. `rowActionsLabel` stays its accessible name and tooltip.
   */
  readonly compactRowActions = input(false, { transform: booleanAttribute });
  /**
   * Right-clicking a row (or the Menu key, or Shift+F10, in it) opens its Actions menu at the pointer. Needs
   * `rowActions`. The browser's own menu stays for links, form fields, text selected in the row, and
   * Shift+right-click.
   */
  readonly rowContextMenu = input(false, { transform: booleanAttribute });
  /**
   * Names a row for screen readers, e.g. `e => e.name` reads "Actions for Ana Santos". The right-click menu
   * shows it as its title.
   */
  readonly rowLabel = input<(item: T) => string>();
  /**
   * Tints rows from their data, e.g. `e => !e.isRead && 'blue'` for new items. Return a `GridRowColor`, or
   * nothing for the normal background. Checked on every change detection, so it follows changes to the
   * items (replaced or edited in place). Selected rows keep the selection colour.
   */
  readonly rowColor = input<(item: T) => GridRowColor | null | undefined | false>();
  /** Fires when the user picks an entry from a row's menu. */
  readonly rowAction = output<GridRowActionEvent<T>>();

  /**
   * A pin button at the start of each row: pinned rows stay at the top (of the first page), in the current
   * sort; filters still apply to them. Needs `trackBy` (pins are kept by id). Saved with `storageKey`.
   */
  readonly pinnable = input(false, { transform: booleanAttribute });
  /** The pinned rows' ids (`trackBy`), in the order they were pinned. Bind it two-way: `[(pinned)]`. */
  readonly pinned = model<(string | number)[]>([]);
  /**
   * The pin button's accessible name, pinned or not (with `rowLabel`: "Pin to top: Ana Santos"; screen readers
   * add "pressed" on pinned rows), and its tooltip on unpinned rows.
   */
  readonly pinLabel = input('Pin to top');
  /** The pin button's tooltip on pinned rows. */
  readonly unpinLabel = input('Unpin');

  /**
   * A **Back to top** button floats over the bottom of the rows once the user has scrolled down a little.
   */
  readonly scrollTopButton = input(true, { transform: booleanAttribute });
  /** Its text. */
  readonly scrollTopLabel = input('Back to top');

  /**
   * The grid's name for screen readers, e.g. "Tasks": read when the focus enters the rows. Name every grid,
   * above all when a page has more than one.
   */
  readonly ariaLabel = input<string>();

  /** `'single'` or `'multi'` adds a checkbox/radio column. */
  readonly selection = input<GridSelection>('none');
  /** The selected rows. Bind it two-way: `[(selected)]="selected"`. */
  readonly selected = model<T[]>([]);
  /**
   * Entries for the toolbar's **Bulk actions** menu, run on the selected rows (needs `selection`). The button
   * shows how many rows are selected and is disabled while none are. Without any entries, no button.
   */
  readonly bulkActions = input<GridBulkAction<T>[]>([]);
  /** Text of the Bulk actions button. */
  readonly bulkActionsLabel = input('Bulk actions');
  /** Text of the menu's last entry, which deselects every row. */
  readonly clearSelectionLabel = input('Clear selection');
  /** Fires when the user picks an entry from the Bulk actions menu: `{ action, items }`. */
  readonly bulkAction = output<GridBulkActionEvent<T>>();
  protected readonly showBulkActions = computed(() => this.selection() !== 'none' && this.bulkActions().length > 0);
  /** The bulk menu's entries with icons resolved once. */
  protected readonly bulkActionViews = computed(() =>
    this.bulkActions().map(action => ({ ...action, iconView: resolveIcon(action.icon) })),
  );

  // ---- Font size and app state ---------------------------------------------------------------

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
  readonly extraState = model<Extra>(undefined as Extra);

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

  // ---- Toolbar filters -----------------------------------------------------------------------

  /** The total shown with toolbar filters (search, pills, team member), e.g. for another language. */
  readonly filterTotalLabel = input<(shown: number, total: number) => string>(
    (shown, total) => `Showing ${shown} of ${total}`,
  );

  /**
   * @internal The toolbar filters (`<dg-search>`, `<dg-filter-pills>`, `<dg-member-filter>`, or your own)
   * register here: which rows each lets through, and what each picked (saved with the settings).
   */
  // On the rows the column (header) filters let through, so their counts and the total follow those too.
  readonly toolbarFilters = new ToolbarFilters<T>(() => this.columnFilteredItems());
  /** The rows the grid renders: `items`, less any the toolbar filters leave out. */
  protected readonly shownItems = this.toolbarFilters.shown;
  /**
   * The text that sizes the "Showing X of Y" slot: its widest form (every row shown), so the slot keeps one
   * width as the numbers change and doesn't shift the toolbar.
   */
  protected readonly filterTotalSizer = computed(() =>
    this.filterTotalLabel()(this.items().length, this.items().length),
  );
  /** Content the app put in the toolbar (`<div dgToolbar>`, filters): the toolbar shows even without buttons. */
  protected readonly toolbarContent = contentChild(DataGridToolbar);
  /** The text of the "no rows match" message, e.g. for another language. */
  readonly noMatchesLabel = input('No rows match these filters.');
  /** The message over the rows when there are none at all (not loading), e.g. `'No tasks yet.'`. */
  readonly noRowsLabel = input('Nothing to show yet.');

  // ---- Paging --------------------------------------------------------------------------------

  /** Rows per page to start with. The user can pick another (not saved: each visit starts here). */
  readonly pageSize = input(25);
  readonly pageSizeOptions = input<number[]>([10, 25, 50, 100]);
  /**
   * Adds **All** to the footer's "items per page": every row in one list, scrolled virtually (see
   * `virtualScroll`: only the rows on screen are drawn, all equally tall), so it stays quick at any size.
   * Picking a page size goes back to pages.
   */
  readonly showAllOption = input(false, { transform: booleanAttribute });
  /** The text of that option. */
  readonly showAllLabel = input('All');
  /** The page sizes the footer offers: `pageSizeOptions`, then All when `showAllOption` is set. */
  protected readonly pageSizeChoices = computed(() => {
    const options = this.pageSizeOptions().filter(size => size !== ALL_ROWS);
    return this.showAllOption() ? [...options, ALL_ROWS] : options;
  });
  /**
   * Virtual scrolling: no pages, one long list, and only the rows on screen are drawn, so 1,000 or 100,000 rows
   * scroll and filter alike. Set it once (not switched at run time). In this mode every row is as tall as the
   * tallest row's content (subtext, `each` lines, link lists: up to 10 lines), and long text is cut off with "…"
   * instead of wrapping. The grid sorts and filters the rows itself (Clarity doesn't in this mode), the same way.
   */
  readonly virtualScroll = input(false, { transform: booleanAttribute });
  /**
   * Whether rows are drawn virtually now: always with `virtualScroll`, and while the footer's **All** is picked
   * (`showAllOption`), whatever the table's size (user's choice: it used to start at 1,000 rows). With All the
   * pager stays, so picking a page size goes back to pages. appfx switches its row template; Clarity's own sorting and filtering go off and back on
   * with it (ClrDatagridItems smartens up when created).
   */
  protected readonly virtualMode = computed(
    () =>
      this.virtualScroll() ||
      (this.showAllOption() && this.currentPageSize() === ALL_ROWS),
  );
  /**
   * Virtual scrolling places rows by one fixed height, so every row is as tall as the tallest: the most lines
   * any row's cells take (pills, links, `each` entries, subtext; see contentLines), over all rows, up to
   * VIRTUAL_MAX_LINES. Each line stays one line of text, so that height is exact (`.dg-virtual` CSS).
   */
  protected readonly virtualLines = computed(() => {
    if (!this.virtualMode()) return null;
    const columns = this.gridColumns().filter(c => !c.hidden && c.columnRenderer === ContentCell);
    let most = 1;
    for (const item of this.items()) {
      for (const column of columns) {
        most = Math.max(most, contentLines(item, column));
        if (most >= VIRTUAL_MAX_LINES) return VIRTUAL_MAX_LINES;
      }
    }
    return most;
  });
  /** Bumped after a sort click: appfx sorts by changing `defaultSortOrder` on the definition, outside any signal. */
  private readonly sortChanges = signal(0);
  /**
   * The shown rows in the user's sort, in both modes: Clarity is told to keep this order (keepOrder in
   * sort-rows.ts), so objects sort by their text and empty values stay last both ways.
   */
  protected readonly sortedItems = computed(() => {
    this.sortChanges();
    const cache = this.rowText();
    const sorted = sortRows(this.shownItems(), this.gridColumns(), (item, field) => cache.text(item, field));
    // Pinned rows first, each part in the sort.
    const pinned = this.pinnedIds();
    if (!pinned.size) return sorted;
    const isPinned = (item: T) => pinned.has(this.idOf(item));
    return [...sorted.filter(isPinned), ...sorted.filter(item => !isPinned(item))];
  });
  /** appfx's `gridItems` in virtual mode: the rows go through `dataRange` there. One array, so no change. */
  protected readonly noRows: T[] = [];
  /** Virtual scrolling: every shown row, sorted, for appfx's `dataRange` (Clarity draws the ones on screen). */
  protected readonly virtualRange = computed(() => {
    if (!this.virtualMode()) return { total: 0, skip: 0, data: [] as T[] };
    const data = this.sortedItems();
    return { total: data.length, skip: 0, data };
  });

  /** Rows per page as the user has it: `pageSize`, or what they picked in the footer. Not saved. */
  protected readonly currentPageSize = linkedSignal(() => this.pageSize());
  /** The page on show, from 1 (Clarity's pager reports it). Not saved. */
  private readonly currentPage = signal(1);

  // ---- Columns -------------------------------------------------------------------------------

  protected readonly layoutModel: GridLayoutModel = { stretchToParentHeight: true };
  /** The built-in "Manage Columns" footer button is replaced by the cog in the toolbar. */
  protected readonly footerModel: GridFooterModel = { showFooter: true, hideColumnToggle: true };

  /** Only with row actions: a grid without them has no actions column at all. */
  private readonly hasActionsColumn = computed(() => this.rowActions().length > 0);

  /**
   * The column whose cells tint their rows for `rowColor` (appfx has no row hook, see CellBase): the
   * actions column when there is one, else the first visible column the grid renders itself.
   */
  private readonly rowPainter: Signal<string | undefined> = computed(() =>
    this.hasActionsColumn()
      ? ACTIONS_ID
      : this.columnList.managed().find(c => !c.hidden && c.columnRenderer === ContentCell)?.uid,
  );

  /**
   * The name of each row's selection checkbox: "Select" and the row's `rowLabel`, else its value in the first
   * column, as appfx does (with pins, appfx's first column is the pin column, and every box was "Select").
   */
  private readonly selectName: Signal<(item: T) => string | null> = computed(() => {
    const label = this.rowLabel();
    const field = this.columnList.managed().find(c => !c.hidden)?.field;
    return (item: T) => {
      let value: unknown = null;
      if (label) value = label(item);
      else if (field) value = valueAt(item, field);
      return typeof value === 'string' || typeof value === 'number' ? `Select ${value}` : null;
    };
  });

  /** The row menu's entries with icons resolved once (not per row). */
  protected readonly rowActionViews = computed(() =>
    this.rowActions().map(action => ({ ...action, iconView: resolveIcon(action.icon) })),
  );

  /** Built once per button style, so the grid sees the same definition every time. */
  private readonly actionsColumn: Signal<ColumnDefinition<T>> = computed(() => ({
    uid: ACTIONS_ID,
    displayName: 'Actions',
    field: '',
    hideable: false,
    // Fits the "Actions ▾" button, or the ⋯ button under the "Actions" header.
    width: this.compactRowActions() ? '72px' : '112px',
    columnRenderer: RowActionsCell,
    columnRendererConfig: {
      actions: this.rowActionViews,
      rowLabel: this.rowLabel,
      buttonLabel: this.rowActionsLabel,
      compact: this.compactRowActions,
      rowColor: this.rowColor,
      rowPainter: this.rowPainter,
      rowItems: this.rowItems,
      selectName: this.selectName,
      onAction: (action, item) => this.runRowAction(action, item),
    } satisfies RowActionsConfig<T>,
  }));
  /** Which item each row element holds (the Actions cells keep it): how the right-click menu finds its item. */
  protected readonly rowItems = new WeakMap<Element, T>();
  /** The right-click menu, while `rowContextMenu` is on and there are row actions. */
  protected readonly rowMenu = viewChild(RowMenu);
  protected readonly showRowMenu = computed(() => this.rowContextMenu() && this.hasActionsColumn());

  protected runRowAction(action: GridRowAction<T>, item: T): void {
    action.run?.(item);
    this.rowAction.emit({ action: action.id ?? action.label, item });
  }

  /**
   * With the right-click menu on, a row's right-clicks and Menu key / Shift+F10 go to it (RowMenu decides:
   * ours or the browser's). A right-click doesn't go on to appfx, whose own row handler always blocks the
   * browser's menu and, with `selection`, replaces the selection with the clicked row: caught on the way
   * down, before the row sees it. Off: appfx keeps doing that, as before.
   */
  private catchRowMenuEvents(): () => void {
    const host = this.host.nativeElement;
    const inRow = (event: Event) => event.target instanceof Element && !!event.target.closest('clr-dg-row');
    const onContextMenu = (event: MouseEvent): void => {
      const menu = this.rowMenu();
      if (!menu || !inRow(event)) return;
      event.stopPropagation();
      menu.onContextMenu(event);
    };
    const onKeydown = (event: KeyboardEvent): void => {
      if (inRow(event)) this.rowMenu()?.onKeydown(event);
    };
    host.addEventListener('contextmenu', onContextMenu, true);
    host.addEventListener('keydown', onKeydown);
    return () => {
      host.removeEventListener('contextmenu', onContextMenu, true);
      host.removeEventListener('keydown', onKeydown);
    };
  }

  private readonly actions: Signal<ColumnDefinition<T> | null> = computed(() =>
    this.hasActionsColumn() ? this.actionsColumn() : null,
  );

  // ---- Back to top ---------------------------------------------------------------------------

  /** Whether the rows are scrolled down past SCROLL_TOP_AFTER. */
  private readonly scrolledDown = signal(false);
  protected readonly showScrollTop = computed(() => this.scrollTopButton() && this.scrolledDown());
  /** The button's distance from the bottom: above the footer and the sideways scrollbar. */
  protected readonly scrollTopBottom = signal(0);

  private onRowsScroll(top: number): void {
    const down = top > SCROLL_TOP_AFTER;
    if (down && !this.scrolledDown()) {
      const host = this.host.nativeElement;
      const footer = host.querySelector<HTMLElement>('.datagrid-footer')?.offsetHeight ?? 0;
      const grid = host.querySelector<HTMLElement>('.datagrid');
      const scrollbar = grid ? grid.offsetHeight - grid.clientHeight : 0;
      this.scrollTopBottom.set(footer + scrollbar + 12);
    }
    this.scrolledDown.set(down);
  }

  /**
   * Back to the first row: smoothly, unless that's far (thousands of rows drawn on the way, with virtual
   * scrolling) or the user prefers less motion. From the keyboard, focus goes to the first row's first cell.
   */
  protected scrollToTop(event: MouseEvent): void {
    const host = this.host.nativeElement;
    const reduced = host.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    for (const box of rowScrollBoxes(host)) {
      if (!box.scrollTop) continue;
      box.scrollTo({ top: 0, behavior: reduced || box.scrollTop > SMOOTH_SCROLL_MAX ? 'auto' : 'smooth' });
    }
    this.scrolledDown.set(false);
    if (event.detail === 0) host.querySelector<HTMLElement>('clr-dg-row [role="gridcell"]')?.focus({ preventScroll: true });
  }

  // ---- Pinned rows ---------------------------------------------------------------------------

  /** Pins need ids to keep (and save) them by. */
  protected readonly canPin = computed(() => this.pinnable() && !!this.trackBy());
  protected readonly pinIconUrl = PIN_ICON_URL;
  protected readonly pinIconSolidUrl = PIN_ICON_SOLID_URL;
  protected readonly pinnedIds = computed(() => new Set<unknown>(this.canPin() ? this.pinned() : []));

  private idOf(item: T): string | number {
    return (item as Record<string, string | number>)[this.trackBy()!];
  }

  /** Pins a row (at the end of the pins), or unpins it. */
  togglePin(item: T): void {
    const id = this.idOf(item);
    const unpin = this.pinned().includes(id);
    this.pinned.update(ids => (unpin ? ids.filter(other => other !== id) : [...ids, id]));
    // The row jumps to (or from) the top: say so, as the eye sees it.
    const name = this.rowLabel()?.(item) ?? 'Row';
    void this.announcer.announce(unpin ? `${name} unpinned` : `${name} pinned to the top`);
  }

  /** Built once, so the grid sees the same definition every time. */
  private readonly pinColumn: ColumnDefinition<T> = {
    uid: PIN_ID,
    displayName: 'Pinned',
    field: '',
    hideable: false,
    width: '36px',
    columnRenderer: PinCell,
    columnRendererConfig: {
      isPinned: item => this.pinnedIds().has(this.idOf(item)),
      toggle: item => this.togglePin(item),
      rowLabel: this.rowLabel,
      selectName: this.selectName,
      pinLabel: this.pinLabel,
      unpinLabel: this.unpinLabel,
    } satisfies PinCellConfig<T>,
  };
  private readonly pin: Signal<ColumnDefinition<T> | null> = computed(() => (this.canPin() ? this.pinColumn : null));

  private readonly storageOptions = inject(DATA_GRID_STORAGE, { optional: true });
  /** The grid's key with the app-wide prefix, or nothing when there's no `storageKey`. */
  private readonly settingsKey = computed(() => {
    const key = this.storageKey();
    if (!key) return undefined;
    const prefix = this.storageOptions?.prefix;
    return (typeof prefix === 'function' ? prefix() : (prefix ?? '')) + key;
  });
  private readonly settings = new SavedSettings(
    () => this.settingsKey(),
    () => this.store(),
    state => this.usableSettings(state),
  );
  /** The settings saved under names (`saveAs`). */
  protected readonly views = new SavedViews(
    () => this.settingsKey(),
    () => this.store(),
    this.settings,
    state => this.usableSettings(state),
  );
  private readonly viewMenu = viewChild(ViewMenu);
  /** The app's own `extraState`, before any saved one: what Default, and a view saved without one, go back to. */
  private initialExtra?: Extra;

  /**
   * What the grid renders. Rebuilt when the columns, row colours or row actions change: with the saved
   * settings the first time (and when the key changes, e.g. another user), and after that with the user's
   * current ones, so unsaved changes survive.
   */
  protected readonly gridColumns = linkedSignal<
    {
      key: string | undefined;
      columns: GridColumn<T>[];
      actions: ColumnDefinition<T> | null;
      pin: ColumnDefinition<T> | null;
      rowColor: unknown;
    },
    ColumnDefinition<T>[]
  >({
    source: () => ({
      key: this.settingsKey(),
      columns: this.columns(),
      actions: this.actions(),
      pin: this.pin(),
      rowColor: this.rowColor(),
    }),
    computation: (source, previous) =>
      untracked(() => {
        // Keep the user's current columns only if there were some. A first build can happen before the
        // `columns` binding is set (a parent reading `columnState()` above the grid, while `storageKey`, a
        // static attribute, is already known): built from no columns, it holds nothing to keep, so the
        // real columns must come from storage.
        const keep = previous && previous.source.key === source.key && previous.source.columns.length > 0;
        const state = keep
          ? settingsOf(
              previous.value.filter(c => c.uid !== ACTIONS_ID && c.uid !== PIN_ID),
              this.defaultDefinitions(),
              NO_EXTRAS,
            )
          : this.savedState();
        const columns = applySettings(this.defaultDefinitions(), state);
        return [...(source.pin ? [source.pin] : []), ...columns, ...(source.actions ? [source.actions] : [])];
      }),
  });
  /** The only way the columns change (see ColumnList for Clarity's rules). */
  private readonly columnList = new ColumnList<T>(
    this.gridColumns,
    () => this.actions(),
    () => this.pin(),
  );
  protected readonly managedColumns = this.columnList.managed;
  protected readonly visibleCount = computed(() => this.managedColumns().filter(c => !c.hidden).length);
  protected readonly allVisible = computed(() => this.managedColumns().every(c => !c.hidden));

  /** Bumped when a header filter's text changes: appfx keeps the text on the definition, outside any signal. */
  private readonly columnFilterChanges = signal(0);
  /** A pause in typing in a header filter, on big tables (see onColumnFilterChange). */
  private columnFilterTimer?: ReturnType<typeof setTimeout>;

  /** Bumped by `rowsChanged()`: rows were changed in place. */
  private readonly rowsVersion = signal(0);
  /**
   * @internal Each row's searchable text and values, shared by the header filters, the search and the pills,
   * built once per row object. New when the columns change (their `format`s) or on `rowsChanged()`.
   */
  readonly rowText = computed(() => {
    this.columns();
    this.rowsVersion();
    return new RowTextCache<T>();
  });

  /**
   * The rows every visible column's header filter lets through. Clarity filters the rows it shows itself, but the
   * grid needs them too: the toolbar filters count on these, and "Showing X of Y" counts them. Uses each column's
   * `stringFilter` (see toDefinition), as Clarity does; a column with only a custom `filter` component (through
   * `options`) can't be applied here, so it's left out of the counts.
   */
  private readonly columnFilteredItems = computed(() => {
    // After rowsChanged(), everything downstream (filters, counts, the rows shown) works again.
    this.rowText();
    const active = this.activeColumnFilters();
    const items = this.items();
    if (!active.length) return items;
    // Clarity hands the filter the text lower-cased and trimmed: the same here.
    const tests = active.map(f => ({ filter: f.column.stringFilter!, search: f.text.toLowerCase() }));
    return items.filter(item => tests.every(({ filter, search }) => filter.accepts(item, search)));
  });

  /** The header filters in use (visible columns with filter text), shown as chips in the toolbar. */
  protected readonly activeColumnFilters = computed(() => {
    this.columnFilterChanges();
    return this.managedColumns()
      .filter(c => !c.hidden && c.stringFilter && typeof c.defaultFilterValue === 'string' && c.defaultFilterValue.trim())
      .map(column => ({
        column,
        id: column.uid!,
        label: this.labelOf(column),
        text: (column.defaultFilterValue as string).trim(),
      }));
  });

  /** Whether any filter is in use: toolbar filters (search, pills, team member, your own) or header filters. */
  protected readonly filtersActive = computed(
    () => this.activeColumnFilters().length > 0 || Object.keys(this.toolbarFilters.picks()).length > 0,
  );
  /** "Showing X of Y": with toolbar filters (always, also N of N), or while a header filter is in use. */
  protected readonly showTotal = computed(() => this.toolbarFilters.any() || this.activeColumnFilters().length > 0);
  /**
   * Which message shows over the rows: `'no-rows'` (none at all, once loaded; while loading, Clarity's spinner),
   * `'no-matches'` (the filters let none through, with Clear filters), or none.
   */
  protected readonly emptyState = computed<'no-rows' | 'no-matches' | null>(() => {
    if (!this.items().length) return this.loading() ? null : 'no-rows';
    return this.shownItems().length === 0 && this.filtersActive() ? 'no-matches' : null;
  });

  /** Full labels by column id. The grid's `displayName` is the short label where there is one. */
  private readonly fullLabels = computed(
    () => new Map(this.columns().map(c => [toDefinition(c).uid, c.label ?? humanize(c.field)] as const)),
  );
  /** Full labels by short label, to put back on the header cells (see clarity-dom.ts). */
  private readonly labelsByShortLabel = computed(
    () =>
      new Map(
        this.columns()
          .filter(c => c.shortLabel)
          .map(c => [c.shortLabel!, c.label ?? humanize(c.field)] as const),
      ),
  );

  protected labelOf(column: ColumnDefinition<T>): string {
    return this.fullLabels().get(column.uid) ?? column.displayName;
  }

  // ---- Public state --------------------------------------------------------------------------

  /** The columns as the user has them now: order, labels and hidden state (actions column left out). */
  readonly columnState = computed<GridColumnState[]>(() =>
    this.managedColumns().map(c => ({ id: c.uid!, label: this.labelOf(c), hidden: !!c.hidden })),
  );


  protected readonly columnMenuOpen = signal(false);
  /** Starts the ids of the cog menu's checkboxes: unique per grid. */
  protected readonly menuId = `dg-column-${nextId++}-`;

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
  private readonly announcer = inject(LiveAnnouncer);

  constructor() {
    // The grid's name (ariaLabel), on Clarity's own grid element: appfx has no input for it. And the rows'
    // selected state and place in the whole list (describeRows).
    afterEveryRender({
      write: () => {
        const host = this.host.nativeElement;
        const grid = host.querySelector('[role="grid"], [role="treegrid"]');
        const label = this.ariaLabel() ?? null;
        if (grid && grid.getAttribute('aria-label') !== label) {
          if (label === null) grid.removeAttribute('aria-label');
          else grid.setAttribute('aria-label', label);
        }
        const first = (this.currentPage() - 1) * this.currentPageSize() + 1;
        describeRows(host, {
          selectable: this.selection() !== 'none',
          paged: this.virtualMode() ? null : { first, total: this.shownItems().length },
        });
      },
    });
    this.announceChanges();
    // The toolbar's two-line layout and fades (see clarity-dom.ts).
    effect(onCleanup => {
      const row = this.toolbarStart()?.nativeElement;
      const search = this.toolbarSearch()?.nativeElement;
      const toolbar = row?.closest<HTMLElement>('.dg-toolbar');
      if (row && search && toolbar) onCleanup(maintainToolbarLayout(toolbar, search, row));
    });

    // Save the app's own state and the toolbar filters' picks when they change. Skips the first run: that's
    // the restored (or initial) value.
    let firstExtra = true;
    effect(() => {
      this.extraState();
      this.toolbarFilters.picks();
      this.pinned();
      if (firstExtra) {
        firstExtra = false;
        return;
      }
      untracked(() => this.saveState());
    });

    // `saveAs` switched on or off while the grid is on screen: the settings saved the other way.
    let hadViews: boolean | undefined;
    effect(() => {
      const views = this.viewsOn();
      if (hadViews !== undefined && views !== hadViews) untracked(() => this.discard());
      hadViews = views;
    });

    // A new font size changes how wide the columns need to be. Clarity can measure them again in place
    // (`resize()` clears the widths it set and keeps ones the user dragged); the header fixes then update the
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
          this.columnMenuOverlay()?.overlayRef?.updatePosition();
        },
        { injector: this.injector },
      );
    });

    // Header drags keep working when All (or a page size) switches virtual scrolling on or off.
    const dragDropRegistry = inject(DragDropRegistry);
    effect(() => {
      this.virtualMode();
      afterNextRender(() => refreshHeaderDropList(this.host.nativeElement, dragDropRegistry), {
        injector: this.injector,
      });
    });

    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearTimeout(this.columnFilterTimer));
    afterNextRender(() => {
      this.watchPaging(destroyRef);
      this.defaultFontSize.set(measureBaseFontSize(this.host.nativeElement));
      destroyRef.onDestroy(
        interceptAllRowsPick(
          this.host.nativeElement,
          () => this.showAllOption(),
          () => this.setPaging(ALL_ROWS, 1),
        ),
      );
      destroyRef.onDestroy(this.catchRowMenuEvents());
      destroyRef.onDestroy(trackRowsScroll(this.host.nativeElement, top => this.onRowsScroll(top)));
      const gridPattern = followGridPattern(this.host.nativeElement);
      destroyRef.onDestroy(gridPattern.undo);
      destroyRef.onDestroy(keepHeadersStillWhileResizing(this.host.nativeElement, dragDropRegistry));
      destroyRef.onDestroy(mirrorResizeLine(this.host.nativeElement, () => this.virtualMode()));
      destroyRef.onDestroy(
        maintainClarityHeaders(
          this.host.nativeElement,
          {
            hasActionsColumn: () => this.hasActionsColumn(),
            hasPinColumn: () => !!this.pin(),
            labelsByShortLabel: () => this.labelsByShortLabel(),
            gridName: () => this.ariaLabel() ?? null,
            allRowsLabel: () => (this.showAllOption() ? this.showAllLabel() : null),
            virtualGrid: () => (this.virtualMode() ? (this.datagrid() as DatagridComponent<unknown>) : undefined),
          },
          gridPattern.keepOneTabStop,
        ),
      );
    });
  }

  ngOnInit(): void {
    // Inputs are set by now, so storageKey is known. (The columns restore themselves: see gridColumns.)
    const state = this.savedState();
    this.initialExtra = this.extraState();
    const saved = this.savedFontSize(state);
    if (saved !== null) this.fontSize.set(saved);
    if (state?.extra !== undefined) this.extraState.set(state.extra as Extra);
    if (state?.pinned) this.pinned.set(state.pinned);
    if (this.pinnable() && !this.trackBy() && isDevMode()) {
      console.error('dg-data-grid: pinnable needs trackBy (pins are kept by row id); no pin buttons for now.');
    }
    // Before the toolbar filters' own ngOnInit (they're content, after the grid): they take their picks from here.
    this.toolbarFilters.restore(state?.toolbar);
  }

  /**
   * The theme in effect here: the override, or the nearest `cds-theme` above. The cog menu renders in the
   * CDK overlay, outside this element, so it carries this itself.
   */
  protected effectiveTheme(): string | null {
    return this.host.nativeElement.closest('[cds-theme]')?.getAttribute('cds-theme') ?? null;
  }

  // ---- Saving and resetting ------------------------------------------------------------------

  /**
   * Stores the current settings now: the toolbar's Save button in manual save mode. Works in auto mode too
   * (there's rarely anything left to store). With `saveAs`, into the view in use; on Default, asks for a name.
   */
  save(): void {
    if (this.viewsOn()) {
      if (this.views.active() === null) {
        this.viewMenu()?.askName();
        return;
      }
      this.views.save(this.currentSettings());
      void this.announcer.announce('View saved');
      this.unsavedChanges.set(false);
      return;
    }
    const change = this.settings.change(this.currentSettings(), this.defaultSettings());
    if (change !== undefined) this.settings.write(change);
    if (this.unsavedChanges()) void this.announcer.announce('Settings saved');
    this.unsavedChanges.set(false);
  }

  protected askViewName(): void {
    this.viewMenu()?.askName();
  }

  /** The view menu (or the toolbar's Save as): these settings under a new name, used from now on. */
  protected saveViewAs(name: string): void {
    this.views.saveAs(name, this.currentSettings());
    void this.announcer.announce(`View ${name.trim()} saved`);
    this.unsavedChanges.set(false);
  }

  /** Puts another view on the grid (`null`: Default). Unsaved changes are gone: the menu asks first. */
  protected pickView(name: string | null): void {
    this.views.select(name);
    this.discard();
  }

  protected renameView({ from, to }: { from: string; to: string }): void {
    this.views.rename(from, to);
    void this.announcer.announce(`View renamed to ${to.trim()}`);
  }

  /** Deleting the view in use puts Default on the grid; another one leaves the grid alone. */
  protected deleteView(name: string): void {
    const inUse = this.views.active() === name;
    this.views.remove(name);
    if (inUse) this.discard();
    void this.announcer.announce(`View ${name} deleted`);
  }

  protected readonly viewNameError = (name: string, renaming?: string) => this.views.nameError(name, renaming);

  /**
   * Messages that appear with the change they report go through the CDK's live region, which is always in
   * the page: a `role="status"` element added together with its text is often not read. Only changes, not
   * what the grid shows when it opens.
   */
  /** "Rows 11 to 20 of 247", or "All 247 rows": what the page shows, said when it changes. */
  private pageText(): string {
    const total = this.shownItems().length;
    const size = this.currentPageSize();
    if (size >= ALL_ROWS || this.virtualScroll()) return `All ${total} rows`;
    const first = Math.min((this.currentPage() - 1) * size + 1, total);
    return `Rows ${first} to ${Math.min(first + size - 1, total)} of ${total}`;
  }

  private announceChanges(): void {
    let lastEmpty: string | null | undefined;
    effect(() => {
      const empty = this.emptyState();
      const messages = { 'no-matches': this.noMatchesLabel, 'no-rows': this.noRowsLabel };
      const text = empty ? messages[empty]() : null;
      if (lastEmpty !== undefined && text && text !== lastEmpty) void untracked(() => this.announcer.announce(text));
      lastEmpty = text;
    });
    // WCAG 4.1.3 Status Messages: what changes without moving the focus is said too.
    let wasLoading: boolean | undefined;
    effect(() => {
      const loading = this.loading();
      if (wasLoading !== undefined && loading !== wasLoading) {
        void untracked(() => this.announcer.announce(loading ? 'Loading' : 'Loaded'));
      }
      wasLoading = loading;
    });
    let lastPage: string | undefined;
    effect(() => {
      const page = `${this.currentPage()} ${this.currentPageSize()}`;
      if (lastPage !== undefined && page !== lastPage) void untracked(() => this.announcer.announce(this.pageText()));
      lastPage = page;
    });
    let lastSelected: number | undefined;
    effect(() => {
      const count = this.selected().length;
      if (lastSelected !== undefined && count !== lastSelected) {
        void untracked(() => this.announcer.announce(count ? `${count} selected` : 'No rows selected'));
      }
      lastSelected = count;
    });
    let wasUnsaved = false;
    effect(() => {
      const unsaved = this.unsavedChanges();
      if (unsaved && !wasUnsaved) void untracked(() => this.announcer.announce('Unsaved changes'));
      wasUnsaved = unsaved;
    });
  }

  /**
   * The cog menu's "Reset all": the columns (see resetColumns), the font size, the toolbar filters (search,
   * pills, team member), rows per page and the page all back to the defaults, and the saved settings
   * forgotten. The app's own `extraState` and the pinned rows are kept.
   */
  reset(): void {
    this.applyState(null);
    this.setPaging(this.pageSize(), 1);
    this.saveState();
  }

  /**
   * Manual save mode: back to the stored settings (the toolbar's **Discard**), the app's `extraState` included.
   * With nothing stored, back to the defaults. With `saveAs`, back to the view in use.
   */
  discard(): void {
    const state = this.savedState();
    this.applyState(state);
    if (state?.extra !== undefined) this.extraState.set(state.extra as Extra);
    // Another view's value must not stay behind.
    else if (this.viewsOn()) this.extraState.set(this.initialExtra as Extra);
    this.pinned.set(state?.pinned ?? []);
    this.saveState();
  }

  /**
   * Clears every filter: the toolbar's (search, pills, team member, your own) and the header filters. Columns,
   * sort, font size and paging stay. The toolbar's **Clear filters** button and the "no rows match" message.
   */
  clearFilters(): void {
    this.toolbarFilters.reset();
    this.clearColumnFilter();
    this.saveState();
  }

  /** Clears the header filter of the column `id` (a toolbar chip's ×), or of every column. */
  protected clearColumnFilter(id?: string): void {
    if (!this.columnList.clearFilters(id)) return;
    this.columnFilterChanges.update(n => n + 1);
    this.saveState();
    // appfx's filter inputs read their text only when created: build them again, empty.
    afterNextRender(() => remeasureColumns(this.datagrid(), this.columnList.visible()), { injector: this.injector });
  }

  /**
   * Puts `state` (stored settings; `null` = the defaults) on the columns, font size and toolbar filters. The
   * app's `extraState` and paging are left to the caller.
   */
  private applyState(state: SavedGridState | null): void {
    this.columnList.restore(applySettings(this.defaultDefinitions(), state));
    const size = this.savedFontSize(state);
    this.liveFontSize.set(size);
    this.fontSize.set(size);
    this.toolbarFilters.apply(state?.toolbar);
    // Header filter text may have changed on the definitions.
    this.columnFilterChanges.update(n => n + 1);
    const sorts = this.columnList.managed().map(column => ({ column, order: column.defaultSortOrder }));
    afterNextRender(
      () => {
        // The header of the column sorted before has just reported its sort gone, and appfx then takes it off
        // every definition, the one just restored too. Back on, before the headers are built again from them.
        for (const { column, order } of sorts) column.defaultSortOrder = order;
        remeasureColumns(this.datagrid(), this.columnList.visible());
      },
      { injector: this.injector },
    );
  }

  /** Rows per page and the page, in the footer as well. */
  private setPaging(size: number, page: number): void {
    // Leaving All: Clarity's pager gets the page size first. Through `[pageSize]` alone it comes after the rows,
    // so Clarity would draw every row on one page before cutting them down (slow on a big table).
    const current = clarityPager(this.datagrid());
    if (current && size > 0 && size !== ALL_ROWS) current.page.size = size;
    this.currentPageSize.set(size);
    this.currentPage.set(page);
    // Once the page size is bound (it can move the page).
    setTimeout(() => {
      const pager = clarityPager(this.datagrid());
      if (pager) pager.currentPage = page;
    });
  }

  /** The stored font size, if it's one the slider allows. */
  private savedFontSize(state: SavedGridState | null | undefined): number | null {
    const size = state?.fontSize;
    return typeof size === 'number' && size >= this.fontSizeMin && size <= this.fontSizeMax ? size : null;
  }

  /**
   * Back to the default column order, visibility, widths, sort and filters, and save that. The font size,
   * the toolbar filters and paging are kept (Reset all does those too).
   */
  resetColumns(): void {
    this.columnList.restore(applySettings(this.defaultDefinitions(), null));
    this.saveState();
    afterNextRender(() => remeasureColumns(this.datagrid(), this.columnList.visible()), { injector: this.injector });
  }

  /**
   * Whether "Reset all" would change anything: the settings it resets (all but the app's `extraState`), rows
   * per page or the page. A method, not a computed: appfx changes widths, sort and filters on the definitions
   * in place, outside any signal; the menu re-checks it whenever it renders.
   */
  protected canReset(): boolean {
    const current = { ...this.currentSettings(), extra: undefined, pinned: undefined };
    return (
      !sameSettings(current, this.defaultSettings()) ||
      this.currentPageSize() !== this.pageSize() ||
      this.currentPage() > 1
    );
  }

  /**
   * After any change: stores the settings in auto mode; in manual mode, only notes whether they differ from
   * the stored ones (the Save button).
   */
  private saveState(): void {
    if (this.viewsOn()) {
      const defaults = { ...this.defaultSettings(), extra: this.initialExtra };
      this.unsavedChanges.set(this.views.changed(this.currentSettings(), defaults));
      return;
    }
    const change = this.settings.change(this.currentSettings(), this.defaultSettings());
    if (this.saveMode() === 'manual') {
      this.unsavedChanges.set(change !== undefined);
    } else if (change !== undefined) {
      this.settings.write(change);
    }
  }

  /** The stored settings: the view in use with `saveAs`, else the grid's one entry. `null`: the defaults. */
  private savedState(): SavedGridState | null {
    return this.viewsOn() ? this.views.read() : this.settings.read();
  }

  /** The settings as the user has them now (appfx keeps widths, sort and filters on the definitions). */
  private currentSettings(): SavedGridState {
    return this.usableSettings(
      settingsOf(this.managedColumns(), this.defaultDefinitions(), {
        fontSize: this.fontSize(),
        extra: this.extraState(),
        toolbar: this.toolbarFilters.picks(),
        pinned: this.pinned(),
      }),
    );
  }

  /**
   * `state` less what the user can't change here: widths without `resizableColumns`, the font size without
   * `fontSizeControl`, pins without `pinnable` (and `trackBy`).
   */
  private usableSettings(state: SavedGridState): SavedGridState {
    const { widths, fontSize, pinned, ...rest } = state;
    return {
      ...rest,
      ...(widths && this.resizableColumns() ? { widths } : {}),
      ...(fontSize !== undefined && this.fontSizeControl() ? { fontSize } : {}),
      ...(pinned && this.canPin() ? { pinned } : {}),
    };
  }

  /** The settings of an untouched grid. */
  private defaultSettings(): SavedGridState {
    const defaults = this.defaultDefinitions();
    return settingsOf(applySettings(defaults, null), defaults, NO_EXTRAS);
  }

  /** Fresh definitions for the `columns` input, in its order, ready for the grid. */
  private defaultDefinitions(): ColumnDefinition<T>[] {
    const defs = this.columns().map(column => toDefinition(column, () => this.rowText()));
    // Row tinting needs a cell of ours in each row: with rowColor, plain columns use ContentCell too
    // (it shows the value the same way), and every ContentCell can tint (see rowPainter).
    const rowColor = this.rowColor();
    for (const def of defs) {
      if (rowColor && !def.columnRenderer) {
        def.columnRenderer = ContentCell;
        def.columnRendererConfig = {};
      }
      if (def.columnRenderer === ContentCell) {
        const config = def.columnRendererConfig as ContentCellConfig<T>;
        def.columnRendererConfig = { ...config, rowColor: this.rowColor, rowPainter: this.rowPainter };
      }
    }
    return defs;
  }

  private store(): DataGridStore | null {
    if (this.storageOptions?.storage) return this.storageOptions.storage;
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null; // Reading localStorage itself throws in some sandboxed frames.
    }
  }

  // ---- Column changes (header drag, cog menu) --------------------------------------------------

  /** After a column is dragged (or moved with the keyboard) to a new position. */
  protected onColumnOrderChange(event: { columns: ColumnDefinition<T>[] }): void {
    this.columnList.adoptOrder(event.columns);
    this.saveState();
  }

  /** A column dropped at a new place in the cog menu's list. */
  protected onMenuDrop(event: CdkDragDrop<unknown>): void {
    this.columnList.move(event.previousIndex, event.currentIndex);
    this.saveState();
  }

  /** ↑/↓ on a column's handle in the cog menu moves it, and keeps focus on the handle. */
  protected onHandleKey(event: KeyboardEvent, index: number): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const target = index + (event.key === 'ArrowUp' ? -1 : 1);
    event.preventDefault();
    if (target < 0 || target >= this.managedColumns().length) return;
    const uid = this.managedColumns()[index].uid!;
    const list = (event.target as HTMLElement).closest('ul');
    this.columnList.move(index, target);
    this.saveState();
    const columns = this.managedColumns();
    void this.announcer.announce(
      `${this.labelOf(columns[target])} moved to position ${target + 1} of ${columns.length}`,
    );
    // The row moves in the DOM, which can drop focus: put it back on the same handle.
    afterNextRender(
      () => list?.querySelector<HTMLElement>(`[data-dg-handle="${CSS.escape(uid)}"]`)?.focus(),
      { injector: this.injector },
    );
  }

  protected toggleColumn(column: ColumnDefinition<T>, visible: boolean): void {
    this.columnList.setVisible(column, visible);
    this.saveState();
  }

  protected showAllColumns(): void {
    this.columnList.showAll();
    this.saveState();
  }

  /** Whether a bulk action is greyed out for the rows selected now. */
  protected bulkActionDisabled(action: GridBulkAction<T>): boolean {
    return !!action.disabled?.(this.selected());
  }

  /** An entry picked from the Bulk actions menu: run it on (a copy of) the selected rows, and report it. */
  protected runBulkAction(action: GridBulkAction<T>): void {
    const items = [...this.selected()];
    if (!items.length || action.disabled?.(items)) return;
    action.run?.(items);
    this.bulkAction.emit({ action: action.id ?? action.label, items });
  }

  /** On release of the slider (or reset, with `null`): keep the size and re-render the grid at it. */
  protected commitFontSize(size: number | null): void {
    if (size === this.defaultFontSize()) size = null;
    this.liveFontSize.set(size);
    this.fontSize.set(size);
    this.saveState();
  }

  /**
   * A header was clicked to sort: ascending, descending, then no sort (the app's own row order). appfx emits
   * before it sets `defaultSortOrder`, so the rows are sorted again (sortedItems) a microtask later; and saved.
   */
  protected onSortChange(): void {
    queueMicrotask(() => this.sortChanges.update(n => n + 1));
    this.scheduleSave();
  }

  /** A header filter's text changed (appfx has put it on the definition): recount, and save. */
  protected onColumnFilterChange(): void {
    this.scheduleSave();
    // Clarity filters the rows at once. The grid's own pass (counts, "Showing X of Y") waits for a pause in
    // typing on big tables, so each keystroke doesn't recount them all; small tables recount at once.
    clearTimeout(this.columnFilterTimer);
    const recount = () => this.columnFilterChanges.update(n => n + 1);
    // With virtual scrolling the grid's own pass is what filters the rows on screen: no waiting.
    if (!this.virtualMode() && this.items().length > BIG_TABLE) this.columnFilterTimer = setTimeout(recount, 150);
    else recount();
  }

  /**
   * Tells the grid rows were changed in place (`row.status = 'Done'` in the same array): the filters, counts
   * and search work from the new values. Not needed when you pass a new array with the changed row replaced
   * by a new object (`{ ...row, status: 'Done' }`): the grid sees that by itself.
   */
  rowsChanged(): void {
    this.rowsVersion.update(n => n + 1);
  }

  /**
   * After a width, sort or filter change in the grid. appfx keeps those on the column definitions, but
   * reports a sort before it updates the definition, so save once its handler has finished.
   */
  protected scheduleSave(): void {
    queueMicrotask(() => this.saveState());
  }

  /**
   * Follows the footer's page and "items per page", for "Reset all" (they're not saved: each visit starts
   * on page 1 at `pageSize`).
   */
  private watchPaging(destroyRef: DestroyRef): void {
    const page = clarityPager(this.datagrid())?.page;
    if (!page) return;
    const subscriptions = [
      page.sizeChange.subscribe(size => {
        if (size > 0 && size !== this.currentPageSize()) this.currentPageSize.set(size);
      }),
      page.change.subscribe(current => {
        if (current !== this.currentPage()) this.currentPage.set(current);
      }),
    ];
    destroyRef.onDestroy(() => subscriptions.forEach(s => s.unsubscribe()));
  }
}

/**
 * Turns the short `GridColumn` form into appfx-datagrid's `ColumnDefinition`. Always a fresh object. With
 * `rowText`, the header filter reads each row's text from the grid's cache.
 */
function toDefinition<T>(column: GridColumn<T>, rowText?: () => RowTextCache<T>): ColumnDefinition<T> {
  // The per-field function types (value: T[K]) don't survive the generic; ContentCell passes the field's value.
  const content: ContentCellConfig<T> = {
    format: column.format as ContentCellConfig<T>['format'],
    link: column.link as ContentCellConfig<T>['link'],
    icon: column.icon as ContentCellConfig<T>['icon'],
    subtext: column.subtext as ContentCellConfig<T>['subtext'],
    each: column.each as ContentCellConfig<T>['each'],
    tag: column.tag,
    empty: column.empty,
  };
  const definition: ColumnDefinition<T> = {
    uid: column.id ?? column.field,
    displayName: column.shortLabel ?? column.label ?? humanize(column.field),
    field: column.field,
    hidden: column.hidden ?? false,
    hideable: column.hideable ?? true,
  };
  const sortable = column.sortable ?? true;
  const filterable = column.filterable ?? true;
  // appfx shows the header filter whenever `sortAndFilterByField` is set (and Clarity then sorts by it too), so
  // it's set only for both; a sort alone is `sortComparator`, a filter alone `stringFilter`.
  if (sortable && filterable) definition.sortAndFilterByField = column.field;
  if (sortable) {
    // The grid sorts the rows itself (sortedItems: objects by their text, empty values last both ways);
    // Clarity shows the arrows and keeps that order.
    definition.sortComparator = keepOrder(column.id ?? column.field);
  }
  if (filterable) {
    // The header filter. appfx's own compares `'' + value`, so objects and arrays (an author `{ name, email }`,
    // a list of people) never match: "[object Object]". This one searches what the toolbar search does, for
    // this column: the raw value all the way in, dates in several forms, and what the cell shows.
    // Clarity calls it for every row on every filter pass, and the grid too (columnFilteredItems): the text
    // comes from the cache, built once per row.
    definition.stringFilter = {
      accepts: (item: T, search: string) =>
        textMatches(rowText ? rowText().text(item, column.field, column) : fieldText(item, column.field, column), search),
    };
  }
  if (column.width) definition.width = column.width;
  if (column.renderer) {
    definition.columnRenderer = column.renderer;
    definition.columnRendererConfig = column.rendererConfig;
  } else if (
    content.format ||
    content.link ||
    content.icon ||
    content.subtext ||
    content.each ||
    content.tag ||
    content.empty !== undefined
  ) {
    definition.columnRenderer = ContentCell;
    definition.columnRendererConfig = content;
  }
  return { ...definition, ...column.options };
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
