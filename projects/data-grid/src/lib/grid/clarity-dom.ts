import type { DragDropRegistry } from '@angular/cdk/drag-drop';
import type { Observable } from 'rxjs';
import { ColumnDefinition, DatagridComponent } from '@clr/addons/datagrid';

/*
 * Everything that depends on appfx-datagrid's and Clarity's DOM and private fields lives here: the
 * checklist for an appfx or Clarity upgrade. See CLAUDE.md ("appfx-datagrid / Clarity 18 gotchas").
 */

/** What the header fixes need to know about the grid. */
export interface HeaderFacts {
  /** Whether the last column is the actions column (sticky on the right). */
  hasActionsColumn: () => boolean;
  /** Whether the first column is the pin column (`pinnable`). */
  hasPinColumn: () => boolean;
  /** Full labels by short label: headers showing a short label get the full one as tooltip and name. */
  labelsByShortLabel: () => Map<string, string>;
  /** The grid's name (`ariaLabel`), for the select-all checkbox ("Select all Tasks"); null leaves Clarity's. */
  gridName: () => string | null;
  /** The text of the footer's "every row" page size (ALL_ROWS), or `null` when the grid doesn't offer it. */
  allRowsLabel: () => string | null;
  /** Virtual scrolling only: appfx's grid, whose scroller is told the rows' real height (fitVirtualRows). */
  virtualGrid: () => DatagridComponent<unknown> | undefined;
}

/**
 * The page size that shows every row: Clarity's page size select only takes numbers, so "All" is a number no
 * table reaches, renamed in the footer (see labelAllRowsOption).
 */
export const ALL_ROWS = 1_000_000_000;

/**
 * Virtual scrolling: Clarity's scroller places rows by a fixed row height, which appfx sets to 25px, but the
 * grid's rows are taller (and follow the font size). Tells it the height of a rendered row (all rows are one
 * line high in this mode: see `.dg-virtual` in data-grid.scss). `virtualScroll.itemSize` is Clarity's public
 * setter on its virtual scroll directive; appfx keeps the datagrid in `clrDatagrid`.
 */
function fitVirtualRows(grid: DatagridComponent<unknown> | undefined, host: HTMLElement): void {
  if (!grid) return;
  const scroller = (grid as unknown as { clrDatagrid?: { virtualScroll?: { itemSize: number } } }).clrDatagrid
    ?.virtualScroll;
  // The tallest of the first few drawn rows, not the first: rows after the first have a 1px top border, so
  // the first is 1px shorter, and sizing by it left the scroll area short by 1px a row (the last rows of a
  // long table out of reach: 1,000 rows lost 16).
  const rows = Array.from(host.querySelectorAll<HTMLElement>('.datagrid-rows clr-dg-row')).slice(0, 5);
  if (!scroller || !rows.length) return;
  const height = Math.max(...rows.map(row => Math.round(row.getBoundingClientRect().height)));
  if (height > 0 && scroller.itemSize !== height) scroller.itemSize = height;
}

/**
 * Virtual scrolling: the rows scroll in their own box (`.datagrid-content-virtual`), and Clarity ends the header
 * with an empty column (`.datagrid-row-sticky-scroll`) standing in for that box's scrollbar, always 16px. Where
 * scrollbars take less room (overlay scrollbars take none) the header is narrower than the rows, and the sticky
 * Actions header stops short of its cells. Sizes that column to the real scrollbar, and has the sticky Actions
 * header stick that far in from the right edge, over its cells. A no-op outside that mode.
 */
function fitScrollbarSpacer(host: HTMLElement): void {
  const content = host.querySelector<HTMLElement>('.datagrid-content-virtual');
  const spacer = host.querySelector<HTMLElement>('.datagrid-header .datagrid-row-sticky-scroll > .datagrid-column');
  if (!content || !spacer) return;
  const scrollbar = content.offsetWidth - content.clientWidth;
  // The header box is as wide as the rows box with its scrollbar: the sticky Actions header sticks that much
  // in from the right, like its cells do in the rows box (data-grid.scss reads it).
  host.style.setProperty('--dg-virtual-scrollbar', `${scrollbar}px`);
  const flex = `0 0 ${scrollbar}px`;
  // Only on a change: the write is a style mutation that runs the checks again.
  if (spacer.dataset['dgFlex'] === flex) return;
  spacer.dataset['dgFlex'] = flex;
  spacer.style.flex = flex;
  spacer.style.minWidth = `${scrollbar}px`;
  spacer.style.width = `${scrollbar}px`;
  // Its separator line would show as a stray line at the edge when there's no room.
  spacer.classList.toggle('dg-no-scrollbar', scrollbar === 0);
}

/**
 * Clarity's page size select shows each option as its number (`{{ option }}`): the ALL_ROWS one gets `label`
 * instead. Its text is set once per option element (Clarity tracks options by value, so it's kept), and the
 * check runs on every mutation, so a re-created select is renamed too.
 */
/**
 * Catches the footer's All (ALL_ROWS) being picked before Clarity sees it, while `goesVirtual()`: Clarity would
 * set its page size at once and draw every row through the paged template, and only then would the grid hear
 * of it and switch to virtual scrolling (every row built for nothing). `onPick` switches first; the new page
 * size reaches Clarity through the grid's `[pageSize]`, after its paged rows are gone. Returns the undo.
 */
export function interceptAllRowsPick(host: HTMLElement, goesVirtual: () => boolean, onPick: () => void): () => void {
  const listener = (event: Event) => {
    const select = event.target as HTMLElement | null;
    if (!(select instanceof HTMLSelectElement) || !select.matches('select.clr-page-size-select')) return;
    // Angular's select writes values as "<index>: <value>".
    if (!select.value.endsWith(String(ALL_ROWS)) || !goesVirtual()) return;
    event.stopImmediatePropagation();
    onPick();
  };
  // Capture: runs before Clarity's own listener on the select.
  host.addEventListener('change', listener, true);
  return () => host.removeEventListener('change', listener, true);
}

/**
 * The dotted line Clarity shows while a column is resized lives inside the header cell, as tall as the table. In
 * virtual mode Clarity's header box scrolls sideways (`overflow: auto hidden`), which clips the line to the
 * header: no line over the rows. While `virtual()`, a resize (pointer or keyboard on a column handle) shows a copy
 * of the line in the host (`.dg-resize-line`), outside the header, following Clarity's line (its moves and its
 * "too wide" colour) until it hides. Returns the undo.
 */
export function mirrorResizeLine(host: HTMLElement, virtual: () => boolean): () => void {
  const line = document.createElement('div');
  line.className = 'dg-resize-line';
  line.hidden = true;
  host.appendChild(line);
  let follow: MutationObserver | undefined;

  const stop = () => {
    follow?.disconnect();
    follow = undefined;
    line.hidden = true;
  };
  const place = (tracker: HTMLElement) => {
    if (getComputedStyle(tracker).display === 'none') return stop();
    const table = host.querySelector('.datagrid-table');
    if (!table) return stop();
    const box = host.getBoundingClientRect();
    const at = tracker.getBoundingClientRect();
    const top = table.getBoundingClientRect().top;
    line.hidden = false;
    line.style.left = `${at.left - box.left}px`;
    line.style.top = `${top - box.top}px`;
    line.style.height = `${table.clientHeight}px`;
    line.classList.toggle('dg-resize-line-max', tracker.classList.contains('exceeded-max'));
  };
  const start = (event: Event) => {
    if (!virtual() || !(event.target instanceof Element)) return;
    const tracker = event.target
      .closest('.datagrid-column-separator')
      ?.querySelector<HTMLElement>('.datagrid-column-resize-tracker');
    if (!tracker) return;
    follow?.disconnect();
    // Clarity shows, moves (transform) and hides the line by its style, and marks "too wide" by a class.
    follow = new MutationObserver(() => place(tracker));
    follow.observe(tracker, { attributes: true, attributeFilter: ['style', 'class'] });
  };
  // Capture: before the drag (or the first arrow key) shows Clarity's line.
  host.addEventListener('pointerdown', start, true);
  host.addEventListener('keydown', start, true);
  return () => {
    stop();
    line.remove();
    host.removeEventListener('pointerdown', start, true);
    host.removeEventListener('keydown', start, true);
  };
}

function labelAllRowsOption(host: HTMLElement, label: string | null): void {
  if (!label) return;
  for (const option of host.querySelectorAll<HTMLOptionElement>('select.clr-page-size-select option')) {
    if (option.textContent?.trim() === String(ALL_ROWS)) option.textContent = label;
  }
}

/**
 * Keeps Clarity's header and rows in shape, for as long as the returned function isn't called: full labels on
 * short headers, the sticky actions header, and body cells as wide as their header cells. Runs on every DOM or
 * style change in the grid (Clarity sets widths as inline styles) and on size changes (a wider window stretches
 * the headers without any mutation). Call after the grid's first render.
 */
export function maintainClarityHeaders(host: HTMLElement, facts: HeaderFacts): () => void {
  let observed = new Set<HTMLElement>();
  let frame = 0;
  // On the next frame, not in the callback: decorating writes cell widths, and layout changes inside a
  // ResizeObserver callback make the browser report a "ResizeObserver loop" error.
  const resizes = new ResizeObserver(() => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      decorate();
    });
  });

  const decorate = () => {
    const headers = headerCells(host);
    showFullLabels(headers, facts.labelsByShortLabel());
    nameHeaderControls(host, headers, facts.gridName());
    tagActionsHeader(headers, facts.hasActionsColumn());
    tagPinHeader(headers, facts.hasPinColumn());
    alignCells(host, headers);
    labelAllRowsOption(host, facts.allRowsLabel());
    fitVirtualRows(facts.virtualGrid(), host);
    fitScrollbarSpacer(host);
    fitPinColumn(host, facts.hasPinColumn());
    untabCellControls(host);
    // Header cells are re-created as columns change: watch the current ones, drop the ones that are gone.
    const current = new Set(headers);
    for (const cell of observed) if (!current.has(cell)) resizes.unobserve(cell);
    for (const cell of current) if (!observed.has(cell)) resizes.observe(cell);
    observed = current;
  };

  const mutations = new MutationObserver(decorate);
  mutations.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  resizes.observe(host);
  decorate();
  return () => {
    cancelAnimationFrame(frame);
    mutations.disconnect();
    resizes.disconnect();
  };
}

/**
 * Real header cells only. While a column is dragged, CDK adds a copy of it to the header row (appfx sets the
 * preview container to 'parent'), as its last cell, plus a placeholder where it was.
 */
function headerCells(host: HTMLElement): HTMLElement[] {
  return Array.from(
    host.querySelectorAll<HTMLElement>(
      '.datagrid-header .datagrid-row-scrollable > clr-dg-column:not(.cdk-drag-preview, .cdk-drag-placeholder)',
    ),
  );
}

/**
 * Rows already given the current header widths: the widths (joined) and the row's first and last cell then.
 * A row is skipped while all three are the same, so a change elsewhere (a filter, a new page) only costs a
 * check per row, not per cell. New cells (a column moved, shown or rebuilt) change the first or last cell.
 */
const alignedRows = new WeakMap<HTMLElement, { widths: string; first: Element | null; last: Element | null }>();

/**
 * Gives every body cell the width of its header cell, so rows always line up with the header. Clarity hands
 * header widths to cells by position at several moments, and after drags, sorts and resets those get out of
 * step. `flex-basis`, not `width`: Clarity sets `width` itself and clears it when it re-measures.
 */
function alignCells(host: HTMLElement, headers: HTMLElement[]): void {
  const rows = host.querySelectorAll<HTMLElement>('.datagrid-rows .datagrid-row-scrollable > .datagrid-scrolling-cells');
  if (!rows.length || !headers.length) return;
  // Read every width first, then write, so the browser lays out once.
  const flex = headers.map(cell => `0 0 ${cell.getBoundingClientRect().width}px`);
  const widths = flex.join('|');
  rows.forEach(row => {
    const done = alignedRows.get(row);
    if (done && done.widths === widths && done.first === row.firstElementChild && done.last === row.lastElementChild) {
      return;
    }
    const cells = row.querySelectorAll<HTMLElement>(':scope > clr-dg-cell');
    if (cells.length !== flex.length) return;
    alignedRows.set(row, { widths, first: row.firstElementChild, last: row.lastElementChild });
    cells.forEach((cell, index) => {
      // Only write when it changes: each write is a style mutation that runs this again. Compared with what
      // was last written (a data attribute, not watched), since the browser may reformat style.flex.
      if (cell.dataset['dgFlex'] !== flex[index]) {
        cell.dataset['dgFlex'] = flex[index];
        cell.style.flex = flex[index];
      }
    });
  });
}

/** A header's own title text: without the sort icon, whose SVG has text of its own. */
function titleText(title: HTMLElement): string {
  return Array.from(title.childNodes)
    .filter(node => node.nodeType === Node.TEXT_NODE)
    .map(node => node.textContent)
    .join('')
    .trim();
}

const setLabel = (element: Element | null, label: string | null): void => {
  if (!element || element.getAttribute('aria-label') === label) return;
  if (label === null) element.removeAttribute('aria-label');
  else element.setAttribute('aria-label', label);
};

/** Clarity's narrowest column, in px (its ColumnResizer's MIN_COLUMN_WIDTH). */
const MIN_COLUMN_WIDTH = 96;

/**
 * A column's resize handle as a slider: its width in px, ←/→ to change it (Clarity's keys). Clarity's is a plain
 * button, on which a screen reader stays in its reading mode, where ←/→ read text: the handle didn't resize with
 * NVDA running (user's test). On a slider NVDA switches to its focus mode, and says the width as it changes.
 */
function describeResizeHandle(cell: HTMLElement, column: string): void {
  const handle = cell.querySelector('.datagrid-column-handle');
  if (!handle) return;
  const width = Math.round(cell.getBoundingClientRect().width);
  const max = Number.parseFloat(getComputedStyle(cell).maxWidth);
  const values: Record<string, string> = {
    role: 'slider',
    'aria-label': `${column} width`,
    'aria-orientation': 'horizontal',
    'aria-valuemin': String(MIN_COLUMN_WIDTH),
    'aria-valuemax': String(Number.isFinite(max) ? Math.max(Math.round(max), width) : Math.max(width, 2000)),
    'aria-valuenow': String(width),
    'aria-valuetext': `${width} pixels`,
  };
  for (const [name, value] of Object.entries(values)) {
    if (handle.getAttribute(name) !== value) handle.setAttribute(name, value);
  }
}

/**
 * Names that say which column or grid a header control is for (W3C's naming guidance: unique names for controls
 * of one role). Clarity names every resize handle "Column resize handle"; its filter button "{column} filter",
 * lowercased ("id filter") and only once, when the header is created, while header cells are reused as columns
 * move, so the name could be another column's; and the select-all checkbox "Select All", whatever the grid.
 * The header cell itself is named after its column too: named from its content, it read "Title Resize Title
 * Use left or right key to resize the column" in NVDA (user's test), and screen readers repeat a column's header
 * name on every move into the column.
 */
function nameHeaderControls(host: HTMLElement, headers: HTMLElement[], gridName: string | null): void {
  for (const cell of headers) {
    const title = cell.querySelector<HTMLElement>('.datagrid-column-title');
    const name = title ? (title.getAttribute('aria-label') ?? titleText(title)) : '';
    if (!name) continue;
    setLabel(cell, name);
    setLabel(cell.querySelector('.datagrid-filter-toggle'), `${name} filter`);
    describeResizeHandle(cell, name);
  }
  const selectAll = host.querySelector('.datagrid-header [role="columnheader"].datagrid-select input');
  setLabel(selectAll, gridName ? `Select all ${gridName}` : null);
  hideReplacedLabel(selectAll);
}

/**
 * Hides Clarity's own hidden label of a selection checkbox from screen readers while our `aria-label` names the
 * box: the focus is on the cell (followGridPattern), and a screen reader reads all of the cell, so both names
 * were said ("Select TE-1339 Proofread… TE-1339", user's NVDA test).
 */
export function hideReplacedLabel(input: Element | null): void {
  const label = input?.parentElement?.querySelector(':scope > label');
  if (!input || !label) return;
  const hidden = input.hasAttribute('aria-label') ? 'true' : null;
  if (label.getAttribute('aria-hidden') === hidden) return;
  if (hidden) label.setAttribute('aria-hidden', hidden);
  else label.removeAttribute('aria-hidden');
}

/**
 * Headers with a short label get the full label as their tooltip and as the title's accessible name. Header
 * cells are reused as columns move, so match them by their label text, and clear what no longer applies.
 */
function showFullLabels(headers: HTMLElement[], labels: Map<string, string>): void {
  for (const cell of headers) {
    const title = cell.querySelector<HTMLElement>('.datagrid-column-title');
    if (!title) continue;
    const text = titleText(title);
    const full = labels.get(text);
    if (full) {
      cell.title = full;
      cell.setAttribute('data-dg-full-label', '');
      title.setAttribute('aria-label', full);
    } else if (cell.hasAttribute('data-dg-full-label')) {
      // Only undo what this set, never Clarity's own attributes.
      cell.removeAttribute('title');
      cell.removeAttribute('data-dg-full-label');
      title.removeAttribute('aria-label');
    }
  }
}

/**
 * The actions column's header sticks to the right edge like its cells (data-grid.scss). Clarity reuses header
 * cells when columns move, so every other header is untagged.
 */
function tagActionsHeader(headers: HTMLElement[], hasActionsColumn: boolean): void {
  const actionsHeader = hasActionsColumn ? headers[headers.length - 1] : undefined;
  for (const cell of headers) cell.classList.toggle('dg-actions-column', cell === actionsHeader);
}

/**
 * Marks the host `dg-pointer-focus` from a press of the mouse (or a touch) until the next key. Clarity focuses
 * a cell on every mousedown in it, from script, and Chromium counts that focus as `:focus-visible`, so the
 * pseudo-class can't tell a click from the arrow keys: data-grid.scss hides the cell outline by this class.
 */
export function trackPointerFocus(host: HTMLElement): () => void {
  const mark = (pointer: boolean) => (): void => {
    if (host.classList.contains('dg-pointer-focus') !== pointer) host.classList.toggle('dg-pointer-focus', pointer);
  };
  const onPointer = mark(true);
  const onKey = mark(false);
  host.addEventListener('pointerdown', onPointer, true);
  host.addEventListener('keydown', onKey, true);
  return () => {
    host.removeEventListener('pointerdown', onPointer, true);
    host.removeEventListener('keydown', onKey, true);
  };
}

/**
 * Follows the rows' scrolling: marks the host `dg-scrolled-x` while they're scrolled sideways (the pin
 * column's shadow), and reports how far down they are (the Back to top button). Scroll events don't bubble:
 * caught on the way down, from Clarity's scroll boxes only (`.datagrid`; with virtual scrolling the rows scroll
 * in `.datagrid-content-virtual`), not the toolbar's filter row.
 */
export function trackRowsScroll(host: HTMLElement, onScrollTop: (top: number) => void): () => void {
  const onScroll = (event: Event): void => {
    const box = event.target;
    if (!(box instanceof HTMLElement) || !box.matches(ROW_SCROLL_BOXES)) return;
    const scrolled = box.scrollLeft > 0;
    if (host.classList.contains('dg-scrolled-x') !== scrolled) host.classList.toggle('dg-scrolled-x', scrolled);
    onScrollTop(Math.max(...rowScrollBoxes(host).map(el => el.scrollTop)));
  };
  host.addEventListener('scroll', onScroll, { capture: true, passive: true });
  return () => host.removeEventListener('scroll', onScroll, { capture: true });
}

const ROW_SCROLL_BOXES = '.datagrid, .datagrid-content-virtual';

/** The boxes the rows scroll in. */
export function rowScrollBoxes(host: HTMLElement): HTMLElement[] {
  return Array.from(host.querySelectorAll<HTMLElement>(ROW_SCROLL_BOXES));
}

/**
 * The pin column sticks to the left edge when the grid scrolls sideways, just after Clarity's own sticky
 * cells (the selection checkbox). Clarity measures those for its pinned columns only, so the grid does:
 * `--dg-row-controls-width` on the host (data-grid.scss reads it).
 */
function fitPinColumn(host: HTMLElement, hasPinColumn: boolean): void {
  if (!hasPinColumn) return;
  const controls = ':scope > .datagrid-row-sticky:not(.datagrid-row-sticky-scroll)';
  // Both are a .datagrid-row-master: the header's, and the rows' (in clr-dg-row).
  const header = host.querySelector('.datagrid-header .datagrid-row-master')?.querySelector(controls);
  const row = host.querySelector('clr-dg-row .datagrid-row-master')?.querySelector(controls);
  setWidthVariable(host, '--dg-header-controls-width', header ?? row);
  setWidthVariable(host, '--dg-row-controls-width', row ?? header);
}

/** Sets `name` on the host to the element's width (0 without one), only on a change: a style write runs the checks again. */
function setWidthVariable(host: HTMLElement, name: string, element: Element | null | undefined): void {
  const width = `${element?.getBoundingClientRect().width ?? 0}px`;
  if (host.style.getPropertyValue(name) !== width) host.style.setProperty(name, width);
}

/** The pin column's header (first): its label is for screen readers only (data-grid.scss). Headers are reused. */
function tagPinHeader(headers: HTMLElement[], hasPinColumn: boolean): void {
  const pinHeader = hasPinColumn ? headers[0] : undefined;
  for (const cell of headers) cell.classList.toggle('dg-pin-column', cell === pinHeader);
}

/** What the grid uses of Clarity's pager (ClrDatagridPagination and its Page service), private in appfx. */
export interface ClarityPager {
  currentPage: number;
  page: { size: number; change: Observable<number>; sizeChange: Observable<number> };
}

/** Clarity's pager inside appfx, once rendered. */
export function clarityPager(grid: DatagridComponent<unknown> | undefined): ClarityPager | undefined {
  return (grid as unknown as { clrDatagridPagination?: ClarityPager } | undefined)?.clrDatagridPagination;
}

/**
 * Call after virtual scrolling was turned on or off. appfx then swaps the header drop list's container, but CDK
 * looks up the list's scroll containers (that one included) only on the first drag: after a swap the next drag
 * threw halfway ("reading 'clientRect'"), leaving the header outside the grid. Clears CDK's private "already
 * looked up" flag, so the next drag looks again.
 */
export function refreshHeaderDropList(host: HTMLElement, registry: DragDropRegistry): void {
  const header = headerCells(host)[0];
  const list = header && registry.getDragDirectiveForNode(header)?.dropContainer;
  if (list) (list as unknown as { _scrollableParentsResolved: boolean })._scrollableParentsResolved = false;
}

/** The grid's cells, header cells included (Clarity's roles). */
const CELLS = '[role="gridcell"], [role="columnheader"]';
/** Clarity's scroll boxes: the rows (paged), the rows and the header (virtual). */
const SCROLL_BOXES = '.datagrid, .datagrid-content-virtual, .datagrid-header';
/** What a keyboard user operates inside a cell. */
const CONTROLS = 'a[href], button, input, select, textarea, [contenteditable="true"]';
const ENABLED_CONTROLS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

/**
 * The WAI-ARIA grid pattern (https://www.w3.org/WAI/ARIA/apg/patterns/grid/): the grid is one Tab stop, and the
 * arrow keys move between cells (Clarity's roving tabindex). Clarity takes its own row checkboxes out of the Tab
 * order, but not the controls in its headers (sort, filter, resize handle) nor ours in the cells (pin, links,
 * Actions): each was a Tab stop. All of them are `tabindex="-1"` here, and reached with the arrow keys
 * (followGridPattern). The resize handles also get Clarity's `drag-handle` class: with it, Clarity's grid
 * navigation leaves ←/→ to the handle, which resizes its column with them.
 * Clarity's scroll boxes (the rows', and in virtual mode the header's) get `tabindex="-1"` too: Chrome makes a
 * scroll box with nothing tabbable inside a Tab stop of its own, so once the controls were out, Tab after the grid's
 * stop landed on the rows' box, with no focus ring (user's report). The arrow keys scroll it, through the cells.
 */
function untabCellControls(host: HTMLElement): void {
  for (const control of host.querySelectorAll<HTMLElement>(
    `:is(${CELLS}) :is(${CONTROLS}):not([tabindex="-1"])`,
  )) {
    control.tabIndex = -1;
  }
  for (const handle of host.querySelectorAll('.datagrid-column-handle:not(.drag-handle)')) {
    handle.classList.add('drag-handle');
  }
  for (const box of host.querySelectorAll<HTMLElement>(`:is(${SCROLL_BOXES}):not([tabindex])`)) {
    box.tabIndex = -1;
  }
  // Clarity puts its Tab stop back on the first cell when the page or the columns change (resetKeyGrid), but not
  // when a filter takes out the row that held it: with no stop left, Tab skipped the grid (user's report).
  const stop =
    host.querySelector<HTMLElement>(`:is(${CELLS})[tabindex="0"]`) ??
    host.querySelector<HTMLElement>('[role="columnheader"]:not(.datagrid-hidden-column)');
  if (stop) makeTabStop(host, stop);
}

/** The controls a keyboard user can operate in a cell, in order (disabled and hidden ones left out). */
function controlsIn(cell: HTMLElement): HTMLElement[] {
  return Array.from(cell.querySelectorAll<HTMLElement>(ENABLED_CONTROLS)).filter(
    control => control.checkVisibility?.() ?? true,
  );
}

/** Makes a cell the grid's one Tab stop (roving tabindex), and no other cell. */
function makeTabStop(host: HTMLElement, cell: HTMLElement): void {
  if (cell.tabIndex === 0) return;
  for (const other of host.querySelectorAll<HTMLElement>(`:is(${CELLS})[tabindex="0"]`)) other.tabIndex = -1;
  cell.tabIndex = 0;
}

/** A control that switches something on or off where it is: a checkbox, a radio, a toggle button (the pin). */
const isToggle = (control: HTMLElement): boolean =>
  control.matches('input[type="checkbox"], input[type="radio"], [aria-pressed]');

/**
 * The rest of the grid pattern that Clarity leaves out, for as long as the returned function isn't called.
 * The keyboard focus stays on the cells, not on the controls in them: a screen reader switches to its
 * interactive mode (NVDA's focus mode) when a grid cell gets the focus, but not for a checkbox, button or link,
 * so the next arrow key read the text letter by letter instead of moving (user's NVDA test). Clarity does the
 * same with its select-all header (Space on the cell). Hence:
 * - Clarity's arrow keys focus a cell's first control: the focus goes back to the cell. So does a control that
 *   gets the focus from the keyboard some other way.
 * - In a cell with one control: Enter or Space flips a checkbox or the pin, and the focus stays; Enter follows a
 *   link or opens the Actions menu, and when the menu gives the focus back, it goes on to the cell.
 * - On a sortable header, Enter sorts, and the focus stays on the header: inside it, on the sort button, NVDA's
 *   arrow keys read the title letter by letter (user's test). F2 goes in, to the filter and the resize handle.
 * - Enter (several controls) or F2 (any) goes into a cell, to its first control; then the arrow keys and Tab
 *   move between them (Tab past either end leaves the grid, so nothing traps), Escape or F2 comes out.
 * - The cell focused last is the grid's Tab stop, however it got the focus (Clarity only follows its arrows
 *   and the mouse).
 * - Shift+Space selects the row, from any of its cells.
 */
export function followGridPattern(host: HTMLElement): () => void {
  const cellOf = (element: EventTarget | null): HTMLElement | null => {
    const cell = element instanceof Element ? element.closest<HTMLElement>(CELLS) : null;
    return cell && host.contains(cell) ? cell : null;
  };
  /** Controls that take the arrow keys themselves: their arrows aren't for moving between controls. */
  const usesArrows = (control: HTMLElement) =>
    control.matches('.datagrid-column-handle, select, textarea, input:not([type="checkbox"], [type="radio"])');
  const byPointer = () => host.classList.contains('dg-pointer-focus');
  /** The cell the keyboard went into (Enter, F2): its controls may hold the focus. */
  let inside: HTMLElement | null = null;

  const onFocusIn = (event: FocusEvent): void => {
    const cell = cellOf(event.target);
    if (!cell) return;
    makeTabStop(host, cell);
    if (event.target === cell) {
      if (inside !== cell) inside = null;
    } else if (cell !== inside && !byPointer()) {
      // Without scrolling: Clarity focused the control in place (in virtual mode with preventScroll, while its
      // scroller brings the row in). Scrolling again could swap the row out, and the focus fell out of the
      // grid (user's report, arrowing down: "the count stopped at TE-1041").
      cell.focus({ preventScroll: true });
    }
  };

  /** Keys meaning "next control" / "previous control" inside a cell; arrows only for controls that don't use them. */
  const stepOf = (event: KeyboardEvent, control: HTMLElement): 1 | -1 | 0 => {
    if (event.key === 'Tab') return event.shiftKey ? -1 : 1;
    if (usesArrows(control)) return 0;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') return 1;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') return -1;
    return 0;
  };

  const goInto = (cell: HTMLElement, control: HTMLElement): void => {
    inside = cell;
    control.focus();
  };

  /** On a cell: Enter, Space or F2 (see followGridPattern). Returns whether it handled the key. */
  const onCell = (event: KeyboardEvent, cell: HTMLElement, controls: HTMLElement[]): boolean => {
    if (event.target !== cell || !controls.length || event.shiftKey) return false;
    const [only] = controls;
    const sort = cell.querySelector<HTMLElement>('button.datagrid-column-title');
    if (event.key === 'Enter' && sort) {
      sort.click();
    } else if (event.key === 'F2' || (event.key === 'Enter' && controls.length > 1)) {
      goInto(cell, only);
    } else if (controls.length === 1 && isToggle(only) && (event.key === 'Enter' || event.key === ' ')) {
      only.click();
    } else if (controls.length === 1 && event.key === 'Enter') {
      // Focused for what it opens (the Actions menu takes the focus, and gives it back to it on close), then
      // no longer "inside": coming back, the focus goes on to the cell (user's NVDA test: it stayed on the
      // button, where NVDA's arrow keys read text).
      goInto(cell, only);
      only.click();
      inside = null;
    } else {
      return false;
    }
    return true;
  };

  /**
   * On a control of the cell the keyboard went into: Escape or F2 back to the cell; with several controls, arrows
   * and Tab to the next or previous one. Arrows stop at the ends; Tab goes on, out of the grid (not handled).
   * Returns whether it handled the key.
   */
  const moveInCell = (event: KeyboardEvent, cell: HTMLElement, controls: HTMLElement[]): boolean => {
    const control = event.target as HTMLElement;
    const index = controls.indexOf(control);
    if (index < 0) return false;
    // Enter on a resize handle too: done resizing. On a slider NVDA keeps the first Escape for itself (to leave
    // its focus mode), so Escape took two presses there (user's test); Enter and F2 reach the page at once.
    const done = event.key === 'Enter' && control.matches('.datagrid-column-handle');
    if (event.key === 'Escape' || event.key === 'F2' || done) {
      cell.focus();
      return true;
    }
    const step = controls.length > 1 ? stepOf(event, control) : 0;
    if (step === 0) return false;
    const next = controls[index + step];
    next?.focus();
    return !!next || event.key !== 'Tab';
  };

  /** Shift+Space in a row's cell: selects the row (its checkbox, or radio). Returns whether it handled it. */
  const selectRow = (event: KeyboardEvent, cell: HTMLElement): boolean => {
    if (event.key !== ' ' || !event.shiftKey || cell.getAttribute('role') !== 'gridcell') return false;
    const select = cell.closest('[role="row"]')?.querySelector<HTMLInputElement>('.datagrid-select input');
    if (!select || select === event.target || select.disabled) return false;
    select.click();
    return true;
  };

  /**
   * Shift+Tab from a control in the cell that is the grid's Tab stop: the browser's previous stop is that cell.
   * It stops being tabbable for this one move, so the focus leaves the grid; it is the Tab stop again right after.
   */
  const leaveBackwards = (event: KeyboardEvent, cell: HTMLElement): void => {
    if (event.key !== 'Tab' || !event.shiftKey || event.target === cell || cell.tabIndex !== 0) return;
    cell.tabIndex = -1;
    setTimeout(() => {
      if (cell.isConnected && !host.querySelector(`:is(${CELLS})[tabindex="0"]`)) cell.tabIndex = 0;
    });
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const cell = cellOf(event.target);
    if (!cell) return;
    const controls = controlsIn(cell);
    if (onCell(event, cell, controls) || moveInCell(event, cell, controls) || selectRow(event, cell)) {
      event.preventDefault();
      event.stopPropagation();
    } else {
      leaveBackwards(event, cell);
    }
  };

  /** After Clarity's arrows, which focus a cell's first control: the focus goes to the cell. */
  const afterNavigation = (event: KeyboardEvent): void => {
    const focused = host.ownerDocument.activeElement;
    const cell = cellOf(focused);
    if (cell && focused !== cell && !cell.contains(event.target as Node)) cell.focus({ preventScroll: true });
  };

  host.addEventListener('focusin', onFocusIn);
  host.addEventListener('keydown', onKeyDown, true);
  host.addEventListener('keydown', afterNavigation);
  return () => {
    host.removeEventListener('focusin', onFocusIn);
    host.removeEventListener('keydown', onKeyDown, true);
    host.removeEventListener('keydown', afterNavigation);
  };
}

/**
 * Row states for screen readers (WAI-ARIA grid pattern): `aria-selected` on every row of a grid with selection
 * (Clarity sets none), and with pages, where the page holds only some rows, `aria-rowcount` on the grid (all the
 * rows the filters let through, plus the header row) and each row's `aria-rowindex` in that whole list. Virtual
 * mode: Clarity sets those two itself (`paged` null). Writes only what changed.
 */
export function describeRows(host: HTMLElement, rows: { selectable: boolean; paged: { first: number; total: number } | null }): void {
  const set = (element: Element | null | undefined, name: string, value: string | null) => {
    if (!element || element.getAttribute(name) === value) return;
    if (value === null) element.removeAttribute(name);
    else element.setAttribute(name, value);
  };
  const { paged } = rows;
  if (paged) {
    set(host.querySelector('[role="grid"]'), 'aria-rowcount', String(paged.total + 1));
    set(host.querySelector('.datagrid-header [role="row"]'), 'aria-rowindex', '1');
  }
  host.querySelectorAll('clr-dg-row').forEach((row, index) => {
    const ariaRow = row.querySelector(':scope > [role="row"]');
    set(ariaRow, 'aria-selected', rows.selectable ? String(row.classList.contains('datagrid-selected')) : null);
    if (paged) set(ariaRow, 'aria-rowindex', String(paged.first + index + 1));
  });
}

/**
 * Keeps a column resize a plain drag. Clarity's resize handle is a CDK drag inside appfx's draggable header, so
 * the CDK puts it in appfx's header drop list too (appfx's drop handling counts on that, so it stays). Dragged,
 * it then also sorted the list, shifting the other headers, and scrolled the grid sideways near its edges, the
 * header being resized sliding out of sight (user's report). While a handle is pressed, the list neither sorts
 * nor scrolls: the list hands both settings to the drag when it starts, and they're back for the next drag.
 */
export function keepHeadersStillWhileResizing(host: HTMLElement, registry: DragDropRegistry): () => void {
  const doc = host.ownerDocument;
  const onPointerDown = (event: PointerEvent): void => {
    const handle = event.target instanceof Element ? event.target.closest('.datagrid-column-handle') : null;
    const list = handle ? registry.getDragDirectiveForNode(handle)?.dropContainer : null;
    if (!list) return;
    const { sortingDisabled, autoScrollDisabled } = list;
    list.sortingDisabled = true;
    list.autoScrollDisabled = true;
    const restore = (): void => {
      list.sortingDisabled = sortingDisabled;
      list.autoScrollDisabled = autoScrollDisabled;
      doc.removeEventListener('pointerup', restore, true);
      doc.removeEventListener('pointercancel', restore, true);
    };
    doc.addEventListener('pointerup', restore, true);
    doc.addEventListener('pointercancel', restore, true);
  };
  host.addEventListener('pointerdown', onPointerDown, true);
  return () => host.removeEventListener('pointerdown', onPointerDown, true);
}

/**
 * Columns back to measured widths. Clarity remembers a dragged width in the header and keeps forcing it, so
 * the header views have to be re-created: appfx's `rebuildColumnViews` does that (re-creates column and cell
 * views, binds sort/filter/width back from the definitions, re-measures). It's private in its typings, so it's
 * called guarded, falling back to the public `resize()` (re-measures, but keeps dragged widths).
 *
 * The new header of a column sorted ascending asks Clarity to sort by it, and Clarity reads "ascending, by the
 * column already sorted by" as a toggle: Discard, or clearing a header filter, turned the sort around. So
 * Clarity first forgets its sort (quietly: an event would take it off the definitions too).
 */
export function remeasureColumns<T>(grid: DatagridComponent<T> | undefined, visible: ColumnDefinition<T>[]): void {
  const appfx = grid as unknown as
    | {
        rebuildColumnViews?: (visible: ColumnDefinition<T>[]) => void;
        resize(): void;
        clrDatagrid?: { items?: { _sort?: { _comparator?: unknown } } };
      }
    | undefined;
  if (!appfx) return;
  if (typeof appfx.rebuildColumnViews === 'function') {
    const sort = appfx.clrDatagrid?.items?._sort;
    if (sort) sort._comparator = null;
    appfx.rebuildColumnViews(visible);
  } else {
    appfx.resize();
  }
}

/**
 * The toolbar's layout, for as long as the returned function isn't called:
 * 1. With a search and filters, two lines (`dg-toolbar-stacked`): search with Refresh and the cog on top, the
 *    filters and their total below. A search alone stays on one line.
 * 2. The filter row scrolls sideways if it doesn't fit: the edges with more to see fade (`dg-more-start/end`).
 * Follows scrolling, size changes, and filters added or removed later.
 */
export function maintainToolbarLayout(toolbar: HTMLElement, search: HTMLElement, row: HTMLElement): () => void {
  const update = () => {
    toolbar.classList.toggle('dg-toolbar-stacked', search.childElementCount > 0 && !!row.querySelector('.dg-toolbar-content'));
    const max = row.scrollWidth - row.clientWidth;
    row.classList.toggle('dg-more-start', row.scrollLeft > 1);
    row.classList.toggle('dg-more-end', row.scrollLeft < max - 1);
  };
  // From observers, update on the next frame: update changes the layout, which inside a ResizeObserver
  // callback makes the browser report a "ResizeObserver loop" error. Several changes in a frame make one update.
  let frame = 0;
  const soon = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      update();
    });
  };
  const resizes = new ResizeObserver(soon);
  const observeAll = () => {
    resizes.disconnect();
    const actions = toolbar.querySelector<HTMLElement>('.dg-toolbar-actions');
    for (const el of [toolbar, search, row, actions, ...Array.from(row.children), ...Array.from(search.children)]) {
      if (el) resizes.observe(el);
    }
  };
  // Filters can come and go (an @if in the app's template): observe the new ones too.
  const children = new MutationObserver(() => {
    observeAll();
    soon();
  });
  children.observe(row, { childList: true });
  children.observe(search, { childList: true });
  row.addEventListener('scroll', update, { passive: true });
  observeAll();
  return () => {
    cancelAnimationFrame(frame);
    row.removeEventListener('scroll', update);
    children.disconnect();
    resizes.disconnect();
  };
}

/** The theme's cell font size in px (`--dg-base-font-size`, which the slider doesn't change), measured in the grid. */
export function measureBaseFontSize(host: HTMLElement): number {
  const probe = document.createElement('span');
  probe.style.fontSize = 'var(--dg-base-font-size)';
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  host.appendChild(probe);
  const size = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  return Number.isFinite(size) && size > 0 ? Math.round(size) : 13;
}
