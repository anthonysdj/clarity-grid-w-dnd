import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DataGrid } from '../grid/data-grid';
import { GridColumn } from '../grid/data-grid.types';
import { RowTextCache } from '../shared/row-text';
import { GridSearch } from './grid-search';
import { ToolbarFilters } from './toolbar-filters';

interface Row {
  id: number;
  title: string;
  owner: { name: string };
  due: string;
}

const rows: Row[] = [
  { id: 1, title: 'Reading test', owner: { name: 'Ana Santos' }, due: '2026-06-03' },
  { id: 2, title: 'Writing test', owner: { name: 'Ana Cruz' }, due: '2026-06-13' },
  { id: 3, title: 'Listening', owner: { name: 'Ben Reyes' }, due: '2026-07-01' },
];

@Component({
  imports: [GridSearch],
  template: `<dg-search [fields]="fields()" [datePicker]="datePicker()" [debounce]="20" [(keywords)]="keywords" />`,
})
class Host {
  readonly fields = signal<string[] | undefined>(undefined);
  readonly datePicker = signal(true);
  readonly keywords = signal<string[]>([]);
}

describe('GridSearch', () => {
  let toolbarFilters: ToolbarFilters<Row>;
  let fixture: ComponentFixture<Host>;
  let element: HTMLElement;
  let input: HTMLInputElement;

  async function setUp(saved: Record<string, unknown> = {}, set: (host: Host) => void = () => {}) {
    toolbarFilters = new ToolbarFilters<Row>(() => rows);
    toolbarFilters.restore(saved);
    const columns: GridColumn<Row>[] = [{ field: 'title' }, { field: 'owner' }, { field: 'due' }];
    const grid = {
      items: signal(rows),
      columns: signal(columns),
      toolbarFilters,
      rowText: signal(new RowTextCache<Row>()),
    };
    TestBed.overrideComponent(Host, { set: { providers: [{ provide: DataGrid, useValue: grid }] } });
    fixture = TestBed.createComponent(Host);
    element = fixture.nativeElement as HTMLElement;
    document.body.appendChild(element);
    set(fixture.componentInstance);
    await update();
    input = element.querySelector('input')!;
  }

  async function update() {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function type(text: string) {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await update();
  }

  async function press(key: string, options: KeyboardEventInit = {}, target: Element = input) {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));
    await update();
  }

  async function click(target: Element | null, options: MouseEventInit = {}) {
    target!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...options }));
    await update();
  }

  const shownIds = () => toolbarFilters.shown().map(r => r.id);
  const chips = () => Array.from(element.querySelectorAll('.dg-search-keyword')).map(c => c.textContent.trim());
  const labelled = (label: string) => document.querySelector(`button[aria-label="${label}"]`);
  const calendarButton = () => document.querySelector('.dg-date-fab');
  const calendar = () => document.querySelector('.dg-date-menu');

  it('shows its hint as the tooltip, mentioning Alt+Down only with the date picker', async () => {
    await setUp();
    const tooltip = () => element.querySelector('label.dg-search')!.getAttribute('title');
    expect(tooltip()).toMatch(/^Type to search\..*Alt\+Down/);
    fixture.componentInstance.datePicker.set(false);
    await update();
    expect(tooltip()).toMatch(/^Type to search\./);
    expect(tooltip()).not.toContain('Alt+Down');
  });

  it('filters once typing pauses, not on every key', async () => {
    await setUp();
    await type('rea');
    await type('reading');
    expect(shownIds()).toEqual([1, 2, 3]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(shownIds()).toEqual([1]);
    });
  });

  it('keeps what was typed as a keyword on Enter, and needs every keyword to match', async () => {
    await setUp();
    await type('ana');
    await press('Enter');
    expect(input.value).toBe('');
    expect(shownIds()).toEqual([1, 2]);
    // Keywords may match in different columns.
    await type('writing');
    await press('Enter');
    expect(chips()).toEqual(['ana', 'writing']);
    expect(shownIds()).toEqual([2]);
    expect(toolbarFilters.picks()).toEqual({ search: { keywords: ['ana', 'writing'], text: '' } });
  });

  it("doesn't keep the same keyword twice, or an empty one", async () => {
    await setUp();
    for (const text of ['ana', ' ANA ', '  ']) {
      await type(text);
      await press('Enter');
    }
    expect(fixture.componentInstance.keywords()).toEqual(['ana']);
  });

  it('takes the last keyword back for editing on Backspace in an empty box', async () => {
    await setUp({ search: { keywords: ['ana', 'writing'], text: '' } });
    await press('Backspace');
    expect(input.value).toBe('writing');
    expect(chips()).toEqual(['ana']);
    // With text in the box, Backspace only edits the text.
    await press('Backspace');
    expect(chips()).toEqual(['ana']);
  });

  it('removes one keyword with its ×, and everything with Clear search', async () => {
    await setUp({ search: { keywords: ['ana', 'writing'], text: 'x' } });
    expect(shownIds()).toEqual([]);
    await click(labelled('Remove keyword writing'));
    expect(chips()).toEqual(['ana']);
    expect(document.activeElement).toBe(input);
    await click(labelled('Clear search'));
    expect(input.value).toBe('');
    expect(shownIds()).toEqual([1, 2, 3]);
    expect(labelled('Clear search')).toBeNull();
  });

  it('empties the typed text on Escape, and keeps the keywords', async () => {
    await setUp({ search: { keywords: ['ana'], text: 'zzz' } });
    expect(shownIds()).toEqual([]);
    await press('Escape');
    expect(input.value).toBe('');
    expect(shownIds()).toEqual([1, 2]);
  });

  it('searches only the given fields', async () => {
    await setUp({ search: { keywords: ['ana'] } }, host => host.fields.set(['title']));
    expect(shownIds()).toEqual([]);
    fixture.componentInstance.fields.set(['owner.name']);
    await update();
    expect(shownIds()).toEqual([1, 2]);
  });

  it.each([
    { name: 'the older saved form, a list of keywords', search: ['ana', 3, ' '], keywords: ['ana'] },
    { name: 'nothing from a broken saved value', search: { keywords: 'ana', text: 5 }, keywords: [] },
  ])('restores $name', async ({ search, keywords }) => {
    await setUp({ search });
    expect(fixture.componentInstance.keywords()).toEqual(keywords);
    expect(input.value).toBe('');
  });

  it("keeps the app's own keywords over the saved ones", async () => {
    await setUp({ search: { keywords: ['ana'] } }, host => host.keywords.set(['ben']));
    expect(shownIds()).toEqual([3]);
  });

  describe('calendar', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 5, 15));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('searches for a picked day: click the box, the floating button, then the day', async () => {
      await setUp();
      await click(input, { detail: 1, clientX: 40 });
      expect(calendar()).toBeNull();
      await click(calendarButton());
      expect(calendarButton()).toBeNull();
      await click(labelled('Wednesday, June 3, 2026'));
      expect(calendar()).toBeNull();
      expect(document.activeElement).toBe(input);
      // The exact day (not Jun 13), shown as people write it.
      expect(shownIds()).toEqual([1]);
      expect(fixture.componentInstance.keywords()).toEqual(['2026-06-03']);
      expect(chips()).toEqual(['Jun 3, 2026']);
    });

    it('shows a month keyword as a month', async () => {
      await setUp({ search: { keywords: ['2026-06'] } });
      expect(chips()).toEqual(['Jun 2026']);
      expect(shownIds()).toEqual([1, 2]);
    });

    it('opens with Alt+Down, and closes with Escape, back in the box', async () => {
      await setUp();
      await press('ArrowDown', { altKey: true });
      expect(calendar()).not.toBeNull();
      await press('Escape', {}, calendar()!);
      expect(calendar()).toBeNull();
      expect(document.activeElement).toBe(input);
    });

    it('puts the focus back in the box after a click outside, also when opened from the floating button', async () => {
      await setUp();
      await click(input, { detail: 1 });
      const floating = calendarButton() as HTMLButtonElement;
      floating.focus();
      await click(floating);
      expect(calendar()).not.toBeNull();
      await click(document.querySelector('.cdk-overlay-backdrop'));
      expect(calendar()).toBeNull();
      expect(document.activeElement).toBe(input);
    });

    it('hides the floating button on typing, on Escape and on a click elsewhere', async () => {
      await setUp();
      for (const dismiss of [() => type('a'), () => press('Escape'), () => click(document.body)]) {
        await click(input, { detail: 1 });
        expect(calendarButton()).not.toBeNull();
        await dismiss();
        expect(calendarButton()).toBeNull();
      }
      // Escape only hid the button: what was typed is still there.
      expect(input.value).toBe('a');
    });

    it('is not offered with [datePicker]="false"', async () => {
      await setUp({}, host => host.datePicker.set(false));
      await click(input, { detail: 1 });
      await press('ArrowDown', { altKey: true });
      expect(calendarButton()).toBeNull();
      expect(calendar()).toBeNull();
    });
  });
});
