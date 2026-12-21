import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PagedItems, pagedItems, PagedItemsCache } from './paged-items';

interface Row {
  id: number;
}

/** A server with `total` rows, three a page, that answers when the test says so. */
function setUp(total: number, { background = false, cacheKey }: { background?: boolean; cacheKey?: string } = {}) {
  const server = { rows: Array.from({ length: total }, (_, i): Row => ({ id: i + 1 })) };
  const requests: { page: number; answer: () => void; fail: () => void }[] = [];
  const asked: number[] = [];
  const toggle = signal(background);
  const load = (page: number, size: number) =>
    new Promise<Row[]>((resolve, reject) => {
      asked.push(page);
      requests.push({
        page,
        answer: () => resolve(server.rows.slice((page - 1) * size, page * size)),
        fail: () => reject(new Error('down')),
      });
    });
  const settle = async () => {
    TestBed.tick();
    await new Promise(resolve => setTimeout(resolve));
  };
  /** A screen with these rows; `leave` closes it. */
  const open = async (): Promise<{ rows: PagedItems<Row>; leave: () => void }> => {
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const rows = runInInjectionContext(injector, () =>
      pagedItems<Row>({ load, pageSize: 3, trackBy: 'id', background: toggle, cacheKey }),
    );
    await settle();
    return { rows, leave: () => injector.destroy() };
  };
  return {
    server,
    toggle,
    asked,
    open,
    settle,
    requests,
    answer: async () => {
      requests.shift()!.answer();
      await settle();
    },
    fail: async () => {
      requests.shift()!.fail();
      await settle();
    },
    /** Answers until nothing is asked any more. */
    answerAll: async () => {
      while (requests.length) {
        requests.shift()!.answer();
        await settle();
      }
    },
  };
}

const ids = (rows: PagedItems<Row>) => rows.items().map(row => row.id);

describe('pagedItems', () => {
  it('loads page 1, then a page at a time on loadMore, until one is not full', async () => {
    const { open, answer, asked, settle } = setUp(5);
    const { rows } = await open();
    expect(rows.loading()).toBe(true);
    await answer();
    expect([rows.loading(), rows.loadingMore(), rows.allLoaded()]).toEqual([false, false, false]);
    expect(ids(rows)).toEqual([1, 2, 3]);

    rows.loadMore();
    rows.loadMore(); // Already on its way.
    expect([rows.loading(), rows.loadingMore()]).toEqual([false, true]);
    await answer();
    expect(ids(rows)).toEqual([1, 2, 3, 4, 5]);
    expect(rows.allLoaded()).toBe(true);
    rows.loadMore();
    await settle();
    expect(asked).toEqual([1, 2]);
  });

  it('with an exactly full last page, knows it has everything only after the empty one', async () => {
    const { open, answer } = setUp(6);
    const { rows } = await open();
    await answer();
    rows.loadMore();
    await answer();
    expect(rows.allLoaded()).toBe(false);
    rows.loadMore();
    await answer();
    expect(ids(rows)).toHaveLength(6);
    expect(rows.allLoaded()).toBe(true);
  });

  it('loadAll goes on by itself, one request at a time; stop keeps the rows, and it continues from there', async () => {
    const { open, answer, answerAll, asked, requests } = setUp(10);
    const { rows } = await open();
    await answer();
    rows.loadAll();
    await answer();
    expect(requests.map(r => r.page)).toEqual([3]);
    rows.stop();
    await answer();
    expect(ids(rows)).toHaveLength(9);
    expect([rows.loadingMore(), rows.allLoaded()]).toEqual([false, false]);
    rows.loadAll();
    await answerAll();
    expect(asked).toEqual([1, 2, 3, 4]);
    expect(ids(rows)).toHaveLength(10);
    expect(rows.allLoaded()).toBe(true);
  });

  it('background loads everything; switched off it stops after the current page, switched on it goes on', async () => {
    const { open, answer, answerAll, toggle, settle, requests } = setUp(10, { background: true });
    const { rows } = await open();
    await answer();
    expect(rows.loadingMore()).toBe(true);
    toggle.set(false);
    await settle();
    await answer();
    expect(requests).toEqual([]);
    expect(ids(rows)).toHaveLength(6);
    toggle.set(true);
    await settle();
    await answerAll();
    expect(rows.allLoaded()).toBe(true);
  });

  it('with an endless page size, has everything after one request; another size starts again from page 1', async () => {
    const size = signal(3);
    const all = [1, 2, 3, 4, 5].map(id => ({ id }));
    const load = vi.fn((page: number, count: number) => Promise.resolve(all.slice(count === Infinity ? 0 : (page - 1) * count, page * count)));
    const rows = TestBed.runInInjectionContext(() => pagedItems<Row>({ load, pageSize: size, trackBy: 'id' }));
    const settle = async () => {
      TestBed.tick();
      await new Promise(resolve => setTimeout(resolve));
    };
    await settle();
    expect([ids(rows).length, rows.allLoaded()]).toEqual([3, false]);
    size.set(Infinity);
    await settle();
    expect([ids(rows).length, rows.allLoaded()]).toEqual([5, true]);
    size.set(3);
    await settle();
    expect([ids(rows).length, rows.allLoaded()]).toEqual([3, false]);
    expect(load.mock.calls).toEqual([[1, 3], [1, Infinity], [1, 3]]);
  });

  it('keeps its rows when a page fails, and tries that page again', async () => {
    const { open, answer, fail, asked } = setUp(5);
    const { rows } = await open();
    await fail();
    expect([rows.loading(), rows.allLoaded()]).toEqual([false, false]);
    expect(rows.error()).toBeInstanceOf(Error);
    rows.loadMore();
    expect([rows.loading(), rows.error()]).toEqual([true, undefined]);
    await answer();
    rows.loadMore();
    await fail();
    expect(ids(rows)).toEqual([1, 2, 3]);
    expect(rows.allLoaded()).toBe(false);
    rows.loadMore();
    await answer();
    expect(asked).toEqual([1, 1, 2, 2]);
    expect(rows.allLoaded()).toBe(true);
  });

  it('keeps a row once when pages overlap, and what the app changed meanwhile', async () => {
    const { open, answer, server } = setUp(5);
    const { rows } = await open();
    await answer();
    // A new row on the server moves the others down: page 2 starts with row 3 again.
    server.rows.unshift({ id: 99 });
    rows.loadMore();
    rows.items.update(items => items.filter(row => row.id !== 1));
    await answer();
    expect(ids(rows)).toEqual([2, 3, 4, 5]);
  });

  it('refresh swaps the rows once as many pages are in again, and ignores late answers', async () => {
    const { open, answer, answerAll, server, requests } = setUp(5);
    const { rows } = await open();
    await answer();
    rows.loadMore();
    await answer();
    server.rows = server.rows.filter(row => row.id !== 2);

    rows.refresh();
    const late = requests.shift()!;
    rows.refresh();
    expect([rows.loading(), rows.allLoaded()]).toEqual([true, false]);
    late.answer();
    await answer();
    // Page 1 is in: usable again, still with the old rows.
    expect(rows.loading()).toBe(false);
    expect(ids(rows)).toEqual([1, 2, 3, 4, 5]);
    expect(rows.fetched()).toBe(3);
    await answerAll();
    expect(ids(rows)).toEqual([1, 3, 4, 5]);
    expect(rows.allLoaded()).toBe(true);
  });

  it('a refresh that fails or is stopped keeps the old rows, not as complete, and is done again next', async () => {
    const { open, answer, answerAll, fail, server } = setUp(5);
    const { rows } = await open();
    await answer();
    rows.loadMore();
    await answer();
    server.rows = [{ id: 7 }, { id: 8 }, { id: 9 }, { id: 10 }];

    rows.refresh();
    await fail();
    expect(ids(rows)).toEqual([1, 2, 3, 4, 5]);
    expect([rows.loading(), rows.allLoaded()]).toEqual([false, false]);
    rows.loadAll();
    rows.stop();
    await answer();
    expect(ids(rows)).toEqual([1, 2, 3, 4, 5]);
    expect(rows.allLoaded()).toBe(false);
    rows.loadMore();
    await answerAll();
    expect(ids(rows)).toEqual([7, 8, 9, 10]);
    expect(rows.allLoaded()).toBe(true);
  });

  it('with a cacheKey, shows the rows at once on return, but not as complete until fetched again', async () => {
    const { open, answer, answerAll, server } = setUp(5, { cacheKey: 'ana:rows' });
    const first = await open();
    await answer();
    first.rows.loadAll();
    await answerAll();
    first.leave();
    server.rows = server.rows.filter(row => row.id !== 2);

    const { rows } = await open();
    expect(ids(rows)).toEqual([1, 2, 3, 4, 5]);
    expect([rows.loading(), rows.loadingMore(), rows.allLoaded()]).toEqual([false, true, false]);
    await answerAll();
    expect(ids(rows)).toEqual([1, 3, 4, 5]);
    expect(rows.allLoaded()).toBe(true);
  });

  it('forgets the rows on clear, also those of a screen that closes after it', async () => {
    const { open, answer } = setUp(5, { cacheKey: 'ana:rows' });
    const { leave } = await open();
    await answer();
    TestBed.inject(PagedItemsCache).clear();
    leave();
    const { rows } = await open();
    expect(ids(rows)).toEqual([]);
    expect(rows.loading()).toBe(true);
  });
});
