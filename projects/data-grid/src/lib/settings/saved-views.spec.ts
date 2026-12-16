import { SavedGridState } from './grid-storage';
import { SavedSettings } from './saved-settings';
import { SavedViews } from './saved-views';

describe('SavedViews', () => {
  const settings = (fontSize: number): SavedGridState => ({ version: 1, fontSize });
  function setUp(stored: Record<string, unknown> = {}) {
    const data = new Map(Object.entries(stored).map(([key, value]) => [key, JSON.stringify(value)]));
    const store = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    };
    const open = () => {
      const key = () => 'grid';
      return new SavedViews(key, () => store, new SavedSettings(key, () => store));
    };
    return { data, open };
  }

  it('keeps views made in another tab, and the view in use here', () => {
    const { open } = setUp();
    const [here, there] = [open(), open()];
    here.saveAs('A', settings(12));
    there.saveAs('B', settings(14));
    here.save(settings(16));
    expect(here.names()).toEqual(['A', 'B']);
    expect(here.active()).toBe('A');
    expect(here.read()).toEqual(settings(16));
    expect(here.nameError('b')).toContain('already exists');
  });

  it('shows plain settings as My settings without writing anything, and not again once that is deleted', () => {
    const { data, open } = setUp({ grid: settings(12) });
    const views = open();
    expect([views.names(), views.active(), views.read()]).toEqual([['My settings'], 'My settings', settings(12)]);
    expect([...data.keys()]).toEqual(['grid']);
    views.remove('My settings');
    expect([open().names(), open().active()]).toEqual([[], null]);
    expect(data.has('grid')).toBe(true);
  });

  it('skips damaged views, and uses Default when the view in use is gone', () => {
    const views = setUp({
      'grid-views': { version: 1, active: 'Gone', views: [null, { name: 3 }, { name: 'No settings' }, { name: 'Ok', settings: settings(12) }] },
    }).open();
    expect([views.names(), views.active(), views.read()]).toEqual([['Ok'], null, null]);
  });
});
