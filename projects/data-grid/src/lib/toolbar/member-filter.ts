import { A11yModule } from '@angular/cdk/a11y';
import { ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { angleIcon, ClarityIcons, ClrIcon, userIcon, windowCloseIcon } from '@clr/angular/icon';
import { DataGrid } from './data-grid';
import { DataGridToolbar } from './toolbar';

ClarityIcons.addIcons(angleIcon, userIcon, windowCloseIcon);

/** A person rows can be assigned to. */
export interface GridMember {
  /** What identifies them; picks are saved by id. Often the email. */
  id: string;
  name: string;
  email?: string;
}

/** A member as found in a row, before it's matched to the member list. */
interface FoundMember {
  id: string;
  name: string;
  email?: string;
}

interface MemberView extends GridMember {
  initials: string;
  count: number;
  picked: boolean;
}

/**
 * The values at `path` in a row: `'assignees'`, or nested, `'team.members'`. Arrays are searched at
 * every step (and nested arrays flattened), so `[{ user: {...} }, ...]` with `'assignees.user'` works.
 */
function valuesAt(item: unknown, path: string): unknown[] {
  let values: unknown[] = [item];
  for (const key of path.split('.')) {
    values = values
      .flatMap(v => (Array.isArray(v) ? v.flat(Infinity) : [v]))
      .map(v => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>)[key] : undefined));
  }
  return values.flatMap(v => (Array.isArray(v) ? v.flat(Infinity) : [v])).filter(v => v !== null && v !== undefined && v !== '');
}

/**
 * The default reading of a row value as a member: a string is a name or an email; an object gives its
 * `id`/`email`/`username`/`name` (and `displayName`, `fullName`).
 */
function defaultToMember(value: unknown): FoundMember | null {
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value).trim();
    if (!text) return null;
    return { id: text, name: text, email: text.includes('@') ? text : undefined };
  }
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    const text = (key: string) => (typeof o[key] === 'string' || typeof o[key] === 'number' ? String(o[key]) : undefined);
    const email = text('email') ?? text('mail');
    const name = text('name') ?? text('displayName') ?? text('fullName') ?? text('username') ?? email;
    const id = text('id') ?? email ?? text('username') ?? name;
    return id && name ? { id, name, email } : null;
  }
  return null;
}

function initialsOf(name: string): string {
  const words = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase() || '?';
}

const norm = (text: string | undefined) => text?.trim().toLowerCase() ?? '';

/**
 * A "Team member" filter for the grid's toolbar: a button that opens a searchable list of people, each
 * with the number of rows they're on. Picking one or more shows the rows that include any of them in
 * the given fields (plain values, arrays, or objects such as `{ name, email }`). The picks are saved
 * with the grid's settings (`storageKey`), and it combines with `<dg-filter-pills>`.
 *
 * ```html
 * <dg-data-grid [items]="tests()" [columns]="columns" storageKey="tests-grid">
 *   <dg-member-filter [fields]="['assignees', 'reviewer']" />
 * </dg-data-grid>
 * ```
 */
@Component({
  selector: 'dg-member-filter',
  hostDirectives: [DataGridToolbar],
  imports: [A11yModule, ClrIcon, OverlayModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="dg-member-trigger"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      aria-haspopup="dialog"
      [attr.aria-expanded]="open()"
      [attr.aria-pressed]="picked().length > 0"
      (click)="toggleOpen()"
    >
      <cds-icon shape="user" size="14" aria-hidden="true"></cds-icon>
      <span>{{ label() }}</span>
      @if (summary(); as summary) {
        <span class="dg-member-summary">{{ summary }}</span>
      }
      <cds-icon shape="angle" direction="down" size="12" aria-hidden="true"></cds-icon>
    </button>
    @if (picked().length) {
      <button
        type="button"
        class="dg-member-clear"
        [attr.aria-label]="'Clear ' + label()"
        [title]="'Clear ' + label()"
        (click)="clear()"
      >
        <cds-icon shape="window-close" size="14" aria-hidden="true"></cds-icon>
      </button>
    }

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      (backdropClick)="open.set(false)"
      (overlayKeydown)="$event.key === 'Escape' && open.set(false)"
      (detach)="open.set(false)"
    >
      <div
        class="dg-column-menu dg-member-menu"
        [attr.cds-theme]="theme()"
        role="dialog"
        [attr.aria-label]="label()"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
      >
        <!-- The picks, in a panel of their own: the list below keeps its order and just checks them. -->
        @if (pickedMembers().length) {
          <div class="dg-member-selected" role="group" [attr.aria-label]="'Selected (' + pickedMembers().length + ')'">
            <div class="dg-member-selected-header">
              <span aria-hidden="true">Selected ({{ pickedMembers().length }})</span>
              <button type="button" class="btn btn-sm btn-link" (click)="clear(); search.focus()">Clear</button>
            </div>
            <ul class="dg-member-chips">
              @for (member of pickedMembers(); track member.id) {
                <li class="dg-member-chip">
                  <span class="dg-member-avatar" aria-hidden="true">{{ member.initials }}</span>
                  <span class="dg-member-chip-name" [title]="member.email ?? member.name">{{ member.name }}</span>
                  <button
                    type="button"
                    class="dg-member-chip-remove"
                    [attr.aria-label]="'Remove ' + member.name"
                    (click)="toggle(member.id); search.focus()"
                  >
                    <cds-icon shape="window-close" size="12" aria-hidden="true"></cds-icon>
                  </button>
                </li>
              }
            </ul>
          </div>
        }
        <div class="dg-member-search">
          <input
            #search
            type="search"
            cdkFocusInitial
            [placeholder]="searchPlaceholder()"
            [attr.aria-label]="searchPlaceholder()"
            [value]="query()"
            (input)="query.set(search.value)"
          />
        </div>
        <ul class="dg-member-list" [attr.aria-label]="label()">
          @for (member of visibleMembers(); track member.id) {
            <li>
              <label class="dg-member-option">
                <input type="checkbox" [checked]="member.picked" (change)="toggle(member.id)" />
                <span class="dg-member-avatar" aria-hidden="true">{{ member.initials }}</span>
                <span class="dg-member-text">
                  <span class="dg-member-name">{{ member.name }}</span>
                  @if (member.email && member.email !== member.name) {
                    <span class="dg-member-email">{{ member.email }}</span>
                  }
                </span>
                <span class="dg-member-count" [attr.aria-label]="member.count + ' rows'">{{ member.count }}</span>
              </label>
            </li>
          } @empty {
            <li class="dg-member-empty">{{ emptyText() }}</li>
          }
        </ul>
      </div>
    </ng-template>
  `,
})
export class MemberFilter implements OnInit {
  private readonly grid = inject(DataGrid) as DataGrid<unknown>;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Set once the saved picks are taken (ngOnInit): until then, don't overwrite the grid's saved ones. */
  private readonly ready = signal(false);

  /**
   * The row fields holding the people, e.g. `['assignees']` or `['owner', 'reviewers']`. Each can be a
   * plain value (name, email), an object (`{ name, email }`), an array of either, or a dotted path into
   * nested data (`'team.members'`). A row matches if any of them includes a picked person.
   */
  readonly fields = input.required<string[]>();
  /**
   * The people to list, in this order. Without it, everyone found in `fields`, sorted by name. With it,
   * rows are matched to these by id, email or name (any case).
   */
  readonly members = input<GridMember[]>();
  /** Reads a value from the rows as a person, for data the default reading doesn't fit. */
  readonly toMember = input<(value: unknown) => GridMember | null>();
  /** The button's text, also used to name the list. */
  readonly label = input('Team member');
  readonly searchPlaceholder = input('Search by name or email');
  readonly emptyText = input('No team members found');
  /** Several people can be picked at once (rows with any of them match). Default `true`. */
  readonly multiple = input(true);
  /** The picked member ids. Saved with the grid's settings; bind it to read or set the picks. */
  readonly selected = model<string[]>([]);
  /** Where the picks are saved in the grid's settings. Only needs changing for two of these on one grid. */
  readonly key = input('members');

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  ];

  /** Each row's people (member ids), found once per list of rows. */
  private readonly rowMembers = computed(() => {
    const fields = this.fields();
    const read = this.toMember() ?? defaultToMember;
    const resolve = this.resolver();
    const found = new Map<string, FoundMember>();
    const byRow = new Map<unknown, Set<string>>();
    for (const item of this.grid.items()) {
      const ids = new Set<string>();
      for (const field of fields) {
        for (const value of valuesAt(item, field)) {
          const member = read(value);
          if (!member) continue;
          const id = resolve(member);
          ids.add(id);
          if (!found.has(id)) found.set(id, { ...member, id });
        }
      }
      byRow.set(item, ids);
    }
    return { byRow, found };
  });

  /** Maps a member found in a row to an id in `members` (by id, email or name, any case), else its own. */
  private readonly resolver = computed(() => {
    const lookup = new Map<string, string>();
    for (const m of this.members() ?? []) {
      for (const key of [m.id, m.email, m.name]) if (key && !lookup.has(norm(key))) lookup.set(norm(key), m.id);
    }
    return (m: FoundMember) =>
      lookup.get(norm(m.id)) ?? lookup.get(norm(m.email)) ?? lookup.get(norm(m.name)) ?? norm(m.id);
  });

  /** The picks, cleaned: strings only, one for single choice. */
  protected readonly picked = computed(() => {
    const raw: unknown = this.selected();
    const picked = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
    return this.multiple() ? picked : picked.slice(0, 1);
  });

  private readonly rowFilter = computed<((item: unknown) => boolean) | null>(() => {
    const picked = new Set(this.picked());
    if (!picked.size) return null;
    const { byRow } = this.rowMembers();
    return item => [...(byRow.get(item) ?? [])].some(id => picked.has(id));
  });

  /** Everyone to list, with how many rows they're on (after the grid's other toolbar filters). */
  private readonly allMembers = computed<MemberView[]>(() => {
    const { byRow, found } = this.rowMembers();
    const counts = new Map<string, number>();
    for (const item of this.grid.rowsWithout(this.key())) {
      for (const id of byRow.get(item) ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const picked = new Set(this.picked());
    const listed: GridMember[] =
      this.members() ??
      [...found.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    return listed.map(m => ({
      ...m,
      initials: initialsOf(m.name),
      count: counts.get(m.id) ?? 0,
      picked: picked.has(m.id),
    }));
  });

  /** The list filtered by the search text (name or email), in its own order: picking doesn't move anyone. */
  protected readonly visibleMembers = computed(() => {
    const query = norm(this.query());
    return this.allMembers().filter(m => !query || norm(m.name).includes(query) || norm(m.email).includes(query));
  });

  /** The picked people, in the order they were picked, for the Selected panel. */
  protected readonly pickedMembers = computed(() => {
    const byId = new Map(this.allMembers().map(m => [m.id, m]));
    return this.picked().map(
      id => byId.get(id) ?? { id, name: id, initials: initialsOf(id), count: 0, picked: true },
    );
  });

  /** On the button: the one picked name, or the first and how many more. */
  protected readonly summary = computed(() => {
    const picked = this.picked();
    if (!picked.length) return '';
    const names = new Map(this.allMembers().map(m => [m.id, m.name]));
    const first = names.get(picked[0]) ?? picked[0];
    return picked.length === 1 ? first : `${first} +${picked.length - 1}`;
  });

  /** The theme in effect at the grid: the list renders in the overlay, outside it. */
  protected readonly theme = signal<string | null>(null);

  constructor() {
    // Tell the grid which rows to show and what to save.
    effect(() => {
      if (!this.ready()) return;
      const filter = this.rowFilter();
      const picked = this.picked();
      untracked(() => {
        this.grid.setToolbarFilter(this.key(), filter);
        this.grid.setToolbarState(this.key(), picked.length ? picked : undefined);
      });
    });
    // The grid's "Reset all": nothing picked. (Only resets after this filter was created.)
    let resets = this.grid.toolbarResets();
    effect(() => {
      const count = this.grid.toolbarResets();
      if (count === resets) return;
      resets = count;
      untracked(() => {
        this.selected.set([]);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.grid.setToolbarFilter(this.key(), null);
      this.grid.setToolbarState(this.key(), undefined);
      this.grid.toolbarFilterCount.update(n => n - 1);
    });
  }

  ngOnInit(): void {
    // The grid keeps room for its "Showing X of Y" while there are toolbar filters.
    this.grid.toolbarFilterCount.update(n => n + 1);
    // The grid restored its saved settings first (it comes before this in the template): take the saved
    // picks, unless the app set some itself.
    const saved = this.grid.toolbarState()[this.key()];
    if (Array.isArray(saved) && !this.selected().length) {
      this.selected.set(saved.filter((v): v is string => typeof v === 'string'));
    }
    this.ready.set(true);
  }

  protected toggleOpen(): void {
    if (!this.open()) {
      this.theme.set(this.host.nativeElement.closest('[cds-theme]')?.getAttribute('cds-theme') ?? null);
      this.query.set('');
    }
    this.open.set(!this.open());
  }

  protected toggle(id: string): void {
    const picked = this.picked();
    if (picked.includes(id)) this.selected.set(picked.filter(p => p !== id));
    else this.selected.set(this.multiple() ? [...picked, id] : [id]);
  }

  protected clear(): void {
    this.selected.set([]);
  }
}
