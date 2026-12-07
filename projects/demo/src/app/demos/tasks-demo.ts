import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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
} from '@tontonton/clarity-grid-w-dnd';
import { ContextApi } from '../context-api';
import { generateTasks, Task } from '../task-data';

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

const updated = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

/** The full-page demo: 1,000 test-paper authoring tasks, every feature on. */
@Component({
  selector: 'app-tasks-demo',
  imports: [DataGrid, GridSearch, FilterPills, MemberFilter, RouterLink],
  templateUrl: './tasks-demo.html',
  styleUrl: './tasks-demo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TasksDemo {
  protected readonly tasks = signal(generateTasks(1000));
  protected readonly selected = signal<Task[]>([]);
  protected readonly loading = signal(false);

  /** The settings as saved on the mock server, shown under the grid so you can see what gets saved. */
  private readonly api = inject(ContextApi);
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
  protected readonly pillFilters: GridPillFilter<Task>[] = [
    { field: 'type', label: 'Type', options: Object.keys(TYPE_COLORS), colors: TYPE_COLORS },
    // Tasks with no status get their own pill, last. (`empty: 'Not Started'` would count them as not started.)
    { field: 'status', label: 'Status', options: Object.keys(STATUS_COLORS), colors: STATUS_COLORS, empty: 'No status' },
  ];

  protected readonly columns: GridColumn<Task>[] = [
    { field: 'key', label: 'ID', width: '100px' },
    // Icon, plus a second line with the subject and estimate.
    { field: 'title', icon: tasksIcon, subtext: (_, t) => `${t.subject} · ${t.estimate} h` },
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

  /** Each entry has its own label, icon and function, called with the row's task. */
  protected readonly rowActions: GridRowAction<Task>[] = [
    { label: 'View', icon: eyeIcon, run: t => this.markRead(t) },
    { label: 'Edit', icon: pencilIcon, run: t => alert(`Edit ${t.key}: ${t.title}`) },
    { label: 'Delete', icon: trashIcon, separatorBefore: true, run: t => this.remove(t) },
  ];

  /** Viewing marks the task as read, which clears its tint. */
  private markRead(task: Task): void {
    this.tasks.update(list => list.map(t => (t.id === task.id ? { ...t, isRead: true } : t)));
  }

  private remove(task: Task): void {
    this.tasks.update(list => list.filter(t => t.id !== task.id));
    this.selected.update(list => list.filter(t => t.id !== task.id));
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
        this.tasks.update(list => list.map(t => (ids.has(t.id) ? { ...t, isRead: true } : t)));
      },
    },
    {
      label: 'Delete',
      icon: trashIcon,
      separatorBefore: true,
      run: tasks => {
        const ids = new Set(tasks.map(t => t.id));
        this.tasks.update(list => list.filter(t => !ids.has(t.id)));
        this.selected.set([]);
      },
    },
  ];

  protected readonly taskName = (t: Task) => `${t.key} ${t.title}`;

  /** New (unread) tasks get a green row. Any field works: return a colour, or nothing. */
  protected readonly rowColor = (t: Task): GridRowColor | null => (t.isRead ? null : 'green');

  /** Stands in for a backend call: a short wait, then a fresh list (deleted rows back, all unread again). */
  protected async reload(): Promise<void> {
    this.loading.set(true);
    try {
      const tasks = await new Promise<Task[]>(resolve => setTimeout(() => resolve(generateTasks(1000)), 800));
      this.tasks.set(tasks);
    } finally {
      this.loading.set(false);
    }
  }

  protected columnOrderText(columns: GridColumnState[]): string {
    return columns
      .filter(c => !c.hidden)
      .map(c => c.label)
      .join('  →  ');
  }
}
