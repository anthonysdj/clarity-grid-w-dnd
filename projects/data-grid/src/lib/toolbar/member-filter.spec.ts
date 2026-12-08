import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DataGrid } from '../grid/data-grid';
import { RowTextCache } from '../shared/row-text';
import { GridMember, MemberFilter } from './member-filter';
import { ToolbarFilters } from './toolbar-filters';

interface Row {
  id: number;
  people?: unknown;
  team?: { lead: unknown };
}

@Component({
  imports: [MemberFilter],
  template: `
    <dg-member-filter [fields]="fields()" [members]="members()" [multiple]="multiple()" [(selected)]="selected" />
  `,
})
class Host {
  readonly fields = signal(['people']);
  readonly members = signal<GridMember[] | undefined>(undefined);
  readonly multiple = signal(true);
  readonly selected = signal<string[]>([]);
}

/** The filter's protected members the tests drive, as its template does. */
interface Internals {
  visibleMembers: () => (GridMember & { count: number; initials: string })[];
  summary: () => string;
  query: { set(text: string): void };
  toggle(id: string): void;
}

const ana = { name: 'Ana Santos', email: 'ana@example.com' };
const ben = { name: 'Ben Okafor', email: 'ben@example.com' };

describe('MemberFilter', () => {
  let toolbarFilters: ToolbarFilters<Row>;
  let fixture: ComponentFixture<Host>;
  let filter: Internals;

  async function setUp(rows: Row[], set: (host: Host) => void = () => {}, saved: Record<string, unknown> = {}) {
    toolbarFilters = new ToolbarFilters<Row>(() => rows);
    toolbarFilters.restore(saved);
    const grid = { items: signal(rows), toolbarFilters, rowText: signal(new RowTextCache<Row>()) };
    TestBed.overrideComponent(Host, { set: { providers: [{ provide: DataGrid, useValue: grid }] } });
    fixture = TestBed.createComponent(Host);
    set(fixture.componentInstance);
    await update();
    filter = fixture.debugElement.query(By.directive(MemberFilter)).componentInstance as Internals;
  }

  async function update() {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function toggle(...ids: string[]) {
    for (const id of ids) filter.toggle(id);
    await update();
  }

  const shownIds = () => toolbarFilters.shown().map(r => r.id);
  /** Who's listed: name → rows they're on. */
  const listed = () => filter.visibleMembers().map(m => [m.name, m.count]);

  it('lists everyone found in the rows by name, each row counted once per person', async () => {
    await setUp([{ id: 1, people: [ben, ana, ana] }, { id: 2, people: ana }, { id: 3 }]);
    expect(listed()).toEqual([
      ['Ana Santos', 2],
      ['Ben Okafor', 1],
    ]);
    expect(filter.visibleMembers()[0].initials).toBe('AS');
  });

  it.each([
    ['a name', 'Ana', { id: 'ana', name: 'Ana', email: undefined }],
    ['an email', ' Ana@x.com ', { id: 'ana@x.com', name: 'Ana@x.com', email: 'Ana@x.com' }],
    ['a number', 7, { id: '7', name: '7' }],
    ['an object with an id', { id: 7, ...ana }, { id: '7', ...ana }],
    ['an object without one', ana, { id: 'ana@example.com', ...ana }],
    ['other property names', { username: 'ana', displayName: 'Ana S', mail: 'a@x.com' }, { id: 'a@x.com', name: 'Ana S', email: 'a@x.com' }],
    ['only a username', { username: 'ana' }, { id: 'ana', name: 'ana' }],
  ])('reads %s as a person', async (_, value, member) => {
    await setUp([{ id: 1, people: value }]);
    expect(filter.visibleMembers()).toHaveLength(1);
    expect(filter.visibleMembers()[0]).toMatchObject(member);
  });

  it('skips values that are nobody', async () => {
    await setUp([{ id: 1, people: [null, '', '  ', {}, true, { role: 'editor' }] }]);
    expect(listed()).toEqual([]);
  });

  it('shows the rows with any picked person, in any of the fields', async () => {
    const rows = [{ id: 1, people: [ana] }, { id: 2, team: { lead: ben } }, { id: 3, people: [{ name: 'Cy' }] }];
    await setUp(rows, host => host.fields.set(['people', 'team.lead']));
    await toggle('ana@example.com');
    expect(shownIds()).toEqual([1]);
    expect(filter.summary()).toBe('Ana Santos');
    await toggle('ben@example.com');
    expect(shownIds()).toEqual([1, 2]);
    expect(filter.summary()).toBe('Ana Santos +1');
    await toggle('ana@example.com', 'ben@example.com');
    expect(shownIds()).toEqual([1, 2, 3]);
  });

  it('keeps one pick with [multiple]="false"', async () => {
    await setUp([{ id: 1, people: ana }, { id: 2, people: ben }], host => host.multiple.set(false));
    await toggle('ana@example.com', 'ben@example.com');
    expect(fixture.componentInstance.selected()).toEqual(['ben@example.com']);
    expect(shownIds()).toEqual([2]);
  });

  it('matches rows to the given members by id, email or name, in any case, and keeps their order', async () => {
    const members = [
      { id: 'u2', name: 'Ben Okafor', email: 'ben@example.com' },
      { id: 'u1', name: 'Ana Santos', email: 'ana@example.com' },
    ];
    const rows = [{ id: 1, people: 'U1' }, { id: 2, people: 'ANA@example.com' }, { id: 3, people: 'ana santos' }];
    await setUp(rows, host => host.members.set(members));
    expect(listed()).toEqual([
      ['Ben Okafor', 0],
      ['Ana Santos', 3],
    ]);
  });

  it('searches the list by name or email', async () => {
    await setUp([{ id: 1, people: [ana, ben] }]);
    filter.query.set(' OKA');
    expect(listed()).toEqual([['Ben Okafor', 1]]);
    filter.query.set('ana@');
    expect(listed()).toEqual([['Ana Santos', 1]]);
  });

  it('takes its saved picks, reports new ones, and clears them on reset', async () => {
    await setUp([{ id: 1, people: ana }, { id: 2, people: ben }], undefined, { members: ['ana@example.com'] });
    expect(shownIds()).toEqual([1]);
    await toggle('ben@example.com');
    expect(toolbarFilters.picks()).toEqual({ members: ['ana@example.com', 'ben@example.com'] });
    toolbarFilters.reset();
    await update();
    expect(fixture.componentInstance.selected()).toEqual([]);
    expect(shownIds()).toEqual([1, 2]);
  });

  it('picks, shows and removes people in its panel, without moving anyone in the list', async () => {
    await setUp([{ id: 1, people: ana }, { id: 2, people: ben }]);
    const trigger = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.dg-member-trigger')!;
    const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(`.dg-member-menu ${selector}`));
    const texts = (selector: string) => all(selector).map(e => e.textContent.trim());
    const click = async (target: HTMLElement) => {
      target.click();
      await update();
    };

    await click(trigger);
    await click(all('input[type=checkbox]')[1]);
    expect(shownIds()).toEqual([2]);
    expect(texts('.dg-member-chip-name')).toEqual(['Ben Okafor']);
    expect(texts('.dg-member-name')).toEqual(['Ana Santos', 'Ben Okafor']);

    await click(all('[aria-label="Remove Ben Okafor"]')[0]);
    expect(shownIds()).toEqual([1, 2]);
    expect(all('.dg-member-chip')).toEqual([]);

    const search = all('input[type=search]')[0] as HTMLInputElement;
    search.value = 'nobody';
    search.dispatchEvent(new Event('input'));
    await update();
    expect(texts('.dg-member-list')).toEqual(['No team members found']);

    // Opened again, it lists everyone.
    await click(document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!);
    expect(document.querySelector('.dg-member-menu')).toBeNull();
    await click(trigger);
    expect(texts('.dg-member-name')).toEqual(['Ana Santos', 'Ben Okafor']);
  });

  it('clears the picks from the toolbar, also someone no longer in the rows', async () => {
    await setUp([{ id: 1, people: ana }], undefined, { members: ['gone@example.com'] });
    expect(filter.summary()).toBe('gone@example.com');
    expect(shownIds()).toEqual([]);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[aria-label="Clear Team member"]')!.click();
    await update();
    expect(shownIds()).toEqual([1]);
  });
});
