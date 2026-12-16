import { computed, signal } from '@angular/core';
import { DataGridStore, parseSavedState, SavedGridState } from './grid-storage';
import { sameSettings, SavedSettings } from './saved-settings';

/** Settings the user saved under a name (`saveAs`). */
export interface SavedView {
  name: string;
  settings: SavedGridState;
}

/** The views entry as stored: the views in the order they were made, and the one in use (`null`: Default). */
interface SavedViewsEntry {
  version: 1;
  active: string | null;
  views: SavedView[];
}

/** The app's own settings, always first in the list: can't be saved into, renamed or deleted. */
export const DEFAULT_VIEW = 'Default';
/** What settings saved before `saveAs` was switched on appear as. */
export const FIRST_VIEW = 'My settings';
export const VIEW_NAME_MAX = 60;

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * One grid's named settings ("views"), in an entry of their own next to its plain one (`<key>-views`), so
 * switching `saveAs` off gives the plain settings back as they were. Plain settings saved before the first
 * view show as a view called "My settings"; nothing is written until the user does something.
 *
 * Every change reads the entry again first, so views made in another tab aren't lost.
 */
export class SavedViews {
  /** Bumped after each write: the store itself isn't a signal. */
  private readonly writes = signal(0);
  private readonly entry = computed(() => {
    this.writes();
    return this.stored();
  });

  /** The views' names, in the order they were made (Default left out). */
  readonly names = computed(() => this.entry().views.map(v => v.name));
  /** The view in use, or `null` for Default. */
  readonly active = computed(() => this.entry().active);

  constructor(
    private readonly key: () => string | undefined,
    private readonly store: () => DataGridStore | null,
    private readonly plain: SavedSettings,
    private readonly usable: (state: SavedGridState) => SavedGridState = state => state,
  ) {}

  /** The settings of the view in use; `null` for Default. */
  read(): SavedGridState | null {
    const { active, views } = this.entry();
    const view = views.find(v => v.name === active);
    return view ? this.usable(view.settings) : null;
  }

  /** Whether `current` differs from the view in use (`defaults` for Default). */
  changed(current: SavedGridState, defaults: SavedGridState): boolean {
    return !sameSettings(current, this.read() ?? defaults);
  }

  /** Why `name` can't be used, or `null` if it can. `renaming`: the view's own name, which it may keep. */
  nameError(name: string, renaming?: string): string | null {
    const wanted = name.trim();
    if (!wanted) return 'Enter a name.';
    if (wanted.length > VIEW_NAME_MAX) return `Use at most ${VIEW_NAME_MAX} characters.`;
    const taken = [DEFAULT_VIEW, ...this.stored().views.map(v => v.name)].filter(n => n !== renaming);
    return taken.some(n => sameName(n, wanted)) ? `“${wanted}” already exists. Choose another name.` : null;
  }

  /** Saves into the view in use. Nothing on Default: that needs a name (`saveAs`). */
  save(settings: SavedGridState): void {
    const active = this.active();
    if (active === null) return;
    this.update(entry => {
      const exists = entry.views.some(v => v.name === active);
      return {
        ...entry,
        active,
        // Deleted in another tab meanwhile: saving brings it back.
        views: exists
          ? entry.views.map(v => (v.name === active ? { ...v, settings } : v))
          : [...entry.views, { name: active, settings }],
      };
    });
  }

  /** Saves under a new name and uses that view from now on. Nothing if the name can't be used. */
  saveAs(name: string, settings: SavedGridState): void {
    if (this.nameError(name)) return;
    const view = { name: name.trim(), settings };
    this.update(entry => ({ ...entry, active: view.name, views: [...entry.views, view] }));
  }

  /** Uses another view (`null`: Default), also after a reload. */
  select(name: string | null): void {
    this.update(entry => ({ ...entry, active: name }));
  }

  rename(from: string, to: string): void {
    if (this.nameError(to, from)) return;
    const name = to.trim();
    this.update(entry => ({
      ...entry,
      active: entry.active === from ? name : entry.active,
      views: entry.views.map(v => (v.name === from ? { ...v, name } : v)),
    }));
  }

  /** Deletes a view; if it's the one in use, Default is used instead. */
  remove(name: string): void {
    this.update(entry => ({
      ...entry,
      active: entry.active === name ? null : entry.active,
      views: entry.views.filter(v => v.name !== name),
    }));
  }

  private update(change: (entry: SavedViewsEntry) => SavedViewsEntry): void {
    const key = this.key();
    if (!key) return;
    // The view in use is this grid's own: another tab may have picked another one.
    const entry = change({ ...this.stored(), active: this.active() });
    try {
      this.store()?.setItem(`${key}-views`, JSON.stringify(entry));
    } catch {
      // Storage can be unavailable (private mode) or full; the views just won't persist.
    }
    this.writes.update(n => n + 1);
    // Read it back now: later, another tab may have written its own view in use.
    this.entry();
  }

  private stored(): SavedViewsEntry {
    const key = this.key();
    const entry = key ? this.parse(key) : null;
    if (entry) return entry;
    const settings = this.plain.read();
    return settings
      ? { version: 1, active: FIRST_VIEW, views: [{ name: FIRST_VIEW, settings }] }
      : { version: 1, active: null, views: [] };
  }

  /** The stored entry, keeping only well-formed views (it can be edited by hand), or `null` without one. */
  private parse(key: string): SavedViewsEntry | null {
    let raw: unknown;
    try {
      raw = JSON.parse(this.store()?.getItem(`${key}-views`) ?? 'null');
    } catch {
      return null;
    }
    if (!raw || typeof raw !== 'object') return null;
    const { active, views } = raw as { active?: unknown; views?: unknown };
    if (!Array.isArray(views)) return null;
    const kept: SavedView[] = [];
    for (const view of views as ({ name?: unknown; settings?: unknown } | null)[]) {
      const settings = parseSavedState(view?.settings);
      const name = view?.name;
      if (typeof name === 'string' && name && settings && !kept.some(v => v.name === name)) kept.push({ name, settings });
    }
    const inUse = kept.find(v => v.name === active);
    return { version: 1, active: inUse?.name ?? null, views: kept };
  }
}
