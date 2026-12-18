import { followGridPattern, GridPattern } from './grid-keyboard';

/*
 * The keyboard rules on a small hand-written grid with Clarity's roles and classes. What needs the real grid
 * (Clarity's own arrow keys) is in data-grid-ui.spec.ts; real Tab order, focus rings and scrolling, in the
 * browser tests.
 */
describe('followGridPattern', () => {
  let host: HTMLElement;
  let pattern: GridPattern;

  const row = (n: number) => `
    <div role="row" id="row${n}">
      <div role="gridcell" id="select${n}" class="datagrid-select" tabindex="-1"><input type="checkbox" id="box${n}"></div>
      <div role="gridcell" id="name${n}" tabindex="-1">Task ${n}</div>
      <div role="gridcell" id="people${n}" tabindex="-1"><a href="#a" id="ana${n}">Ana</a> <a href="#b" id="ben${n}">Ben</a></div>
      <div role="gridcell" id="actions${n}" tabindex="-1"><button id="menu${n}">Actions</button></div>
    </div>`;

  beforeEach(() => {
    host = document.createElement('div');
    host.innerHTML = `
      <button id="toolbar">Refresh</button>
      <div class="datagrid" role="grid">
        <div role="row">
          <div role="columnheader" id="hidden" class="datagrid-hidden-column" tabindex="-1"></div>
          <div role="columnheader" id="title" tabindex="0">
            <button class="datagrid-column-title" id="sort">Title</button>
            <button id="filter">Filter</button>
            <button class="datagrid-column-handle" id="handle">Resize</button>
          </div>
        </div>
        ${row(1)}${row(2)}
      </div>`;
    document.body.appendChild(host);
    pattern = followGridPattern(host);
  });

  afterEach(() => {
    pattern.undo();
    host.remove();
  });

  const at = (id: string) => host.querySelector<HTMLElement>(`#${id}`)!;
  const box = (n: number) => at(`box${n}`) as HTMLInputElement;
  const focused = () => document.activeElement?.id;
  /** Everything in the grid the Tab key could stop at. */
  const stops = () =>
    Array.from(host.querySelectorAll<HTMLElement>('[role="grid"], [role="grid"] *'))
      .filter(element => element.tabIndex >= 0)
      .map(element => element.id);
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    document.activeElement!.dispatchEvent(event);
    return event;
  };
  const pointerDown = (id: string) => at(id).dispatchEvent(new Event('pointerdown', { bubbles: true }));
  const clicksOn = (id: string) => {
    const clicked = vi.fn();
    at(id).addEventListener('click', clicked);
    return clicked;
  };

  describe('one Tab stop', () => {
    it('takes every control in a cell out of the Tab order, also in rows added later', () => {
      expect(stops()).toEqual(['title']);
      expect(at('toolbar').tabIndex).toBe(0);
      // Clarity leaves ←/→ to an element with this class.
      expect(at('handle').classList).toContain('drag-handle');
      at('row2').insertAdjacentHTML('afterend', row(3));
      pattern.keepOneTabStop();
      expect(stops()).toEqual(['title']);
    });

    it('follows the focus, and a stop Clarity put elsewhere', () => {
      at('name1').focus();
      expect(stops()).toEqual(['name1']);
      // Clarity's resetKeyGrid.
      at('name1').tabIndex = -1;
      at('select1').tabIndex = 0;
      pattern.keepOneTabStop();
      expect(stops()).toEqual(['select1']);
    });

    it('goes to the first shown header when the row that held it is gone', () => {
      at('name2').focus();
      at('row2').remove();
      expect(stops()).toEqual([]);
      pattern.keepOneTabStop();
      expect(stops()).toEqual(['title']);
    });

    it('is off for one Shift+Tab from inside a cell, so the focus can leave the grid', async () => {
      at('people1').focus();
      press('F2');
      expect(press('Tab', { shiftKey: true }).defaultPrevented).toBe(false);
      expect(stops()).toEqual([]);
      await new Promise(resolve => setTimeout(resolve));
      expect(stops()).toEqual(['people1']);
    });
  });

  describe('the focus', () => {
    it('goes from a control to its cell when a key put it there, without scrolling', () => {
      const focus = vi.spyOn(at('people1'), 'focus');
      at('ana1').focus();
      expect(focused()).toBe('people1');
      expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    });

    it('stays on a control that was clicked, until the next key', () => {
      pointerDown('ana1');
      expect(host.classList).toContain('dg-pointer-focus');
      at('ana1').focus();
      expect(focused()).toBe('ana1');
      press('Shift');
      expect(host.classList).not.toContain('dg-pointer-focus');
      at('menu1').focus();
      expect(focused()).toBe('actions1');
    });
  });

  describe('keys on a cell', () => {
    it('flip its only checkbox with Space or Enter; the focus stays on the cell', () => {
      at('select1').focus();
      expect(press(' ').defaultPrevented).toBe(true);
      expect(box(1).checked).toBe(true);
      press('Enter');
      expect(box(1).checked).toBe(false);
      expect(focused()).toBe('select1');
    });

    it('press its only button with Enter; when the menu gives the focus back, it goes to the cell', () => {
      const clicked = clicksOn('menu1');
      at('actions1').focus();
      press('Enter');
      expect(clicked).toHaveBeenCalledOnce();
      at('toolbar').focus();
      at('menu1').focus();
      expect(focused()).toBe('actions1');
    });

    it('sort with Enter on a header; the focus stays on the header', () => {
      const sorted = clicksOn('sort');
      at('title').focus();
      press('Enter');
      expect(sorted).toHaveBeenCalledOnce();
      expect(focused()).toBe('title');
    });

    it('select the row with Shift+Space, from any of its cells', () => {
      at('name2').focus();
      press(' ', { shiftKey: true });
      expect([box(1).checked, box(2).checked]).toEqual([false, true]);
    });
  });

  describe('inside a cell', () => {
    it('Enter goes in, the arrows and Tab move along and stop or leave at the end, Escape comes out', () => {
      at('people1').focus();
      press('Enter');
      expect(focused()).toBe('ana1');
      press('ArrowRight');
      expect(focused()).toBe('ben1');
      press('ArrowRight');
      expect(focused()).toBe('ben1');
      press('Tab', { shiftKey: true });
      expect(focused()).toBe('ana1');
      press('Tab');
      expect(focused()).toBe('ben1');
      // Past the end: the browser's own Tab, out of the grid.
      expect(press('Tab').defaultPrevented).toBe(false);
      press('Escape');
      expect(focused()).toBe('people1');
    });

    it('F2 goes into a cell with one control too, and out again', () => {
      at('actions1').focus();
      press('F2');
      expect(focused()).toBe('menu1');
      press('F2');
      expect(focused()).toBe('actions1');
    });

    it('leaves ←/→ to the resize handle, and Enter on it comes out', () => {
      at('title').focus();
      press('F2');
      press('Tab');
      press('Tab');
      expect(focused()).toBe('handle');
      expect(press('ArrowLeft').defaultPrevented).toBe(false);
      expect(focused()).toBe('handle');
      press('Enter');
      expect(focused()).toBe('title');
    });

    describe('once out again', () => {
      // Clarity at the grid's edge: an arrow that can't move focuses the cell's first control.
      const clarityAtTheEdge = () => at('ana1').focus();
      beforeEach(() => host.querySelector('[role="grid"]')!.addEventListener('keydown', clarityAtTheEdge));

      it('an arrow that cannot move leaves the focus on the cell, after Escape', () => {
        at('people1').focus();
        press('F2');
        press('Escape');
        press('ArrowUp');
        expect(focused()).toBe('people1');
      });

      it('an arrow that cannot move leaves the focus on the cell, after Tab out of the grid and back', () => {
        at('people1').focus();
        press('F2');
        press('Tab');
        press('Tab');
        at('toolbar').focus();
        at('people1').focus();
        press('ArrowUp');
        expect(focused()).toBe('people1');
      });
    });
  });

  it('does nothing any more after undo', () => {
    pattern.undo();
    pointerDown('name1');
    expect(host.classList).not.toContain('dg-pointer-focus');
    at('box1').focus();
    expect(focused()).toBe('box1');
    at('select1').focus();
    expect(press(' ').defaultPrevented).toBe(false);
    expect(box(1).checked).toBe(false);
    expect(stops()).toEqual(['title']);
  });
});
