/*
 * The grid's keyboard: everything the WAI-ARIA grid pattern needs that Clarity leaves out. It depends on
 * Clarity's DOM and on what its key navigation does (KeyNavigationGridController in @clr/angular), so check this
 * file too on an appfx or Clarity upgrade, with clarity-dom.ts.
 */

/** The grid's cells, header cells included (Clarity's roles). */
const CELLS = '[role="gridcell"], [role="columnheader"]';
/** Clarity's scroll boxes: the rows (paged), the rows and the header (virtual). */
const SCROLL_BOXES = '.datagrid, .datagrid-content-virtual, .datagrid-header';
/** What a keyboard user operates inside a cell. */
const CONTROLS = 'a[href], button, input, select, textarea, [contenteditable="true"]';
/** The controls the keyboard can reach from a cell: disabled ones left out. */
const ENABLED_CONTROLS = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
].join(', ');
const RESIZE_HANDLE = '.datagrid-column-handle';

/** The grid pattern at work on one grid (see followGridPattern). */
export interface GridPattern {
  /** Call after every change in the grid's DOM: Clarity re-creates cells, and their controls are Tab stops again. */
  keepOneTabStop: () => void;
  /** Stops following: removes the listeners. */
  undo: () => void;
}

/** The controls a keyboard user can operate in a cell, in order (disabled and hidden ones left out). */
function controlsIn(cell: HTMLElement): HTMLElement[] {
  return Array.from(cell.querySelectorAll<HTMLElement>(ENABLED_CONTROLS)).filter(
    control => control.checkVisibility?.() ?? true,
  );
}

/** A control that switches something on or off where it is: a checkbox, a radio, a toggle button (the pin). */
const isToggle = (control: HTMLElement): boolean =>
  control.matches('input[type="checkbox"], input[type="radio"], [aria-pressed]');

/** Controls that take the arrow keys themselves: their arrows aren't for moving between controls. */
const usesArrows = (control: HTMLElement): boolean =>
  control.matches(`${RESIZE_HANDLE}, select, textarea, input:not([type="checkbox"], [type="radio"])`);

/** Keys meaning "next control" / "previous control" inside a cell; arrows only for controls that don't use them. */
function stepOf(event: KeyboardEvent, control: HTMLElement): 1 | -1 | 0 {
  if (event.key === 'Tab') return event.shiftKey ? -1 : 1;
  if (usesArrows(control)) return 0;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') return 1;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') return -1;
  return 0;
}

/** Shift+Space in a row's cell: selects the row (its checkbox, or radio). Returns whether it handled it. */
function selectRow(event: KeyboardEvent, cell: HTMLElement): boolean {
  if (event.key !== ' ' || !event.shiftKey || cell.getAttribute('role') !== 'gridcell') return false;
  const select = cell.closest('[role="row"]')?.querySelector<HTMLInputElement>('.datagrid-select input');
  if (!select || select === event.target || select.disabled) return false;
  select.click();
  return true;
}

/**
 * The WAI-ARIA grid pattern (https://www.w3.org/WAI/ARIA/apg/patterns/grid/): the grid is one Tab stop, and the
 * arrow keys move between cells (Clarity's roving tabindex). This adds what Clarity leaves out, until `undo()`.
 * Call after the grid's first render, and `keepOneTabStop()` after every change in its DOM.
 *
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
 *
 * The mouse is left alone: a control clicked keeps the focus. The host has the class `dg-pointer-focus` from a
 * press of the mouse (or a touch) until the next key. Clarity focuses a cell on every mousedown in it, from
 * script, and Chromium counts that focus as `:focus-visible`, so the pseudo-class can't tell a click from the
 * arrow keys: data-grid.scss hides the cell outline by this class.
 */
export function followGridPattern(host: HTMLElement): GridPattern {
  /** Whether the last thing used was the mouse or a touch, not a key. */
  let byPointer = false;
  /** The cell the keyboard went into (Enter, F2): its controls may hold the focus. */
  let inside: HTMLElement | null = null;

  const cellOf = (element: EventTarget | null): HTMLElement | null => {
    const cell = element instanceof Element ? element.closest<HTMLElement>(CELLS) : null;
    return cell && host.contains(cell) ? cell : null;
  };

  const tabStops = () => Array.from(host.querySelectorAll<HTMLElement>(`:is(${CELLS})[tabindex="0"]`));

  /** Makes a cell the grid's one Tab stop (roving tabindex), and no other cell. */
  const makeTabStop = (cell: HTMLElement): void => {
    if (cell.tabIndex === 0) return;
    for (const other of tabStops()) other.tabIndex = -1;
    cell.tabIndex = 0;
  };

  /**
   * Clarity takes its own row checkboxes out of the Tab order, but not the controls in its headers (sort, filter,
   * resize handle) nor ours in the cells (pin, links, Actions): each was a Tab stop. All of them are
   * `tabindex="-1"` here, and reached from their cell. The resize handles also get Clarity's `drag-handle`
   * class: with it, Clarity's grid navigation leaves ←/→ to the handle, which resizes its column with them.
   * Clarity's scroll boxes (the rows', and in virtual mode the header's) get `tabindex="-1"` too: Chrome makes a
   * scroll box with nothing tabbable inside a Tab stop of its own, so once the controls were out, Tab after the
   * grid's stop landed on the rows' box, with no focus ring (user's report). The arrow keys scroll it, through the
   * cells.
   */
  const keepOneTabStop = (): void => {
    for (const control of host.querySelectorAll<HTMLElement>(`:is(${CELLS}) :is(${CONTROLS}):not([tabindex="-1"])`)) {
      control.tabIndex = -1;
    }
    for (const handle of host.querySelectorAll(`${RESIZE_HANDLE}:not(.drag-handle)`)) {
      handle.classList.add('drag-handle');
    }
    for (const box of host.querySelectorAll<HTMLElement>(`:is(${SCROLL_BOXES}):not([tabindex])`)) {
      box.tabIndex = -1;
    }
    // Clarity puts its Tab stop back on the first cell when the page or the columns change (resetKeyGrid: left
    // as it is), but not when a filter takes out the row that held it: with no stop left, Tab skipped the grid
    // (user's report).
    if (tabStops().length) return;
    const first = host.querySelector<HTMLElement>('[role="columnheader"]:not(.datagrid-hidden-column)');
    if (first) makeTabStop(first);
  };

  const setByPointer = (pointer: boolean): void => {
    if (byPointer === pointer) return;
    byPointer = pointer;
    host.classList.toggle('dg-pointer-focus', pointer);
  };

  /**
   * From a control back to its cell. Without scrolling: Clarity focused the control in place (in virtual mode with
   * preventScroll, while its scroller brings the row in). Scrolling again could swap the row out, and the focus
   * fell out of the grid (user's report, arrowing down: "the count stopped at TE-1041").
   */
  const backToCell = (cell: HTMLElement): void => cell.focus({ preventScroll: true });

  const goInto = (cell: HTMLElement, control: HTMLElement): void => {
    inside = cell;
    control.focus();
  };

  /** On a cell: Enter, Space or F2 (see above). Returns whether it handled the key. */
  const onCell = (event: KeyboardEvent, cell: HTMLElement, controls: HTMLElement[]): boolean => {
    if (event.target !== cell || !controls.length || event.shiftKey) return false;
    const [first] = controls;
    const onlyOne = controls.length === 1;
    const enter = event.key === 'Enter';
    const sortButton = cell.querySelector<HTMLElement>('button.datagrid-column-title');

    if (enter && sortButton) {
      sortButton.click();
    } else if (event.key === 'F2' || (enter && !onlyOne)) {
      goInto(cell, first);
    } else if (onlyOne && isToggle(first) && (enter || event.key === ' ')) {
      first.click();
    } else if (onlyOne && enter) {
      // Focused for what it opens (the Actions menu takes the focus, and gives it back to it on close), then
      // no longer "inside": coming back, the focus goes on to the cell (user's NVDA test: it stayed on the
      // button, where NVDA's arrow keys read text).
      goInto(cell, first);
      first.click();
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
    const done = event.key === 'Enter' && control.matches(RESIZE_HANDLE);
    if (event.key === 'Escape' || event.key === 'F2' || done) {
      cell.focus();
      return true;
    }
    const step = controls.length > 1 ? stepOf(event, control) : 0;
    if (step === 0) return false;
    const next = controls[index + step];
    if (next) {
      next.focus();
      return true;
    }
    // Past the last (or first) control: an arrow stays put, Tab is left to the browser and leaves the grid.
    return event.key !== 'Tab';
  };

  /**
   * Shift+Tab from a control in the cell that is the grid's Tab stop: the browser's previous stop is that cell.
   * It stops being tabbable for this one move, so the focus leaves the grid; it is the Tab stop again right after.
   */
  const leaveBackwards = (event: KeyboardEvent, cell: HTMLElement): void => {
    if (event.key !== 'Tab' || !event.shiftKey || event.target === cell || cell.tabIndex !== 0) return;
    cell.tabIndex = -1;
    setTimeout(() => {
      if (cell.isConnected && !tabStops().length) cell.tabIndex = 0;
    });
  };

  const onPointerDown = (): void => setByPointer(true);

  const onFocusIn = (event: FocusEvent): void => {
    const cell = cellOf(event.target);
    if (!cell) return;
    makeTabStop(cell);
    if (event.target === cell) {
      // On the cell itself, the keyboard is out of it, whichever way: Escape, F2, Enter on a resize handle, Tab
      // back into the grid. Still "inside", Clarity's arrow at the grid's edge (it focuses the cell's first
      // control) kept the focus on that control.
      inside = null;
    } else if (cell !== inside && !byPointer) {
      backToCell(cell);
    }
  };

  /** On the way down, before Clarity's own keys. */
  const onKeyDown = (event: KeyboardEvent): void => {
    // First: whatever this key focuses, it's focused from the keyboard.
    setByPointer(false);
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

  /** On the way up, after Clarity's arrows, which focus a cell's first control: the focus goes to the cell. */
  const afterClarityKeys = (event: KeyboardEvent): void => {
    const focused = host.ownerDocument.activeElement;
    const cell = cellOf(focused);
    if (cell && focused !== cell && !cell.contains(event.target as Node)) backToCell(cell);
  };

  host.addEventListener('pointerdown', onPointerDown, true);
  host.addEventListener('focusin', onFocusIn);
  host.addEventListener('keydown', onKeyDown, true);
  host.addEventListener('keydown', afterClarityKeys);
  keepOneTabStop();
  return {
    keepOneTabStop,
    undo: () => {
      host.removeEventListener('pointerdown', onPointerDown, true);
      host.removeEventListener('focusin', onFocusIn);
      host.removeEventListener('keydown', onKeyDown, true);
      host.removeEventListener('keydown', afterClarityKeys);
    },
  };
}
