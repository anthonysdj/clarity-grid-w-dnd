import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SavedGridState } from './grid-storage';
import { GridSettings } from './grid-settings';

/** A grid with columns `name` and `status`, its settings in a plain object, and a store in memory. */
function setUp(
  stored: Record<string, unknown> = {},
  { mode = 'auto', views = false, extra, pinned = [] }: Partial<{ mode: 'auto' | 'manual'; views: boolean; extra: unknown; pinned: number[] }> = {},
) {
  const data = new Map(Object.entries(stored).map(([key, value]) => [key, JSON.stringify(value)]));
  const writes: string[] = [];
  const key = signal<string | undefined>('ana');
  const saveAs = signal(views);
  const unused = signal<(keyof SavedGridState)[]>([]);
  const gone = new Set<string | number>();
  const columns = ['name', 'status'];
  let onScreen: SavedGridState;
  const asShown = (state: SavedGridState): SavedGridState => {
    const order = (state.order ?? []).filter(id => columns.includes(id));
    return { ...state, order: [...order, ...columns.filter(id => !order.includes(id))] };
  };
  const settings = TestBed.runInInjectionContext(
    () =>
      new GridSettings(
        {
          storage: {
            prefix: 'app:',
            storage: {
              getItem: k => data.get(k) ?? null,
              setItem: (k, value) => {
                writes.push(k);
                data.set(k, value);
              },
              removeItem: k => {
                writes.push(k);
                data.delete(k);
              },
            },
          },
          storageKey: key,
          saveMode: () => mode,
          saveAs,
          unused,
          isGone: pin => gone.has(pin),
        },
        {
          current: () => onScreen,
          asShown,
          show: state => (onScreen = asShown(state)),
          dropGonePins: () => (onScreen = { ...onScreen, pinned: onScreen.pinned?.filter(pin => !gone.has(pin)) }),
        },
      ),
  );
  onScreen = asShown(settings.start({ extra, pinned }));
  TestBed.tick();
  return {
    settings,
    key,
    saveAs,
    unused,
    gone,
    columns,
    writes,
    entry: (k: string) => JSON.parse(data.get(k) ?? 'null') as unknown,
    screen: () => onScreen,
    change: (part: Partial<SavedGridState>) => {
      onScreen = { ...onScreen, ...part };
      settings.changed();
    },
  };
}

describe('GridSettings', () => {
  const FONT: SavedGridState = { version: 1, order: ['name', 'status'], fontSize: 16 };

  it('auto: stores a change, and removes the entry once everything is as the app started', () => {
    const { settings, change, entry } = setUp({}, { extra: 'start' });
    change({ fontSize: 16 });
    expect(entry('app:ana')).toEqual({ ...FONT, extra: 'start', pinned: [] });
    expect(settings.unsavedChanges()).toBe(false);
    change({ fontSize: undefined });
    expect(entry('app:ana')).toBeNull();
  });

  it('manual: notes a change, forgets it once undone, and stores it on save', () => {
    const { settings, change, entry, writes } = setUp({}, { mode: 'manual', extra: 'start' });
    change({ pinned: [1] });
    expect(settings.unsavedChanges()).toBe(true);
    change({ pinned: [] });
    expect(settings.unsavedChanges()).toBe(false);
    change({ extra: 'mine' });
    expect(writes).toEqual([]);
    settings.save();
    expect(entry('app:ana')).toMatchObject({ extra: 'mine' });
    expect(settings.unsavedChanges()).toBe(false);
  });

  it("discard goes back to the stored settings, and to the app's starting values where there are none", () => {
    const { settings, change, screen, writes } = setUp({ 'app:ana': FONT }, { mode: 'manual', extra: 'start', pinned: [1] });
    change({ fontSize: 12, extra: 'mine', pinned: [2] });
    settings.discard();
    expect(screen()).toEqual({ ...FONT, extra: 'start', pinned: [1] });
    expect(settings.unsavedChanges()).toBe(false);
    expect(writes).toEqual([]);
  });

  it('sees no change in what only reads differently: no extra, another key order, a column added since', () => {
    const toolbar = { search: { keywords: ['x'], text: '' }, pills: { status: ['done'] } };
    const { settings, change, columns } = setUp({ 'app:ana': { ...FONT, toolbar } }, { mode: 'manual', extra: 'start' });
    change({ toolbar: { pills: { status: ['done'] }, search: { text: '', keywords: ['x'] } } });
    expect(settings.unsavedChanges()).toBe(false);
    columns.push('due');
    change({ order: ['name', 'status', 'due'] });
    expect(settings.unsavedChanges()).toBe(false);
  });

  it("keeps a removed starting pin or extraState removed, though an empty one is the app's starting value", () => {
    const { settings, change, entry } = setUp({}, { extra: 'start', pinned: [1] });
    change({ extra: undefined, pinned: [] });
    expect(entry('app:ana')).toMatchObject({ extra: null, pinned: [] });
    expect(settings.stored()).toMatchObject({ extra: null, pinned: [] });
  });

  for (const views of [false, true]) {
    it(`leaves the pin of a deleted row out of the next save; on its own it's no change (${views ? 'views' : 'manual'})`, () => {
      const { settings, change, entry, gone, screen, writes } = setUp({}, { mode: 'manual', views });
      const saved = () => (views ? (entry('app:ana-views') as { views: { settings: unknown }[] }).views[0].settings : entry('app:ana'));
      change({ pinned: [1, 2] });
      if (views) settings.saveViewAs('Mine');
      else settings.save();
      writes.length = 0;
      gone.add(1);
      settings.changed();
      expect(settings.unsavedChanges()).toBe(false);
      expect(writes).toEqual([]);
      expect(screen().pinned).toEqual([1, 2]);

      change({ fontSize: 16 });
      settings.save();
      expect(saved()).toMatchObject({ fontSize: 16, pinned: [2] });
      expect(screen().pinned).toEqual([2]);
      expect(settings.unsavedChanges()).toBe(false);
    });
  }

  for (const mode of ['auto', 'manual'] as const) {
    for (const views of [false, true]) {
      it(`another key shows its settings and writes nothing (${mode}${views ? ', views' : ''})`, () => {
        const { settings, key, change, screen, entry, writes } = setUp(
          { 'app:ana': FONT, 'app:ben': { version: 1, order: ['status', 'name'], extra: 'ben' } },
          { mode, views, extra: 'start' },
        );
        key.set('ben');
        // Reported before the grid shows Ben's: these are still Ana's.
        change({ fontSize: 18 });
        settings.save();
        TestBed.tick();
        expect(screen()).toEqual({ version: 1, order: ['status', 'name'], extra: 'ben', pinned: [] });
        settings.changed();
        key.set('new');
        TestBed.tick();
        expect(screen()).toEqual({ version: 1, order: ['name', 'status'], extra: 'start', pinned: [] });
        settings.changed();
        expect(settings.unsavedChanges()).toBe(false);
        expect(writes).toEqual([]);
        expect(entry('app:ana')).toEqual(FONT);
      });
    }
  }

  it('views: saves by button only, each with its own values; Default has the starting ones', () => {
    const { settings, change, screen, entry } = setUp({}, { views: true, extra: 'start' });
    change({ extra: 'mine', pinned: [3] });
    expect([settings.unsavedChanges(), settings.needsName()]).toEqual([true, true]);
    settings.saveViewAs('Mine');
    expect([settings.unsavedChanges(), settings.activeView()]).toEqual([false, 'Mine']);
    settings.pickView(null);
    expect(screen()).toMatchObject({ extra: 'start', pinned: [] });
    settings.pickView('Mine');
    expect(screen()).toMatchObject({ extra: 'mine', pinned: [3] });
    settings.deleteView('Mine');
    expect(screen()).toMatchObject({ extra: 'start', pinned: [] });
    expect(entry('app:ana')).toBeNull();
  });

  it('switching views on and off shows the settings saved the other way', () => {
    const { settings, saveAs, change, screen, entry } = setUp({ 'app:ana': FONT });
    saveAs.set(true);
    TestBed.tick();
    expect(settings.activeView()).toBe('My settings');
    change({ fontSize: 12 });
    settings.save();
    saveAs.set(false);
    TestBed.tick();
    expect(screen().fontSize).toBe(16);
    expect(entry('app:ana')).toEqual(FONT);
  });

  it('neither restores nor counts what the grid does not use', () => {
    const { settings, unused, screen } = setUp({ 'app:ana': { ...FONT, pinned: [2] } }, { mode: 'manual' });
    unused.set(['fontSize', 'pinned']);
    settings.discard();
    expect(screen()).toEqual({ version: 1, order: ['name', 'status'], pinned: [], extra: undefined });
    settings.changed();
    expect([settings.unsavedChanges(), settings.customised()]).toEqual([false, false]);
  });

  it('without a key, has nothing to save', () => {
    const { settings, key, change, writes } = setUp({}, { mode: 'manual', views: true });
    key.set(undefined);
    TestBed.tick();
    change({ fontSize: 16 });
    expect([settings.unsavedChanges(), settings.savedByButton()]).toEqual([false, false]);
    expect(writes).toEqual([]);
  });
});
