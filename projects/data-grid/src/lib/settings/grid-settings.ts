import { computed, effect, signal, untracked } from '@angular/core';
import { DataGridStorageOptions, DataGridStore, SavedGridState } from './grid-storage';
import { GridExtras, sameSettings, SavedSettings } from './saved-settings';
import { SavedViews } from './saved-views';

/** What the grid's inputs say about saving. Read again every time: they can change while the grid is on screen. */
export interface GridSettingsOptions {
  /** The app-wide options: key prefix and store. */
  storage: DataGridStorageOptions | null;
  storageKey: () => string | undefined;
  saveMode: () => 'auto' | 'manual';
  saveAs: () => boolean;
  /** Parts the grid doesn't use now (a feature turned off): neither restored, saved nor counted as a change. */
  unused: () => readonly (keyof SavedGridState)[];
  /** Whether a pinned row is known not to exist any more: its pin isn't saved, nor counted as a change. */
  isGone: (pin: string | number) => boolean;
}

/** The grid, as its settings see it. */
export interface SettingsScreen {
  /** The settings on screen now. */
  current(): SavedGridState;
  /**
   * What `current()` would give after `show(state)`, without showing it: e.g. with the columns added since
   * `state` was saved. Nothing in `state` gives the grid's defaults. The app's `extra` and `pinned` can be left out.
   */
  asShown(state: SavedGridState): SavedGridState;
  /** Puts settings on screen. `extra` and `pinned` are always the ones to show, the app's starting values included. */
  show(state: SavedGridState): void;
  /** Settings were just stored without the pins of rows that are gone: takes those off the screen too. */
  dropGonePins(): void;
}

/** The app's own values: what the grid starts with where nothing is saved. */
type AppValues = Pick<GridExtras, 'extra' | 'pinned'>;

/** An untouched grid's settings, to ask the screen for its defaults. */
const NOTHING: SavedGridState = { version: 1 };

/**
 * One grid's settings from start to finish: which entry they're in (the plain one, or the view in use), what
 * counts as a change, when changes are stored, and when stored settings come back on screen.
 *
 * Call `start()` once, when the inputs are set, and `changed()` after anything the user or the app changed. When
 * the entry changes under it (another `storageKey`, prefix or `saveAs`), it shows that entry's settings by itself;
 * until then nothing is stored, so one entry's settings never end up in another. Showing settings never stores
 * anything.
 *
 * Needs an injection context (it has an effect).
 */
export class GridSettings {
  private readonly key = computed(() => {
    const key = this.options.storageKey();
    if (!key) return undefined;
    const prefix = this.options.storage?.prefix;
    return (typeof prefix === 'function' ? prefix() : (prefix ?? '')) + key;
  });
  private readonly plain = new SavedSettings(
    () => this.key(),
    () => this.store(),
  );
  private readonly views = new SavedViews(
    () => this.key(),
    () => this.store(),
    this.plain,
  );

  /** Whether the settings are saved under names. */
  readonly viewsOn = computed(() => this.options.saveAs() && !!this.key());
  /** Whether the user saves with a button, rather than the grid on every change. Views always do. */
  readonly savedByButton = computed(() => !!this.key() && (this.viewsOn() || this.options.saveMode() === 'manual'));
  /** With `savedByButton`: whether the settings differ from the stored ones. */
  readonly unsavedChanges = signal(false);
  /** The views' names, in the order they were made (Default left out). */
  readonly viewNames = this.views.names;
  /** The view in use, or `null` for Default. */
  readonly activeView = this.views.active;
  /** Whether saving needs a new name first (`saveViewAs`): Default can't be saved into. */
  readonly needsName = computed(() => this.viewsOn() && this.activeView() === null);

  /** Which entry should be on screen: e.g. `'views orders-grid'`. Changes with the key, prefix or `saveAs`. */
  private readonly entry = computed(() => `${this.viewsOn() ? 'views' : 'plain'} ${this.key() ?? ''}`);
  /** Which entry is on screen. Nothing before `start()`. */
  private entryShown?: string;
  private appStart: AppValues = { extra: undefined, pinned: [] };

  constructor(
    private readonly options: GridSettingsOptions,
    private readonly screen: SettingsScreen,
  ) {
    // The key, prefix or `saveAs` changed while on screen: show what that entry holds.
    effect(() => {
      const entry = this.entry();
      const started = this.entryShown !== undefined;
      if (started && this.entryShown !== entry) untracked(() => this.discard());
    });
  }

  /** Takes the app's starting values, and gives the settings to start with. The grid puts these on screen itself. */
  start(appStart: AppValues): SavedGridState {
    this.appStart = appStart;
    this.entryShown = this.entry();
    return this.stored();
  }

  /** The stored settings, completed with the app's starting values. Also right before `start()`, for the columns. */
  stored(): SavedGridState {
    return this.completed(this.used(this.read() ?? NOTHING));
  }

  /** After any change: stores it, or with `savedByButton` only notes whether there's something to save. */
  changed(): void {
    if (!this.inStep()) return;
    const current = this.current();
    const changed = !!this.key() && !this.isStored(current);
    if (this.savedByButton()) {
      this.unsavedChanges.set(changed);
    } else {
      if (changed) this.write(current);
      this.unsavedChanges.set(false);
    }
  }

  /** Stores the settings now: into the view in use, or the plain entry. Nothing while `needsName()`. */
  save(): void {
    if (!this.inStep() || this.needsName()) return;
    const current = this.current();
    if (this.viewsOn() || !this.isStored(current)) this.write(current);
    this.unsavedChanges.set(false);
  }

  /** Back to the stored settings; where there are none, to the grid's defaults and the app's starting values. */
  discard(): void {
    this.entryShown = this.entry();
    this.screen.show(this.stored());
    this.unsavedChanges.set(false);
  }

  /** Whether the user changed any of the grid's own settings (the app's `extra` and the pins don't count). */
  customised(): boolean {
    const own = (state: SavedGridState) => ({ ...this.used(state), extra: undefined, pinned: undefined });
    return !sameSettings(own(this.screen.current()), own(this.screen.asShown(NOTHING)));
  }

  /** Saves the settings as a new view, and uses it from now on. Nothing if the name can't be used. */
  saveViewAs(name: string): void {
    if (!this.inStep() || this.viewNameError(name)) return;
    this.views.saveAs(name, this.toStore(this.current()));
    this.screen.dropGonePins();
    this.unsavedChanges.set(false);
  }

  /** Puts another view on screen (`null`: Default). Unsaved changes are gone. */
  pickView(name: string | null): void {
    this.views.select(name);
    this.discard();
  }

  renameView(from: string, to: string): void {
    this.views.rename(from, to);
  }

  /** Deletes a view. If it's the one in use, Default comes on screen; otherwise the screen stays as it is. */
  deleteView(name: string): void {
    const inUse = this.activeView() === name;
    this.views.remove(name);
    if (inUse) this.discard();
  }

  /** Why a view can't have this name, or `null` if it can. `renaming`: the view's own name, which it may keep. */
  viewNameError(name: string, renaming?: string): string | null {
    return this.views.nameError(name, renaming);
  }

  /** Whether what's on screen belongs to the entry in use: not just after the key changed, or before `start()`. */
  private inStep(): boolean {
    return this.entryShown === this.entry();
  }

  private current(): SavedGridState {
    return this.withoutGonePins(this.used(this.screen.current()));
  }

  private read(): SavedGridState | null {
    return this.viewsOn() ? this.views.read() : this.plain.read();
  }

  /**
   * Whether `current` means the same as what's stored: as the entry says, or as it looks here (the app may have
   * added columns since, or turned a sort off). With nothing stored, as an untouched grid.
   */
  private isStored(current: SavedGridState): boolean {
    const stored = this.read();
    if (!stored) return this.isDefault(current);
    const asStored = this.withoutGonePins(this.used(this.completed(stored)));
    return sameSettings(current, asStored) || sameSettings(current, this.shown(stored));
  }

  private isDefault(current: SavedGridState): boolean {
    return sameSettings(current, this.shown(NOTHING));
  }

  /** How `state` looks on this grid. */
  private shown(state: SavedGridState): SavedGridState {
    const { extra, pinned } = this.completed(state);
    return this.withoutGonePins(this.used({ ...this.screen.asShown(this.used(state)), extra, pinned }));
  }

  private write(current: SavedGridState): void {
    if (this.viewsOn()) this.views.save(this.toStore(current));
    else this.plain.write(this.isDefault(current) ? null : this.toStore(current));
    this.screen.dropGonePins();
  }

  /** `state`, with the app's starting values where it has none of its own. */
  private completed(state: SavedGridState): SavedGridState {
    return {
      ...state,
      extra: state.extra === undefined ? this.appStart.extra : state.extra,
      pinned: state.pinned ?? this.appStart.pinned,
    };
  }

  /**
   * Emptied values are normally left out, but a missing one stands for the app's starting value: where the app
   * has one, "none" is written out.
   */
  private toStore(current: SavedGridState): SavedGridState {
    const state = { ...current };
    if (state.extra === undefined && this.appStart.extra !== undefined) state.extra = null;
    if (!state.pinned && this.appStart.pinned.length) state.pinned = [];
    return this.used(state);
  }

  /**
   * `state` without the pins of rows that are gone. Both sides of every comparison go through this: a deleted
   * row alone is no change, and its pin leaves the store with the next real one.
   */
  private withoutGonePins(state: SavedGridState): SavedGridState {
    if (!state.pinned?.some(pin => this.options.isGone(pin))) return state;
    const pinned = state.pinned.filter(pin => !this.options.isGone(pin));
    return { ...state, pinned: pinned.length ? pinned : undefined };
  }

  /** `state` without the parts the grid doesn't use now. */
  private used(state: SavedGridState): SavedGridState {
    const unused: readonly string[] = this.options.unused();
    if (!unused.length) return state;
    const kept = Object.entries(state).filter(([part]) => !unused.includes(part));
    return { ...Object.fromEntries(kept), version: 1 };
  }

  private store(): DataGridStore | null {
    if (this.options.storage?.storage) return this.options.storage.storage;
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null; // Reading localStorage itself throws in some sandboxed frames.
    }
  }
}
