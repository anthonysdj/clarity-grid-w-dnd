import { computed, DestroyRef, effect, inject, Injectable, Signal, signal, untracked, WritableSignal } from '@angular/core';

/** What a `pagedItems` needs from the app. */
export interface PagedItemsOptions<T> {
  /**
   * Fetches one page (the first is 1). A page with fewer rows than `pageSize` is taken as the last one, so an error
   * must reject, never come back as an empty page.
   */
  load: (page: number, pageSize: number) => Promise<T[]>;
  /**
   * Rows per request, as the server really answers: not more than the most it gives. `Infinity`: `load` gives every
   * row at once, in one page. A function (or signal) can change it: then it starts again from page 1.
   */
  pageSize: number | (() => number);
  /** The property that identifies a row: a row that comes twice is kept once. */
  trackBy: keyof T & string;
  /** Load every page, one after the other, without being asked. Can be switched at any time. Default: off. */
  background?: () => boolean;
  /**
   * Keeps the rows in memory under this key: the next time, they show at once while they're fetched again. Put the
   * user and any server-side filter in it.
   */
  cacheKey?: string;
}

/** Rows fetched page by page. */
export interface PagedItems<T> {
  /** The rows so far. Yours to change too (a row edited or deleted). */
  readonly items: WritableSignal<T[]>;
  /** The first page is on its way, or a refresh was asked for: the grid's `loading`. */
  readonly loading: Signal<boolean>;
  /** More pages are on their way while the rows can be used. */
  readonly loadingMore: Signal<boolean>;
  /** `items` holds every row there is: the grid's `allItemsLoaded`. */
  readonly allLoaded: Signal<boolean>;
  /** Rows fetched so far, for a progress text. During a refresh, the new ones, before they're in `items`. */
  readonly fetched: Signal<number>;
  /** Why the last page failed, until the next try. The rows stay; `loadMore()` or `loadAll()` tries again. */
  readonly error: Signal<unknown>;
  /** Fetches the next page. Nothing while something is loading. */
  loadMore(): void;
  /** Fetches every page that's left. */
  loadAll(): void;
  /** Stops after the page that's on its way, and keeps the rows. A refresh is dropped: the old rows stay. */
  stop(): void;
  /** Fetches everything on screen again. The old rows stay until the new ones are all in. */
  refresh(): void;
}

interface CachedItems {
  items: unknown[];
  pages: number;
}

/** The rows kept by `cacheKey`, in memory: gone after a page reload. Call `clear()` when the user signs out. */
@Injectable({ providedIn: 'root' })
export class PagedItemsCache {
  private readonly entries = new Map<string, CachedItems>();
  /** Goes up with every `clear()`: rows fetched before it aren't kept afterwards. */
  private cleared = 0;

  /** Forgets all rows, also those of the screens that are still open. */
  clear(): void {
    this.entries.clear();
    this.cleared++;
  }

  /** @internal What's kept under `key`, and how to keep something there until the next `clear()`. */
  open(key: string): { cached: CachedItems | undefined; keep: (entry: CachedItems) => void } {
    const opened = this.cleared;
    return {
      cached: this.entries.get(key),
      keep: entry => {
        if (this.cleared === opened) this.entries.set(key, entry);
      },
    };
  }
}

/**
 * Fetches rows page by page, in order and one at a time, so there's never a gap: once a page isn't full, `items` is
 * complete. Starts by itself. Call it where you can `inject()`, such as a field of your component.
 */
export function pagedItems<T>(options: PagedItemsOptions<T>): PagedItems<T> {
  return new PageLoader(options);
}

class PageLoader<T> implements PagedItems<T> {
  private readonly cache = inject(PagedItemsCache);
  readonly items = signal<T[]>([]);
  readonly loading = signal(true);
  readonly allLoaded = signal(false);
  readonly fetched = signal(0);
  readonly error = signal<unknown>(undefined);
  private readonly running = signal(false);
  readonly loadingMore = computed(() => this.running() && !this.loading());

  /** How many pages `items` holds. */
  private pages = 0;
  /** `items` is from before (the cache, or a refresh that didn't finish): the next fetch starts again at page 1. */
  private stale = false;
  /** The run goes on until this page, or the last one. */
  private goal = 0;
  private stopped = false;
  /** Rows per page in the current run. */
  private pageSize = 0;
  /** The current run fetches everything again, next to the old rows. */
  private replacing = false;
  /** Goes up with every run: a late answer to an earlier one is ignored. */
  private run = 0;

  constructor(private readonly options: PagedItemsOptions<T>) {
    const kept = options.cacheKey === undefined ? undefined : this.cache.open(options.cacheKey);
    if (kept?.cached) {
      this.items.set(kept.cached.items as T[]);
      this.pages = kept.cached.pages;
      this.fetched.set(kept.cached.items.length);
      this.stale = true;
      this.loading.set(false);
    }

    let started = false;
    effect(() => {
      const background = options.background?.() ?? false;
      untracked(() => {
        if (background) this.loadAll();
        else if (started) this.backgroundOff();
        else this.loadMore();
      });
      started = true;
    });

    let lastSize: number | undefined;
    effect(() => {
      const size = this.sizeNow();
      // The pages so far are cut differently: only the first one is sure to be asked for again.
      if (lastSize !== undefined && size !== lastSize) {
        untracked(() => {
          this.pages = Math.min(1, this.pages);
          this.refresh();
        });
      }
      lastSize = size;
    });

    inject(DestroyRef).onDestroy(() => {
      this.run++;
      if (this.pages) kept?.keep({ items: this.items(), pages: this.pages });
    });
  }

  loadMore(): void {
    if (this.running() || this.allLoaded()) return;
    this.start(this.stale ? this.pages : this.pages + 1);
  }

  loadAll(): void {
    if (this.allLoaded()) return;
    if (this.running()) {
      this.goal = Infinity;
      this.stopped = false;
    } else {
      this.start(Infinity);
    }
  }

  stop(): void {
    this.stopped = true;
  }

  refresh(): void {
    this.stale = true;
    this.loading.set(true);
    this.start(this.options.background?.() ? Infinity : Math.max(1, this.pages));
  }

  private sizeNow(): number {
    const { pageSize } = this.options;
    return typeof pageSize === 'function' ? pageSize() : pageSize;
  }

  /** Nothing more by itself. A refresh still gets the pages it's replacing. */
  private backgroundOff(): void {
    if (this.replacing) this.goal = this.pages;
    else this.stop();
  }

  private start(goal: number): void {
    this.goal = goal;
    this.pageSize = this.sizeNow();
    this.stopped = false;
    this.error.set(undefined);
    this.allLoaded.set(false);
    this.running.set(true);
    if (this.stale && !this.items().length) {
      // No old rows to keep on screen: show the pages as they come.
      this.stale = false;
      this.pages = 0;
    }
    if (!this.pages) this.loading.set(true);
    this.replacing = this.stale;
    void this.fetchPages(++this.run);
  }

  private async fetchPages(run: number): Promise<void> {
    try {
      const done = this.replacing ? await this.replaceItems(run) : await this.addPages(run);
      if (run === this.run) this.allLoaded.set(done);
    } catch (error) {
      if (run === this.run) this.error.set(error);
    }
    if (run !== this.run) return;
    this.replacing = false;
    this.loading.set(false);
    this.running.set(false);
  }

  /** Adds the next pages to `items` as they come. Gives whether that was all. */
  private async addPages(run: number): Promise<boolean> {
    let last = false;
    while (!last && this.goesOn(this.pages)) {
      const page = await this.options.load(this.pages + 1, this.pageSize);
      if (run !== this.run) return false;
      this.items.update(items => this.merged(items, page));
      this.pages++;
      this.fetched.set(this.items().length);
      this.loading.set(false);
      last = page.length < this.pageSize;
    }
    return last;
  }

  /** Fetches from page 1, and swaps the rows once they're all in. Gives whether that was all. */
  private async replaceItems(run: number): Promise<boolean> {
    let items: T[] = [];
    let pages = 0;
    let last = false;
    this.fetched.set(0);
    while (!last && this.goesOn(pages)) {
      const page = await this.options.load(pages + 1, this.pageSize);
      if (run !== this.run) return false;
      items = this.merged(items, page);
      pages++;
      this.fetched.set(items.length);
      this.loading.set(false);
      last = page.length < this.pageSize;
    }
    // Stopped halfway: the old rows stay.
    if (!last && pages < this.goal) return false;
    this.items.set(items);
    this.pages = pages;
    this.stale = false;
    return last;
  }

  private goesOn(pages: number): boolean {
    return !this.stopped && pages < this.goal;
  }

  /** `items` and the rows of `page` that aren't in it yet. */
  private merged(items: T[], page: T[]): T[] {
    const byId = new Map([...items, ...page].map(item => [item[this.options.trackBy], item]));
    return [...byId.values()];
  }
}
