import { asDate, collect, matchesTerm, normalize } from '../shared/row-text';

/** Does a search term find this value? Same steps as the search's index and matching. */
function finds(term: string, value: unknown, field = 'value'): boolean {
  const texts: string[] = [];
  collect(value, field, texts);
  return matchesTerm(texts.map(normalize), normalize(term).split(' '));
}

describe('search matching', () => {
  it('ignores case, accents and extra spaces', () => {
    expect(normalize('  Émile   ZOLA ')).toBe('emile zola');
    expect(finds('emile', 'Émile Zola')).toBe(true);
  });

  it("needs all of a term's words in the same field", () => {
    const people = [
      { name: 'Ana Santos', email: 'ana@team.example' },
      { name: 'Ben Reyes', email: 'ben@team.example' },
    ];
    expect(finds('ana santos', people)).toBe(true);
    expect(finds('ana reyes', people)).toBe(false);
  });

  it('searches inside arrays and objects', () => {
    expect(finds('reyes', { owner: { name: 'Ben Reyes' }, labels: ['reading'] })).toBe(true);
    expect(finds('reading', { owner: { name: 'Ben Reyes' }, labels: ['reading'] })).toBe(true);
  });

  it('finds a raw timestamp (ms) by its written date: "jun 2026"', () => {
    const updatedAt = Date.UTC(2026, 5, 15, 12); // mid-June in every time zone
    expect(finds('jun 2026', updatedAt, 'updatedAt')).toBe(true);
    expect(finds('june 2026', updatedAt, 'updatedAt')).toBe(true);
    expect(finds('2026-06', updatedAt, 'updatedAt')).toBe(true);
    expect(finds('jul 2026', updatedAt, 'updatedAt')).toBe(false);
  });

  it('reads an ISO date as that day where the user is, not UTC midnight', () => {
    const date = asDate('2026-06-03', 'dueDate');
    expect(date?.getFullYear()).toBe(2026);
    expect(date?.getMonth()).toBe(5);
    expect(date?.getDate()).toBe(3);
  });

  it('matches a picked ISO day exactly ("2026-06-03" is not Jun 13)', () => {
    expect(finds('2026-06-03', '2026-06-03', 'dueDate')).toBe(true);
    expect(finds('2026-06-03', '2026-06-13', 'dueDate')).toBe(false);
    // A picked month covers its days.
    expect(finds('2026-06', '2026-06-13', 'dueDate')).toBe(true);
  });

  it('treats a number as a timestamp in seconds only in a date-named field', () => {
    const seconds = Math.floor(Date.UTC(2026, 5, 15, 12) / 1000);
    expect(finds('jun 2026', seconds, 'createdAt')).toBe(true);
    expect(finds('jun 2026', seconds, 'count')).toBe(false);
    expect(asDate(seconds, 'count')).toBeNull();
  });
});
