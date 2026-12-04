export interface Employee {
  id: number;
  name: string;
  email: string;
  /** All of the employee's addresses: work first, then 0–2 more. */
  emails: string[];
  department: string;
  role: string;
  city: string;
  country: string;
  salary: number;
  startDate: string;
  status: 'Active' | 'On leave' | 'Inactive';
  type: 'Full-time' | 'Contractor';
  /** The people this employee's work is assigned to: one to three of the team below. */
  assignees: { name: string; email: string }[];
  /** A raw timestamp (ms), shown as a date only by the column's `format`: the search still finds "jun 2026". */
  updatedAt: number;
  /** False for new rows (every 6th), which the demo tints until they're viewed. */
  isRead: boolean;
}

const firstNames = [
  'Ana', 'Ben', 'Carlo', 'Diana', 'Ethan', 'Fatima', 'Gabriel', 'Hana', 'Ivan', 'Julia',
  'Kenji', 'Lara', 'Miguel', 'Nina', 'Oscar', 'Paula', 'Quinn', 'Rafael', 'Sofia', 'Tomas',
];
const lastNames = [
  'Santos', 'Reyes', 'Cruz', 'Garcia', 'Smith', 'Brown', 'Tanaka', 'Lopez', 'Kim', 'Nguyen',
  'Mendoza', 'Wilson', 'Taylor', 'Dela Cruz', 'Bautista', 'Patel', 'Muller', 'Rossi', 'Silva', 'Chen',
];
const departments = ['Engineering', 'Design', 'Sales', 'Marketing', 'Finance', 'HR', 'Support', 'Operations'];
const roles = ['Intern', 'Associate', 'Specialist', 'Senior', 'Lead', 'Manager', 'Director'];
const places: [string, string][] = [
  ['Makati', 'Philippines'], ['Cebu', 'Philippines'], ['London', 'United Kingdom'], ['Cambridge', 'United Kingdom'],
  ['Singapore', 'Singapore'], ['Tokyo', 'Japan'], ['Sydney', 'Australia'], ['Berlin', 'Germany'],
  ['Toronto', 'Canada'], ['Austin', 'United States'],
];
const statuses: Employee['status'][] = ['Active', 'Active', 'Active', 'On leave', 'Inactive'];

/** The team rows are assigned to (the demo's "Team member" filter lists them). */
export const team = [
  'Ana Santos', 'Ben Reyes', 'Carlo Cruz', 'Diana Garcia', 'Ethan Smith', 'Fatima Patel', 'Gabriel Kim', 'Hana Tanaka',
].map(name => ({ name, email: `${name.toLowerCase().replace(/ /g, '.')}@team.example` }));

/** Small seeded random generator so the same 1,000 rows come back on every reload. */
function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function generateEmployees(count = 1000): Employee[] {
  const rand = seededRandom(42);
  const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];

  return Array.from({ length: count }, (_, i) => {
    const first = pick(firstNames);
    const last = pick(lastNames);
    const [city, country] = pick(places);
    const start = new Date(2012 + Math.floor(rand() * 14), Math.floor(rand() * 12), 1 + Math.floor(rand() * 28));

    const handle = `${first}.${last}`.toLowerCase().replace(/ /g, '');
    const email = `${handle}${i + 1}@example.com`;
    // How many extra addresses comes from the row number, not rand(), so the other columns don't change.
    const extra = [`${handle}@mail.example`, `${first.toLowerCase()}@team.example`].slice(0, i % 3);

    return {
      id: i + 1,
      name: `${first} ${last}`,
      email,
      emails: [email, ...extra],
      department: pick(departments),
      role: pick(roles),
      city,
      country,
      salary: 30000 + Math.round(rand() * 150) * 1000,
      startDate: start.toISOString().slice(0, 10),
      status: pick(statuses),
      // From the row number, not rand(), so the other columns don't change.
      type: i % 4 === 3 ? 'Contractor' : 'Full-time',
      // From the row number too: 1–3 people, spread over the team.
      // From the row number: spread over Jul 2025 – Aug 2026, at different hours.
      updatedAt: Date.UTC(2025, 6, 1) + ((i * 7919) % 400) * 86_400_000 + (i % 24) * 3_600_000,
      assignees: Array.from({ length: 1 + (i % 3) }, (_, k) => team[(i * 3 + k * 5) % team.length]),
      isRead: i % 6 !== 0,
    };
  });
}
