import { GridPath, lastKey, valueAt, valuesAt } from './paths';

interface Row {
  id: number;
  status: string;
  data: {
    task: { assignees: { name: string; email: string }[]; dueDate?: string };
    tasks: { owner: string }[];
  };
}

const row: Row = {
  id: 1,
  status: 'done',
  data: {
    task: { assignees: [{ name: 'Ana', email: 'ana@x.com' }, { name: 'Ben', email: 'ben@x.com' }] },
    tasks: [{ owner: 'Cy' }, { owner: 'Di' }],
  },
};

describe('paths', () => {
  it('reads a plain property as is', () => {
    expect(valueAt(row, 'status')).toBe('done');
    expect(valueAt(row, 'data')).toBe(row.data);
  });

  it('follows a dotted path into nested data', () => {
    expect(valuesAt(row, 'data.task.assignees').map(a => (a as { name: string }).name)).toEqual(['Ana', 'Ben']);
  });

  it('steps through arrays along the way', () => {
    expect(valuesAt(row, 'data.tasks.owner')).toEqual(['Cy', 'Di']);
    expect(valuesAt(row, 'data.task.assignees.email')).toEqual(['ana@x.com', 'ben@x.com']);
  });

  it('gives nothing for a missing step, without throwing', () => {
    expect(valueAt(row, 'data.nope.deeper')).toBeUndefined();
    expect(valuesAt(row, 'data.task.dueDate')).toEqual([]);
    expect(valuesAt(null, 'a.b')).toEqual([]);
  });

  it('names a value by its last key', () => {
    expect(lastKey('data.task.dueDate')).toBe('dueDate');
    expect(lastKey('status')).toBe('status');
  });

  it('type-checks paths (compile-time)', () => {
    expectTypeOf<'status' | 'data.task.assignees' | 'data.task.assignees.email' | 'data.tasks.owner'>().toExtend<GridPath<Row>>();
    // No such path, and no going into a string.
    expectTypeOf<'data.task.asignees'>().not.toExtend<GridPath<Row>>();
    expectTypeOf<'status.length'>().not.toExtend<GridPath<Row>>();
    // Rows of no known type: any path.
    expectTypeOf<GridPath<unknown>>().toEqualTypeOf<string>();
  });
});
