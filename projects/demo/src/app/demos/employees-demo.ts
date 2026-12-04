import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { envelopeIcon, eyeIcon, pencilIcon, trashIcon, userIcon } from '@clr/angular/icon';
import {
  DataGrid,
  FilterPills,
  MemberFilter,
  GridSearch,
  GridTagColor,
  GridColumn,
  GridColumnState,
  GridPillFilter,
  GridRowAction,
  GridRowColor,
  mailto,
} from '@tontonton/clarity-grid-w-dnd';
import { Employee, generateEmployees } from '../employee-data';
import { FakeContextApi } from '../fake-backend';

const STATUS_COLORS: Record<string, GridTagColor> = {
  Active: 'green',
  'On leave': 'yellow',
  Inactive: 'gray',
};

const TYPE_COLORS: Record<string, GridTagColor> = {
  'Full-time': 'blue',
  Contractor: 'purple',
};

const updated = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

const salary = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** The full-page demo: 1,000 employees, every feature on. */
@Component({
  selector: 'app-employees-demo',
  imports: [DataGrid, GridSearch, FilterPills, MemberFilter],
  templateUrl: './employees-demo.html',
  styleUrl: './employees-demo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeesDemo {
  protected readonly employees = signal(generateEmployees(1000));
  protected readonly selected = signal<Employee[]>([]);
  protected readonly loading = signal(false);

  /** The fake server's stored settings, shown under the grid so you can see what gets saved. */
  private readonly api = inject(FakeContextApi);
  protected readonly saves = this.api.saves;
  protected readonly serverRecord = computed(() => {
    const record = Object.values(this.api.records())[0];
    if (!record) return '';
    // contextValue is JSON text, as the server stores it; parsed here only to show it readably.
    return JSON.stringify({ ...record, contextValue: JSON.parse(record.contextValue) }, null, 2);
  });

  /**
   * Filter pills above the grid: one group per field. Picks in a group match any of them, groups combine
   * (type AND status), counts follow the other group's picks, and the picks are saved with the grid.
   */
  protected readonly pillFilters: GridPillFilter<Employee>[] = [
    { field: 'type', label: 'Type', options: ['Full-time', 'Contractor'], colors: TYPE_COLORS },
    { field: 'status', label: 'Status', options: Object.keys(STATUS_COLORS), colors: STATUS_COLORS },
  ];

  protected readonly columns: GridColumn<Employee>[] = [
    { field: 'id', label: 'ID', width: '80px' },
    // Icon, plus a second line with the role and department.
    { field: 'name', icon: userIcon, subtext: (_, e) => `${e.role} · ${e.department}` },
    // Opens the mail client with the subject and greeting filled in.
    {
      field: 'email',
      icon: envelopeIcon,
      link: (email, e) => mailto(email, { subject: `Hello ${e.name}`, body: `Hi ${e.name.split(' ')[0]},\n\n` }),
    },
    // An array field: `each` runs for every address, and each result is its own line.
    { field: 'emails', label: 'All emails', icon: envelopeIcon, each: email => ({ text: email, href: mailto(email) }) },
    // Pills; `true` gives each department its own colour.
    { field: 'department', tag: true },
    { field: 'role' },
    { field: 'city' },
    { field: 'country' },
    { field: 'salary', format: value => salary.format(value) },
    // Long name: the header shows the short text, the full name shows on hover and in the column menu.
    { field: 'startDate', label: 'Employment start date', shortLabel: 'Start…' },
    { field: 'status', tag: status => STATUS_COLORS[status] },
    { field: 'type', tag: type => TYPE_COLORS[type] },
    // The data holds a timestamp; only the cell shows it as a date. Searching "jun 2026" still finds it.
    { field: 'updatedAt', label: 'Last updated', format: value => updated.format(value) },
    // An array of people: one line each, name and a mail link.
    { field: 'assignees', label: 'Assigned to', each: p => ({ text: p.name, href: mailto(p.email) }) },
  ];

  /** Each entry has its own label, icon and function, called with the row's employee. */
  protected readonly rowActions: GridRowAction<Employee>[] = [
    { label: 'View', icon: eyeIcon, run: e => this.markRead(e) },
    { label: 'Edit', icon: pencilIcon, run: e => alert(`Edit ${e.name}`) },
    { label: 'Delete', icon: trashIcon, separatorBefore: true, run: e => this.remove(e) },
  ];

  /** Viewing marks the row as read, which clears its tint. */
  private markRead(employee: Employee): void {
    this.employees.update(list => list.map(e => (e.id === employee.id ? { ...e, isRead: true } : e)));
  }

  private remove(employee: Employee): void {
    this.employees.update(list => list.filter(e => e.id !== employee.id));
    this.selected.update(list => list.filter(e => e.id !== employee.id));
  }

  protected readonly employeeName = (e: Employee) => e.name;

  /** New (unread) employees get a green row. Any field works: return a colour, or nothing. */
  protected readonly rowColor = (e: Employee): GridRowColor | null => (e.isRead ? null : 'green');

  /** Stands in for a backend call: a short wait, then a fresh list (deleted rows back, all unread again). */
  protected async reload(): Promise<void> {
    this.loading.set(true);
    try {
      const employees = await new Promise<Employee[]>(resolve =>
        setTimeout(() => resolve(generateEmployees(1000)), 800),
      );
      this.employees.set(employees);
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
