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
    tagActionsHeader(headers, facts.hasActionsColumn());
    tagPinHeader(headers, facts.hasPinColumn());
    alignCells(host, headers);
    labelAllRowsOption(host, facts.allRowsLabel());
    fitVirtualRows(facts.virtualGrid(), host);
    fitScrollbarSpacer(host);
    fitPinColumn(host, facts.hasPinColumn());
    tabbableSelection(host);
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

/**
 * Headers with a short label get the full label as their tooltip and as the title's accessible name. Header
 * cells are reused as columns move, so match them by their label text, and clear what no longer applies.
 */
function showFullLabels(headers: HTMLElement[], labels: Map<string, string>): void {
  for (const cell of headers) {
    const title = cell.querySelector<HTMLElement>('.datagrid-column-title');
    if (!title) continue;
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

/**
 * Clarity takes its selection checkboxes and radios out of the Tab order (`tabindex="-1"`, for its arrow-key
 * navigation), but the buttons and links in the cells stay in it: Tab went pin, link, Actions… and never
 * reached a checkbox (user's report). Put back, Tab goes along each row: checkbox, pin, links, Actions. The
 * attribute is static in Clarity's template, so it stays once changed; reused rows keep it.
 */
function tabbableSelection(host: HTMLElement): void {
  for (const input of host.querySelectorAll<HTMLInputElement>('.datagrid-select input[tabindex="-1"]')) {
    input.tabIndex = 0;
  }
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
 */
export function remeasureColumns<T>(grid: DatagridComponent<T> | undefined, visible: ColumnDefinition<T>[]): void {
  const appfx = grid as unknown as
    | { rebuildColumnViews?: (visible: ColumnDefinition<T>[]) => void; resize(): void }
    | undefined;
  if (!appfx) return;
  if (typeof appfx.rebuildColumnViews === 'function') appfx.rebuildColumnViews(visible);
  else appfx.resize();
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
