import { ColumnDefinition } from '@clr/addons/datagrid';
import { DataGridStore, SavedGridState } from './grid-storage';
import { applySettings, NO_EXTRAS, SavedSettings, settingsOf } from './saved-settings';

const KEY = 'app:grid';

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const store: DataGridStore & { data: Map<string, string> } = {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(key);
    }),
  };
  return store;
}

function definitions(): ColumnDefinition<unknown>[] {
  return [
    { uid: 'name', displayName: 'Name', field: 'name', sortAndFilterByField: 'name' },
    { uid: 'status', displayName: 'Status', field: 'status', width: '120px', sortAndFilterByField: 'status' },
    { uid: 'due', displayName: 'Due', field: 'due' },
  ];
}

const defaults = (): SavedGridState => settingsOf(applySettings(definitions(), null), definitions(), NO_EXTRAS);

describe('SavedSettings', () => {
  it('sees no change when the saved picks are in another key order', () => {
    const saved = { ...defaults(), toolbar: { search: { keywords: ['x'], text: '' }, pills: { status: ['done'] } } };
    const store = memoryStore({ [KEY]: JSON.stringify(saved) });
    const settings = new SavedSettings(() => KEY, () => store);
    // The filters report their picks in their own order as they start.
    const current = { ...defaults(), toolbar: { pills: { status: ['done'] }, search: { text: '', keywords: ['x'] } } };
    expect(settings.change(current, defaults())).toBeUndefined();
  });

  it('writes nothing for an untouched grid, and removes the entry when back to the defaults', () => {
    const store = memoryStore();
    const settings = new SavedSettings(() => KEY, () => store);
    expect(settings.change(defaults(), defaults())).toBeUndefined();

    const moved = { ...defaults(), order: ['status', 'name', 'due'] };
    settings.write(settings.change(moved, defaults())!);
    expect(JSON.parse(store.data.get(KEY)!)).toMatchObject({ order: ['status', 'name', 'due'] });

    expect(settings.change(defaults(), defaults())).toBeNull();
  });

  it('does nothing without a key', () => {
    const settings = new SavedSettings(() => undefined, () => memoryStore());
    expect(settings.change({ ...defaults(), fontSize: 16 }, defaults())).toBeUndefined();
  });

  it('merges the older separate font-size entry, and drops it on the next write', () => {
    const store = memoryStore({ [`${KEY}-font-size`]: '15' });
    const settings = new SavedSettings(() => KEY, () => store);
    expect(settings.read()?.fontSize).toBe(15);
    settings.write({ ...defaults(), fontSize: 15 });
    expect(store.data.has(`${KEY}-font-size`)).toBe(false);
  });
});

describe('applySettings / settingsOf', () => {
  it('round-trips order, hidden columns, widths, sort and filters', () => {
    const state: SavedGridState = {
      version: 1,
      order: ['due', 'name', 'status'],
      hidden: ['name'],
      widths: { status: '200px' },
      sort: { column: 'status', order: -1 },
      filters: { name: 'ana' },
    };
    const columns = applySettings(definitions(), state);
    expect(columns.map(c => c.uid)).toEqual(['due', 'name', 'status']);
    expect(settingsOf(columns, definitions(), NO_EXTRAS)).toEqual(state);
  });

  it('puts columns added since the save at the end, keeping their default visibility', () => {
    const columns = applySettings(definitions(), { version: 1, order: ['status', 'name'], hidden: ['due'] });
    expect(columns.map(c => c.uid)).toEqual(['status', 'name', 'due']);
    expect(columns[2].hidden).toBeFalsy();
  });

  it('never restores every column hidden', () => {
    const columns = applySettings(definitions(), { version: 1, order: ['name', 'status', 'due'], hidden: ['name', 'status', 'due'] });
    expect(columns.some(c => !c.hidden)).toBe(true);
  });
});
