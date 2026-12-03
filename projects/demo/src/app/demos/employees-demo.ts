import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { envelopeIcon, userIcon } from '@clr/angular/icon';
import {
  DataGrid,
  GridTagColor,
  GridColumn,
  GridColumnState,
  GridRowAction,
  GridRowActionEvent,
  mailto,
} from '@tontonton/clarity-grid-w-dnd';
import { Employee, generateEmployees } from '../employee-data';

const STATUS_COLORS: Record<string, GridTagColor> = {
  Active: 'green',
  'On leave': 'yellow',
  Inactive: 'gray',
};

const salary = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** The full-page demo: 1,000 employees, every feature on. */
@Component({
  selector: 'app-employees-demo',
  imports: [DataGrid],
  templateUrl: './employees-demo.html',
  styleUrl: './employees-demo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeesDemo {
  protected readonly employees = signal(generateEmployees(1000));
  protected readonly selected = signal<Employee[]>([]);
  protected readonly lastAction = signal('');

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
  ];

  protected readonly rowActions: GridRowAction[] = [
    { id: 'view', label: 'View' },
    { id: 'edit', label: 'Edit' },
    { id: 'delete', label: 'Delete', separatorBefore: true },
  ];

  protected readonly employeeName = (e: Employee) => e.name;

  protected onRowAction({ action, item }: GridRowActionEvent<Employee>): void {
    if (action === 'delete') {
      this.employees.update(list => list.filter(e => e.id !== item.id));
      this.selected.update(list => list.filter(e => e.id !== item.id));
      this.lastAction.set(`Deleted ${item.name} (#${item.id})`);
    } else {
      this.lastAction.set(`${action === 'view' ? 'View' : 'Edit'} ${item.name} (#${item.id})`);
    }
  }

  protected columnOrderText(columns: GridColumnState[]): string {
    return columns
      .filter(c => !c.hidden)
      .map(c => c.label)
      .join('  →  ');
  }
}
