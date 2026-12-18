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

describe('SavedSettings', () => {
  it('merges the older separate font-size entry, and drops it on the next write', () => {
    const store = memoryStore({ [`${KEY}-font-size`]: '15' });
    const settings = new SavedSettings(() => KEY, () => store);
    expect(settings.read()?.fontSize).toBe(15);
    settings.write({ version: 1, fontSize: 15 });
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
