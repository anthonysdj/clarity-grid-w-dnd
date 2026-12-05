/** A person who authors or works on tasks. */
export interface Person {
  name: string;
  email: string;
}

/**
 * A task in authoring test papers. A test element is a building block (a question, a reading passage, an
 * audio script, a mark scheme); a test instance is a paper put together from elements for an exam session.
 */
export interface Task {
  id: number;
  /** Short reference shown in the grid, e.g. "TE-1042" (test-element) or "TI-1043" (test-instance). */
  key: string;
  title: string;
  subject: string;
  type: 'test-element' | 'test-instance';
  /** Missing on a few tasks (as in the real app): the grid shows them as "No status" (the column's `empty`). */
  status?: 'Completed' | 'In Progress' | 'Not Started';
  priority: 'High' | 'Medium' | 'Low';
  /** Who writes it. */
  owner: Person;
  /** The people working on it (reviewers, editors): one to three of the team below. */
  assignees: Person[];
  labels: string[];
  /** An ISO date string, shown as is. The search finds it as "jun 2026" too. */
  dueDate: string;
  /** A raw timestamp (ms), shown as a date only by the column's `format`: the search still finds "jun 2026". */
  updatedAt: number;
  /** Estimated effort, in hours. */
  estimate: number;
  /** False for new tasks (every 6th), which the demo tints until they're viewed. */
  isRead: boolean;
}

/** The authoring team: authors, reviewers and editors (the "Team member" filter lists them). */
export const team: Person[] = [
  'Ana Santos', 'Ben Reyes', 'Carlo Cruz', 'Diana Garcia', 'Ethan Smith', 'Fatima Patel', 'Gabriel Kim', 'Hana Tanaka',
].map(name => ({ name, email: `${name.toLowerCase().replace(/ /g, '.')}@team.example` }));

const subjects = ['English B2', 'English C1', 'English A2', 'Mathematics', 'Physics', 'Biology', 'Chemistry', 'History'];
/** Test elements: the pieces a paper is built from. */
const elementTitles = [
  'Reading passage', 'Multiple-choice question set', 'Gap-fill exercise', 'Listening audio script',
  'Essay prompt', 'Speaking task card', 'Short-answer questions', 'Data-response question', 'Diagram labelling item',
  'Extended-response question', 'Mark scheme', 'Answer key', 'Source extract', 'Worked-solution item',
  'Vocabulary matching task',
];
/** What happens to an element: write it, check it, fix it. */
const elementSteps = ['Write', 'Review', 'Edit', 'Proofread', 'Trial', 'Revise'];
/** Test instances: a paper for a session, assembled from elements. */
const papers = ['Paper 1', 'Paper 2', 'Paper 3', 'Listening paper', 'Speaking paper'];
const sessions = ['Jan 2026', 'Jun 2026', 'Nov 2026', 'Mock exam', 'Specimen paper'];
const instanceSteps = ['Assemble', 'Paper review', 'Final proof', 'Print sign-off', 'Accessibility check'];
const statuses: Task['status'][] = ['Completed', 'Completed', 'In Progress', 'In Progress', 'Not Started'];
const priorities: Task['priority'][] = ['High', 'Medium', 'Medium', 'Low'];
const labelPool = [
  'reading', 'writing', 'listening', 'speaking', 'mark scheme', 'artwork', 'copyright', 'accessibility', 'blocked',
];

/** Small seeded random generator so the same 1,000 rows come back on every reload. */
function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function generateTasks(count = 1000): Task[] {
  const rand = seededRandom(7);
  const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];
  const day = 86_400_000;

  return Array.from({ length: count }, (_, i) => {
    // Every 4th task is a test instance: a paper for an exam session, assembled from test elements.
    const type: Task['type'] = i % 4 === 3 ? 'test-instance' : 'test-element';
    const title =
      type === 'test-element'
        ? `${pick(elementSteps)}: ${pick(elementTitles)}`
        : `${pick(instanceSteps)}: ${pick(sessions)} ${pick(papers)}, version ${pick(['A', 'B', 'C'])}`;
    const due = new Date(Date.UTC(2025, 9, 1) + Math.floor(rand() * 420) * day);
    const labels = labelPool.filter(() => rand() < 0.2).slice(0, 3);
    // About 1 in 37 tasks has no status yet. (The random pick still happens, so the other rows stay the same.)
    const unlessUnset = <V>(value: V) => (i % 37 === 5 ? undefined : value);

    return {
      id: i + 1,
      key: `${type === 'test-element' ? 'TE' : 'TI'}-${1000 + i + 1}`,
      title,
      subject: pick(subjects),
      type,
      status: unlessUnset(pick(statuses)),
      priority: pick(priorities),
      owner: pick(team),
      // From the row number: 1–3 people, spread over the team.
      assignees: Array.from({ length: 1 + (i % 3) }, (_, k) => team[(i * 3 + k * 5) % team.length]),
      labels,
      dueDate: due.toISOString().slice(0, 10),
      // From the row number: spread over Jul 2025 – Aug 2026, at different hours.
      updatedAt: Date.UTC(2025, 6, 1) + ((i * 7919) % 400) * day + (i % 24) * 3_600_000,
      estimate: [1, 2, 3, 5, 8, 13][Math.floor(rand() * 6)],
      isRead: i % 6 !== 0,
    };
  });
}
