import { ColumnDefinition } from '@clr/addons/datagrid';
import { contentView } from './cells';

/** The link a cell shows for this href, if any. */
const shownHref = (href: string) =>
  contentView({ name: 'Task' }, {
    field: 'name',
    columnRendererConfig: { link: () => href },
  } as unknown as ColumnDefinition<{ name: string }>).lines[0].href;

describe('cell links', () => {
  it.each([
    'https://example.com',
    'mailto:a@example.com',
    'tel:123',
    '/tasks/1',
    'tasks/1?at=10:30',
  ])('keeps %j', (href) => {
    expect(shownHref(href)).toBe(href);
  });

  it.each([
    'data:text/html,x',
    ' data:text/html,x',
    'da\tta:text/html,x',
    'java\r\nscript:x',
    '\u0001file:///x',
  ])('shows %j as plain text', (href) => {
    expect(shownHref(href)).toBeUndefined();
  });
});
