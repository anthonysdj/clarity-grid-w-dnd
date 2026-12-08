import { mailto, mailtoLinks } from './data-grid.types';

describe('mailto', () => {
  it('joins several addresses, trimmed', () => {
    expect(mailto('ana@example.com')).toBe('mailto:ana@example.com');
    expect(mailto([' ana@example.com ', 'ben@example.com'])).toBe('mailto:ana@example.com,ben@example.com');
  });

  it('fills in cc, bcc, subject and body: spaces as %20, line breaks as CRLF', () => {
    expect(
      mailto('a@x.com', { cc: ['b@x.com', 'c@x.com'], bcc: 'd@x.com', subject: 'Q & A', body: 'Hi Ana,\nBye' }),
    ).toBe('mailto:a@x.com?cc=b@x.com,c@x.com&bcc=d@x.com&subject=Q%20%26%20A&body=Hi%20Ana%2C%0D%0ABye');
  });

  it('leaves out empty fields', () => {
    expect(mailto('a@x.com', { cc: [], bcc: '', subject: '' })).toBe('mailto:a@x.com');
  });

  it("can't be given extra fields through an address from the data", () => {
    expect(mailto('a@x.com?bcc=spy@x.com&subject=x')).toBe('mailto:a@x.com%3Fbcc%3Dspy@x.com%26subject%3Dx');
  });
});

describe('mailtoLinks', () => {
  it('makes a labelled link per field, skipping missing ones', () => {
    expect(mailtoLinks({ Work: 'ana@work.com', Home: null, Other: ' ' }, { subject: 'Hi' })).toEqual([
      { label: 'Work', text: 'ana@work.com', href: 'mailto:ana@work.com?subject=Hi' },
    ]);
  });

  it.each([
    { from: 'an array', emails: ['a@x.com', undefined, 'b@x.com'] },
    { from: 'comma-separated text', emails: 'a@x.com, b@x.com' },
    { from: 'semicolon-separated text', emails: 'a@x.com; b@x.com;' },
  ])('reads $from', ({ emails }) => {
    expect(mailtoLinks(emails).map(link => link.text)).toEqual(['a@x.com', 'b@x.com']);
  });

  it('gives no links for no value', () => {
    expect(mailtoLinks(null)).toEqual([]);
  });
});
