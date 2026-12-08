import { ColumnDefinition } from '@clr/addons/datagrid';
import { colorFor, ContentCellConfig, contentLines, contentView } from './cells';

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

type Row = Record<string, unknown>;

/** A column showing `value`, with these options. */
const columnOf = (config: ContentCellConfig<Row>) =>
  ({ field: 'value', columnRendererConfig: config }) as unknown as ColumnDefinition<Row>;
const view = (value: unknown, config: ContentCellConfig<Row>) => contentView({ value }, columnOf(config));

describe('cell content', () => {
  it('shows a plain value as text: lists joined, nothing for a missing value, 0 kept', () => {
    expect(view(['a', 'b'], {}).text).toBe('a, b');
    expect(view(null, {}).text).toBe('');
    expect(view(0, {}).text).toBe('0');
  });

  it('links the formatted text, opening only web links in a new tab', () => {
    const format = () => 'Ana';
    expect(view(1, { format, link: () => 'https://x.com' }).lines).toEqual([
      { text: 'Ana', href: 'https://x.com', external: true },
    ]);
    expect(view(1, { format, link: () => 'mailto:a@x.com' }).lines[0].external).toBe(false);
    expect(view(1, { format, link: () => null })).toMatchObject({ text: 'Ana', lines: [] });
  });

  it('shows a list of links one per line, without those that have no address', () => {
    const work = { label: 'Work', text: 'a@x.com', href: 'mailto:a@x.com' };
    expect(view(1, { link: () => [work, { text: 'none', href: '' }] }).lines).toEqual([{ ...work, external: false }]);
  });

  it('shows one line per entry with `each`, skipping entries that give nothing', () => {
    const each = (entry: unknown) => (entry === 'skip' ? null : `<${String(entry)}>`);
    expect(view(['a', 'skip', 'b'], { each }).lines.map(l => l.text)).toEqual(['<a>', '<b>']);
  });

  it('shows pills in place of links: one per list entry, coloured by the column or by the text', () => {
    const tag = (text: string) => (text === 'done' ? ('green' as const) : null);
    const shown = view(['done', 'todo'], { tag, link: () => '/x' });
    expect(shown.tags).toEqual([
      { text: 'done', color: 'green' },
      { text: 'todo', color: colorFor('todo') },
    ]);
    expect(shown.lines).toEqual([]);
    expect(view('', { tag: true }).tags).toEqual([]);
  });

  it.each([{ value: undefined }, { value: null }, { value: '' }, { value: [] }])(
    'shows `empty` for $value, as a grey pill with `tag`, without calling format',
    ({ value }) => {
      const format = vi.fn(() => 'formatted');
      expect(view(value, { empty: 'No status', tag: true, format })).toMatchObject({
        text: 'No status',
        tags: [{ text: 'No status', color: 'gray' }],
      });
      expect(format).not.toHaveBeenCalled();
    },
  );

  it("doesn't take 0 or false for a missing value", () => {
    expect(view(0, { empty: 'None' }).text).toBe('0');
    expect(view(false, { empty: 'None' }).text).toBe('false');
  });

  it('takes an icon by name, or with options, or none for this row', () => {
    expect(view(1, { icon: 'user' }).icon).toMatchObject({ name: 'user', solid: false });
    const icon = (value: unknown) => (value ? { shape: 'check', status: 'success' as const, label: 'Done' } : null);
    expect(view(true, { icon }).icon).toEqual({ name: 'check', status: 'success', solid: false, label: 'Done' });
    expect(view(false, { icon }).icon).toBeNull();
  });

  // Virtual scrolling sizes every row by this.
  it('counts the lines a cell needs: pills as one, links and entries one each, plus subtext', () => {
    const lines = (value: unknown, config: ContentCellConfig<Row>) => contentLines({ value }, columnOf(config));
    expect(lines('a', {})).toBe(1);
    expect(lines(['a', 'b', 'c'], { tag: true })).toBe(1);
    expect(lines(['a', 'b', 'c'], { each: String })).toBe(3);
    expect(lines([], { each: String })).toBe(1);
    expect(lines('a', { subtext: () => ['role', '', 'team'] })).toBe(3);
  });
});
