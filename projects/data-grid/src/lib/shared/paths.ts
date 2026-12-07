/*
 * Reading row values by path: `'status'`, or a dotted path into nested data such as `'data.task.assignees'`.
 * Used by every toolbar filter, so a path means the same thing in all of them.
 */

/**
 * The value at `path` in a row. Arrays along the way are stepped through: with `tasks: [{ owner }, { owner }]`,
 * `'tasks.owner'` gives both owners as an array. A missing step gives `undefined`, never an error. A path
 * without dots is the plain property, as is.
 */
export function valueAt(item: unknown, path: string): unknown {
  let value = item;
  for (const key of path.split('.')) value = step(value, key);
  return value;
}

/** Every value at `path`, nested arrays flattened, empty values (`null`, `undefined`, `''`) left out. */
export function valuesAt(item: unknown, path: string): unknown[] {
  const value = valueAt(item, path);
  return (Array.isArray(value) ? value.flat(Infinity) : [value]).filter(
    v => v !== null && v !== undefined && v !== '',
  );
}

/** The last key of a path: what the value is called (`'data.task.dueDate'` → `'dueDate'`). */
export function lastKey(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1);
}

function step(value: unknown, key: string): unknown {
  if (Array.isArray(value)) return value.map(entry => step(entry, key));
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined;
}

type Leaf = string | number | boolean | bigint | symbol | null | undefined | Date | ((...args: never[]) => unknown);
/** Depth countdown: each step into an object takes one off, `never` stops. */
type Down = [never, 0, 1, 2, 3, 4];

/**
 * Every path into rows of type `T`, for type-checking the paths you give the toolbar filters:
 * `'status'`, `'data.task.assignees'`. Arrays are stepped through, as `valueAt` does (`'tasks.owner'` for
 * `tasks: { owner: string }[]`). Up to five keys deep. With `T` = `any` or `unknown`, any string.
 *
 * ```ts
 * readonly memberFields: GridPath<Task>[] = ['data.task.assignees'];   // a typo is a compile error
 * ```
 */
export type GridPath<T> = unknown extends T ? string : PathsOf<T, 4>;

type PathsOf<T, D extends number> = [D] extends [never]
  ? never
  : 0 extends 1 & T
    ? string
    : T extends readonly (infer E)[]
      ? PathsOf<E, D>
      : T extends Leaf
        ? never
        : T extends object
          ? { [K in keyof T & string]: K | `${K}.${PathsOf<NonNullable<T[K]>, Down[D]>}` }[keyof T & string]
          : never;
