import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DatePicker } from './date-picker';

describe('DatePicker', () => {
  let fixture: ComponentFixture<DatePicker>;
  let element: HTMLElement;
  let picked: string[];

  function open(today: Date) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(today);
    fixture = TestBed.createComponent(DatePicker);
    element = fixture.nativeElement as HTMLElement;
    document.body.appendChild(element); // focus only works in the document
    picked = [];
    fixture.componentInstance.picked.subscribe(value => picked.push(value));
    fixture.detectChanges();
  }

  beforeEach(() => open(new Date(2026, 5, 15)));
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The button with this accessible name or text. */
  function button(name: string): HTMLButtonElement {
    const found = Array.from(element.querySelectorAll('button')).find(
      b => (b.getAttribute('aria-label') ?? b.textContent.trim()) === name,
    );
    if (!found) throw new Error(`No button "${name}"`);
    return found;
  }

  /** The picker moves the focus on the next frame. */
  async function settle() {
    fixture.detectChanges();
    await new Promise(resolve => requestAnimationFrame(resolve));
  }

  async function click(name: string) {
    button(name).click();
    await settle();
  }

  async function press(key: string) {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  }

  const title = () => element.querySelector('.dg-date-title')!.textContent.replace(/\s+/g, ' ').trim();
  const focused = () => document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent.trim();
  const days = () => element.querySelectorAll('.dg-date-day').length;

  it('opens on the current month, with today marked and each day under its weekday', () => {
    expect(title()).toBe('June 2026');
    expect(days()).toBe(30);
    expect(element.querySelector('[aria-current="date"]')!.textContent.trim()).toBe('15');
    // June 1, 2026 is a Monday: second column, after the 7 weekday names.
    const cells = Array.from(element.querySelector('.dg-date-grid')!.children);
    expect(cells.indexOf(button('Monday, June 1, 2026'))).toBe(7 + 1);
  });

  it('picks a day, today, or the whole month', async () => {
    await click('Wednesday, June 3, 2026');
    await click('Today');
    await click('All of June 2026');
    expect(picked).toEqual(['2026-06-03', '2026-06-15', '2026-06']);
  });

  it('steps by month across the end of a year', async () => {
    open(new Date(2026, 11, 31));
    await click('Next month');
    expect(title()).toBe('January 2027');
    await click('Previous month');
    expect(title()).toBe('December 2026');
  });

  it('jumps to a month of another year: year, then month, then its days', async () => {
    await click('Choose a year, now 2026');
    expect(title()).toContain('2016 – 2027');
    expect(focused()).toBe('2026');
    await click('Next 12 years');
    await click('2028');
    expect(focused()).toBe('June 2028');
    await click('February 2028');
    expect(title()).toBe('February 2028');
    expect(days()).toBe(29); // a leap year
    expect(focused()).toBe('Tuesday, February 1, 2028');
    await click('All of February 2028');
    expect(picked).toEqual(['2028-02']);
  });

  it('steps by year in the month grid, and goes back to the days', async () => {
    await click('Choose a month, now June');
    await click('Previous year');
    await click('Back to the days of June 2025');
    expect(title()).toBe('June 2025');
    expect(days()).toBe(30);
  });

  it('moves between days with the arrow keys, into the next and previous month', async () => {
    button('Monday, June 29, 2026').focus();
    await press('ArrowRight');
    expect(focused()).toBe('Tuesday, June 30, 2026');
    await press('ArrowDown');
    expect(focused()).toBe('Tuesday, July 7, 2026');
    await press('ArrowUp');
    expect(focused()).toBe('Tuesday, June 30, 2026');
    await press('ArrowLeft');
    expect(focused()).toBe('Monday, June 29, 2026');
  });

  it('moves between months with the arrow keys, into the next and previous year', async () => {
    await click('Choose a month, now June');
    await press('ArrowDown');
    expect(focused()).toBe('September 2026');
    await press('ArrowDown');
    await press('ArrowRight');
    expect(focused()).toBe('January 2027');
    await press('ArrowLeft');
    expect(focused()).toBe('December 2026');
  });

  it('moves between years with the arrow keys, into the next 12', async () => {
    await click('Choose a year, now 2026');
    await press('ArrowRight');
    expect(focused()).toBe('2027');
    await press('ArrowRight');
    expect(focused()).toBe('2028');
  });
});
