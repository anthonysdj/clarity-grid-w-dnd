import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  DataGrid,
  FilterPills,
  GridColumn,
  GridPillFilter,
  GridSearch,
  GridTagColor,
} from '@tontonton/clarity-grid-w-dnd';
import { generateTasks, Task } from '../task-data';

const STATUS_COLORS: Record<string, GridTagColor> = {
  Completed: 'green',
  'In Progress': 'blue',
  'Not Started': 'gray',
};

/** A short example of `virtualScroll`: 50,000 tasks in one list, only the rows on screen drawn. */
@Component({
  selector: 'app-virtual-demo',
  imports: [DataGrid, GridSearch, FilterPills],
  templateUrl: './virtual-demo.html',
  styleUrl: './virtual-demo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VirtualDemo {
  protected readonly tasks = generateTasks(50_000);

  protected readonly columns: GridColumn<Task>[] = [
    { field: 'key', label: 'ID', width: '100px' },
    { field: 'title', subtext: (_, t) => t.subject },
    { field: 'status', tag: status => STATUS_COLORS[status], empty: 'No status' },
    { field: 'assignees', label: 'Assigned to', each: p => p.name },
    { field: 'dueDate', label: 'Due date' },
    { field: 'estimate', label: 'Est. (h)' },
  ];

  protected readonly pillFilters: GridPillFilter<Task>[] = [
    { field: 'status', label: 'Status', options: Object.keys(STATUS_COLORS), colors: STATUS_COLORS, empty: 'No status' },
  ];
}
