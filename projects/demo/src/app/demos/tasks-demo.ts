import { LiveAnnouncer } from '@angular/cdk/a11y';
import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { eyeIcon, pencilIcon, tasksIcon, trashIcon, userIcon } from '@clr/angular/icon';
import {
  DataGrid,
  FilterPills,
  GridBulkAction,
  GridColumn,
  GridColumnState,
  GridPillFilter,
  GridRowAction,
  GridRowColor,
  GridSearch,
  GridTagColor,
  mailto,
  MemberFilter,
  pagedItems,
} from '@tontonton/clarity-grid-w-dnd';
import { ContextApi } from '../context-api';
import { Task } from '../task-data';

const TYPE_COLORS: Record<string, GridTagColor> = {
  'test-element': 'teal',
  'test-instance': 'purple',
};

const STATUS_COLORS: Record<string, GridTagColor> = {
  Completed: 'green',
  'In Progress': 'blue',
  'Not Started': 'gray',
};

const PRIORITY_COLORS: Record<string, GridTagColor> = {
  High: 'red',
  Medium: 'orange',
  Low: 'gray',
};

/** Grid features the demo lets you switch on and off. Kept in this browser (localStorage), not on the server. */
const FEATURES = [
  // Grid
  { key: 'columnMenu', label: 'Cog menu', group: 'Grid' },
  { key: 'resizableColumns', label: 'Column resizing', group: 'Grid' },
  { key: 'fontSizeControl', label: 'Font size slider', group: 'Grid', needs: 'columnMenu' },
  { key: 'verticalBorders', label: 'Vertical cell borders', group: 'Grid' },
  { key: 'sortable', label: 'Sorting', group: 'Grid' },
  { key: 'filterable', label: 'Header filters', group: 'Grid' },
  { key: 'hideable', label: 'Hiding columns', group: 'Grid', needs: 'columnMenu' },
  { key: 'refreshButton', label: 'Refresh button', group: 'Grid' },
  { key: 'savedSettings', label: 'Saved settings', group: 'Grid' },
  { key: 'manualSave', label: 'Manual save (Save / Discard)', group: 'Grid', needs: 'savedSettings' },
  { key: 'saveAs', label: 'Save as (named views)', group: 'Grid', needs: 'savedSettings' },
  // Off: no rows at all, to see the grid's empty state ("Nothing to show yet.").
  { key: 'data', label: 'Data (off: no rows)', group: 'Rows' },
  { key: 'loadButtons', label: 'Load more / Load all buttons', group: 'Rows' },
  { key: 'loadAll', label: 'Always load all tasks', group: 'Rows' },
  { key: 'loadAtOnce', label: 'Load all tasks in one request', group: 'Rows' },
  { key: 'rowActions', label: 'Row actions', group: 'Rows' },
  { key: 'compactRowActions', label: 'Compact row actions (⋯)', group: 'Rows', needs: 'rowActions' },
  { key: 'rowContextMenu', label: 'Right-click row menu', group: 'Rows', needs: 'rowActions' },
  { key: 'pinnable', label: 'Pin rows to the top', group: 'Rows' },
  { key: 'scrollTopButton', label: 'Back to top button', group: 'Rows' },
  { key: 'rowColor', label: 'Row tints (unread tasks)', group: 'Rows' },
  { key: 'selection', label: 'Row selection', group: 'Rows' },
  { key: 'bulkActions', label: 'Bulk actions', group: 'Rows', needs: 'selection' },
  { key: 'showAllOption', label: '"All" page size', group: 'Rows' },
  { key: 'virtualScroll', label: 'Virtual scrolling (no pages)', group: 'Rows' },
  // Toolbar
  { key: 'search', label: 'Search', group: 'Toolbar' },
  { key: 'datePicker', label: 'Search date picker', group: 'Toolbar', needs: 'search' },
  { key: 'typePills', label: 'Type pills', group: 'Toolbar' },
  { key: 'statusPills', label: 'Status pills', group: 'Toolbar' },
  { key: 'memberFilter', label: 'Team member filter', group: 'Toolbar' },
] as const;

type FeatureKey = (typeof FEATURES)[number]['key'];
type DemoFeatures = Record<FeatureKey, boolean>;

const FEATURES_KEY = 'demo-tasks-features';
// Off by default: virtual scrolling (the Virtual scrolling tab shows it), pinning (it adds a first column, and the
// browser tests read cells by position), Save as (the browser tests' Save has no views) and loading all tasks (they
// count on the first 1,000).
const DEFAULT_OFF: readonly FeatureKey[] = ['virtualScroll', 'pinnable', 'saveAs', 'loadAll', 'loadAtOnce'];
const DEFAULT_FEATURES = Object.fromEntries(FEATURES.map(f => [f.key, !DEFAULT_OFF.includes(f.key)])) as DemoFeatures;
const FEATURE_GROUPS = ['Grid', 'Rows', 'Toolbar'].map(name => ({
  name,
  features: FEATURES.filter(f => f.group === name),
}));

function readFeatures(): DemoFeatures {
  const features = { ...DEFAULT_FEATURES };
  try {
    const stored = JSON.parse(localStorage.getItem(FEATURES_KEY) ?? 'null') as Partial<DemoFeatures> | null;
    for (const { key } of FEATURES) {
      const value = stored?.[key];
      if (typeof value === 'boolean') features[key] = value;
    }
  } catch {
    // Unreadable: the defaults.
  }
  return features;
}

const updated = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

const COLUMNS: GridColumn<Task>[] = [
  { field: 'key', label: 'ID', width: '100px' },
  // Icon, plus a second line with the subject and estimate. Unread tasks say so there in words: their green
  // tint alone would tell only by colour (WCAG 1.4.1).
  { field: 'title', icon: tasksIcon, subtext: (_, t) => `${t.isRead ? '' : 'Unread · '}${t.subject} · ${t.estimate} h` },
  { field: 'type', tag: type => TYPE_COLORS[type] },
  // The same text in the cell for tasks with no status: a grey pill.
  { field: 'status', tag: status => STATUS_COLORS[status], empty: 'No status' },
  { field: 'priority', tag: priority => PRIORITY_COLORS[priority] },
  // Pills; `true` gives each subject its own colour.
  { field: 'subject', tag: true },
  // An object value: the link shows the author's name and opens an email about the task.
  {
    field: 'owner',
    label: 'Author',
    icon: userIcon,
    link: (owner, t) => [{ text: owner.name, href: mailto(owner.email, { subject: `${t.key}: ${t.title}` }) }],
  },
  // An array of people: one line each, name and a mail link. The "Team member" filter searches this field.
  { field: 'assignees', label: 'Assigned to', each: p => ({ text: p.name, href: mailto(p.email) }) },
  // An array of plain strings, one line each.
  { field: 'labels', each: label => label },
  // An ISO date string, shown as is. Searching "jun 2026" finds it.
  { field: 'dueDate', label: 'Due date' },
  // The data holds a timestamp; only the cell shows it as a date. Searching "jun 2026" still finds it.
  { field: 'updatedAt', label: 'Last updated', format: value => updated.format(value) },
  // Long name: the header shows the short text, the full name shows on hover and in the column menu.
  { field: 'estimate', label: 'Estimated effort (hours)', shortLabel: 'Est. (h)' },
];

/** One page of tasks from the mock server (server/mock-api.mjs), or all of them with an endless page. */
async function fetchTasks(page: number, pageSize: number): Promise<Task[]> {
  const response = await fetch(pageSize === Infinity ? '/api/tasks' : `/api/tasks?page=${page}&pageSize=${pageSize}`);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return (await response.json()) as Task[];
}

/** The full-page demo: test-paper authoring tasks, features switched on and off above the grid. */
@Component({
  selector: 'app-tasks-demo',
  imports: [DataGrid, GridSearch, FilterPills, MemberFilter, RouterLink],
  templateUrl: './tasks-demo.html',
  styleUrl: './tasks-demo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TasksDemo {
  /** The grid's rows: none while the Data feature is off. */
  protected readonly shownTasks = computed(() => (this.isOn('data') ? this.tasks.items() : []));
  protected readonly selected = signal<Task[]>([]);

  /** The feature switches above the grid, saved in this browser. */
  protected readonly features = signal(readFeatures());
  /**
   * The tasks, 1,000 per request: the first page, then the rest with the buttons under the table or, with "Always load
   * all tasks", by itself. Refresh brings deleted tasks back, and all are unread again: the server isn't told.
   */
  protected readonly tasks = pagedItems<Task>({
    load: fetchTasks,
    pageSize: () => (this.isOn('loadAtOnce') ? Infinity : 1000),
    trackBy: 'id',
    background: () => this.isOn('loadAll'),
    cacheKey: 'tasks',
  });
  /** For the strip under the table. None with everything in one request, unless that failed: then to try again. */
  protected readonly loadStrip = computed(() => {
    const needed = !this.isOn('loadAtOnce') || !!this.tasks.error();
    return this.isOn('loadButtons') && needed ? this.tasks : undefined;
  });
  protected readonly featureGroups = FEATURE_GROUPS;
  protected readonly featuresOn = computed(() => FEATURES.filter(f => this.isOn(f.key)).length);
  protected readonly featureCount = FEATURES.length;
  /** The grid, for the column order under it (it's re-created when virtual scrolling is switched). */
  protected readonly grid = viewChild<DataGrid<Task>>(DataGrid);

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(FEATURES_KEY, JSON.stringify(this.features()));
      } catch {
        // Storage unavailable: the switches still work, just not after a reload.
      }
    });
  }

  protected setFeature(key: FeatureKey, on: boolean): void {
    this.features.update(features => ({ ...features, [key]: on }));
    if (key === 'selection' && !on) this.selected.set([]);
  }

  /** Switched on, and so is the feature it works inside (bulk actions need selection, and so on). */
  protected isOn(key: FeatureKey): boolean {
    const feature = FEATURES.find(f => f.key === key);
    const needs = feature && 'needs' in feature ? feature.needs : undefined;
    return this.features()[key] && (!needs || this.isOn(needs));
  }

  protected needsOff(feature: (typeof FEATURES)[number]): boolean {
    return 'needs' in feature && !this.isOn(feature.needs);
  }

  protected resetFeatures(): void {
    this.features.set({ ...DEFAULT_FEATURES });
  }

  /** The columns, with sorting, header filters and hiding switched as the features say. */
  protected readonly columns = computed<GridColumn<Task>[]>(() => {
    const sortable = this.isOn('sortable');
    const filterable = this.isOn('filterable');
    const hideable = this.isOn('hideable');
    return COLUMNS.map(column => ({ ...column, sortable, filterable, hideable }));
  });

  /** The settings as saved on the mock server, shown under the grid so you can see what gets saved. */
  private readonly api = inject(ContextApi);
  /** Says what a delete did: the row just disappears, which a screen reader doesn't tell. */
  private readonly announcer = inject(LiveAnnouncer);
  protected readonly saves = this.api.saves;
  protected readonly serverRecord = computed(() => {
    // This page's context (app.routes.ts); the Examples page has its own.
    const record = this.api.records()['taskScreen'];
    if (!record) return '';
    // contextValue is JSON text, as the server stores it; parsed here only to show it readably.
    return JSON.stringify({ ...record, contextValue: JSON.parse(record.contextValue) as unknown }, null, 2);
  });

  /**
   * Filter pills above the grid: one group per field. Picks in a group match any of them, groups combine
   * (type AND status), counts follow the other group's picks, and the picks are saved with the grid.
   */
  protected readonly pillFilters = computed<GridPillFilter<Task>[]>(() => [
    ...(this.isOn('typePills')
      ? [{ field: 'type', label: 'Type', options: Object.keys(TYPE_COLORS), colors: TYPE_COLORS } as const]
      : []),
    // Tasks with no status get their own pill, last. (`empty: 'Not Started'` would count them as not started.)
    ...(this.isOn('statusPills')
      ? [
          {
            field: 'status',
            label: 'Status',
            options: Object.keys(STATUS_COLORS),
            colors: STATUS_COLORS,
            empty: 'No status',
          } as const,
        ]
      : []),
  ]);


  /** Each entry has its own label, icon and function, called with the row's task. */
  protected readonly rowActions: GridRowAction<Task>[] = [
    { label: 'View', icon: eyeIcon, run: t => this.markRead(t) },
    { label: 'Edit', icon: pencilIcon, run: t => alert(`Edit ${t.key}: ${t.title}`) },
    { label: 'Delete', icon: trashIcon, separatorBefore: true, run: t => this.remove(t) },
  ];

  /** Viewing marks the task as read, which clears its tint. */
  private markRead(task: Task): void {
    this.tasks.items.update(list => list.map(t => (t.id === task.id ? { ...t, isRead: true } : t)));
  }

  private remove(task: Task): void {
    this.tasks.items.update(list => list.filter(t => t.id !== task.id));
    this.selected.update(list => list.filter(t => t.id !== task.id));
    void this.announcer.announce(`Deleted ${task.key}`);
  }

  /** The toolbar's Bulk actions menu: each entry runs on the selected tasks. */
  protected readonly bulkActions: GridBulkAction<Task>[] = [
    {
      label: 'Mark as read',
      icon: eyeIcon,
      // Nothing to do when they're all read already.
      disabled: tasks => tasks.every(t => t.isRead),
      run: tasks => {
        const ids = new Set(tasks.map(t => t.id));
        this.tasks.items.update(list => list.map(t => (ids.has(t.id) ? { ...t, isRead: true } : t)));
      },
    },
    {
      label: 'Delete',
      icon: trashIcon,
      separatorBefore: true,
      run: tasks => {
        const ids = new Set(tasks.map(t => t.id));
        this.tasks.items.update(list => list.filter(t => !ids.has(t.id)));
        this.selected.set([]);
        void this.announcer.announce(`Deleted ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`);
      },
    },
  ];

  protected readonly taskName = (t: Task) => `${t.key} ${t.title}`;

  /** New (unread) tasks get a green row. Any field works: return a colour, or nothing. */
  protected readonly rowColor = (t: Task): GridRowColor | null => (t.isRead ? null : 'green');

  protected columnOrderText(columns: GridColumnState[]): string {
    return columns
      .filter(c => !c.hidden)
      .map(c => c.label)
      .join('  →  ');
  }
}
