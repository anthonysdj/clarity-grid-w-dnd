import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { checkCircleIcon, envelopeIcon, mapMarkerIcon, timesCircleIcon, userIcon } from '@clr/angular/icon';
import { DataGrid, GridColumn, GridRowAction, GridRowActionEvent, mailto, mailtoLinks } from '@tontonton/clarity-grid-w-dnd';
import { Employee, generateEmployees } from '../employee-data';

interface Product {
  sku: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  updatedAt: string;
}

const NAMES = ['Desk lamp', 'Office chair', 'Notebook', 'Monitor arm', 'USB-C hub', 'Keyboard', 'Mouse', 'Webcam'];
const CATEGORIES = ['Furniture', 'Stationery', 'Electronics', 'Accessories'];

function makeProducts(count: number): Product[] {
  return Array.from({ length: count }, (_, i) => ({
    sku: `SKU-${String(1001 + i)}`,
    name: `${NAMES[i % NAMES.length]} ${Math.floor(i / NAMES.length) + 1}`,
    category: CATEGORIES[(i * 7) % CATEGORIES.length],
    price: 12 + ((i * 37) % 480),
    stock: (i * 13) % 9 === 0 ? 0 : (i * 13) % 60,
    updatedAt: new Date(2026, i % 12, 1 + (i % 28)).toISOString(),
  }));
}

/** Sample data for example 5: several email addresses per row, as an array and as one string. */
interface MailingList {
  name: string;
  owner: string;
  members: string[];
  /** Comma-separated, the way some APIs send it. */
  cc: string;
}

const MAILING_LISTS: MailingList[] = [
  {
    name: 'Payroll approvers',
    owner: 'Diana Cruz',
    members: ['diana.cruz@example.com', 'oscar.patel@example.com', 'hana.kim@example.com'],
    cc: 'finance@example.com, audit@example.com',
  },
  {
    name: 'Release managers',
    owner: 'Kenji Tanaka',
    members: ['kenji.tanaka@example.com', 'lara.silva@example.com'],
    cc: 'engineering@example.com',
  },
  {
    name: 'Office Cambridge',
    owner: 'Julia Brown',
    members: ['julia.brown@example.com', 'ben.wilson@example.com', 'sofia.rossi@example.com', 'ivan.muller@example.com'],
    cc: 'facilities@example.com, hr@example.com',
  },
  {
    name: 'Support escalations',
    owner: 'Miguel Reyes',
    members: ['miguel.reyes@example.com'],
    cc: '',
  },
  {
    name: 'Design review',
    owner: 'Paula Garcia',
    members: ['paula.garcia@example.com', 'tomas.chen@example.com', 'nina.lopez@example.com'],
    cc: 'design@example.com',
  },
];

/** Sample data for example 6: several email fields on each row, some of them empty. */
interface Customer {
  company: string;
  contact: string;
  workEmail: string;
  personalEmail?: string;
  billingEmail?: string;
  supportEmail?: string;
}

const CUSTOMERS: Customer[] = [
  {
    company: 'Northwind Traders',
    contact: 'Ana Santos',
    workEmail: 'ana.santos@northwind.example',
    personalEmail: 'ana.s@mail.example',
    billingEmail: 'accounts@northwind.example',
    supportEmail: 'it@northwind.example',
  },
  {
    company: 'Blue Harbor Logistics',
    contact: 'Ben Wilson',
    workEmail: 'ben.wilson@blueharbor.example',
    billingEmail: 'billing@blueharbor.example',
  },
  {
    company: 'Cedar & Pine Studio',
    contact: 'Hana Tanaka',
    workEmail: 'hana@cedarpine.example',
    personalEmail: 'hana.tanaka@mail.example',
  },
  {
    company: 'Summit Health',
    contact: 'Rafael Mendoza',
    workEmail: 'r.mendoza@summithealth.example',
    billingEmail: 'ap@summithealth.example',
    supportEmail: 'helpdesk@summithealth.example',
  },
  {
    company: 'Lumen Energy',
    contact: 'Quinn Patel',
    workEmail: 'quinn.patel@lumen.example',
  },
];

/** "a@x.com, b@x.com" → ["a@x.com", "b@x.com"] */
const splitEmails = (list: string) =>
  list
    .split(',')
    .map(a => a.trim())
    .filter(Boolean);

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Small, self-contained samples of `<dg-data-grid>`, each shown next to its code. */
@Component({
  selector: 'app-examples-demo',
  imports: [DataGrid],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './examples-demo.html',
  styleUrl: './examples-demo.scss',
})
export class ExamplesDemo {
  // ---- 1. The minimum ------------------------------------------------------------------------

  protected readonly basicProducts = makeProducts(40);
  protected readonly basicColumns: GridColumn<Product>[] = [
    { field: 'sku', label: 'SKU' },
    { field: 'name' },
    { field: 'category' },
    { field: 'price' },
    { field: 'stock' },
  ];
  protected readonly basicCode = {
    html: `<dg-data-grid
  style="height: 320px"
  ariaLabel="Products"
  [items]="products"
  [columns]="columns"
/>`,
    ts: `columns: GridColumn<Product>[] = [
  { field: 'sku', label: 'SKU' },
  { field: 'name' },        // header: "Name"
  { field: 'category' },
  { field: 'price' },
  { field: 'stock' },
];`,
  };

  // ---- 2. Formatting, row actions and selection ----------------------------------------------

  protected readonly products = signal(makeProducts(60));
  protected readonly picked = signal<Product[]>([]);
  protected readonly lastAction = signal('');
  protected readonly richColumns: GridColumn<Product>[] = [
    { field: 'sku', label: 'SKU', width: '110px' },
    { field: 'name' },
    { field: 'price', format: v => usd.format(v) },
    { field: 'stock', format: v => (v === 0 ? 'Out of stock' : `${v} left`) },
    { field: 'updatedAt', label: 'Updated', format: v => new Date(v).toLocaleDateString() },
    { field: 'category', hidden: true },
  ];
  protected readonly rowActions: GridRowAction[] = [
    { id: 'restock', label: 'Restock' },
    { id: 'remove', label: 'Remove', separatorBefore: true },
  ];
  protected readonly productName = (p: Product) => p.name;

  protected onAction({ action, item }: GridRowActionEvent<Product>): void {
    if (action === 'remove') {
      this.products.update(list => list.filter(p => p.sku !== item.sku));
      this.picked.update(list => list.filter(p => p.sku !== item.sku));
      this.lastAction.set(`Removed ${item.name}`);
    } else {
      this.products.update(list => list.map(p => (p.sku === item.sku ? { ...p, stock: p.stock + 50 } : p)));
      this.lastAction.set(`Restocked ${item.name}`);
    }
  }

  protected readonly richCode = {
    html: `<dg-data-grid
  style="height: 360px"
  ariaLabel="Products with row actions"
  [items]="products()"
  [columns]="columns"
  trackBy="sku"
  storageKey="examples-products-grid"
  selection="single"
  [(selected)]="picked"
  [rowActions]="rowActions"
  [rowLabel]="productName"
  (rowAction)="onAction($event)"
/>`,
    ts: `columns: GridColumn<Product>[] = [
  { field: 'sku', label: 'SKU', width: '110px' },
  { field: 'name' },
  { field: 'price', format: v => usd.format(v) },
  { field: 'stock', format: v => (v === 0 ? 'Out of stock' : \`\${v} left\`) },
  { field: 'updatedAt', label: 'Updated', format: v => new Date(v).toLocaleDateString() },
  { field: 'category', hidden: true },   // the user can show it from the cog
];

rowActions: GridRowAction[] = [
  { id: 'restock', label: 'Restock' },
  { id: 'remove', label: 'Remove', separatorBefore: true },
];

productName = (p: Product) => p.name;

onAction({ action, item }: GridRowActionEvent<Product>) {
  if (action === 'remove') { /* ... */ }
}`,
  };

  // ---- 3. Read-only and compact --------------------------------------------------------------

  protected readonly plainProducts = makeProducts(23);
  protected readonly plainColumns: GridColumn<Product>[] = [
    { field: 'name' },
    { field: 'category' },
    { field: 'price', format: v => usd.format(v), sortable: false },
  ];
  protected readonly plainCode = {
    html: `<dg-data-grid
  style="height: 300px"
  ariaLabel="Products, read-only"
  [items]="products"
  [columns]="columns"
  [columnMenu]="false"
  [pageSize]="5"
  [pageSizeOptions]="[5, 10]"
/>`,
    ts: `columns: GridColumn<Product>[] = [
  { field: 'name' },
  { field: 'category' },
  { field: 'price', format: v => usd.format(v), sortable: false },
];`,
  };

  // ---- 4. Links, icons and multi-line cells --------------------------------------------------

  protected readonly people = generateEmployees(30);
  protected readonly contentColumns: GridColumn<Employee>[] = [
    { field: 'name', icon: userIcon, subtext: (_, e) => [e.role, e.department] },
    {
      field: 'email',
      icon: envelopeIcon,
      link: (email, e) =>
        mailto(email, {
          cc: 'hr@example.com',
          subject: `Quick question, ${e.name}`,
          body: `Hi ${e.name.split(' ')[0]},\n\nThanks,\n`,
        }),
    },
    // Several addresses in one cell, each its own link (one per line). Here: the person and their team.
    {
      id: 'contacts',
      field: 'email',
      label: 'Contacts',
      sortable: false,
      link: (email, e) =>
        [email, `${e.department.toLowerCase()}@example.com`].map(address => ({
          text: address,
          href: mailto(address, { subject: `About ${e.name}` }),
        })),
    },
    {
      field: 'city',
      label: 'Location',
      icon: mapMarkerIcon,
      subtext: (_, e) => e.country,
      link: (city, e) => `https://www.openstreetmap.org/search?query=${encodeURIComponent(city + ', ' + e.country)}`,
    },
    {
      field: 'status',
      icon: status =>
        status === 'Active'
          ? { shape: checkCircleIcon, status: 'success', solid: true, label: 'Active' }
          : { shape: timesCircleIcon, status: 'danger', label: status },
    },
  ];
  protected readonly contentCode = {
    html: `<dg-data-grid
  style="height: 420px"
  ariaLabel="People"
  [items]="people"
  [columns]="columns"
  trackBy="id"
/>`,
    ts: `import { checkCircleIcon, envelopeIcon, mapMarkerIcon, timesCircleIcon, userIcon } from '@clr/angular/icon';
import { GridColumn, mailto } from '@tontonton/clarity-grid-w-dnd';

columns: GridColumn<Employee>[] = [
  // Icon, and two more lines under the name
  { field: 'name', icon: userIcon, subtext: (_, e) => [e.role, e.department] },

  // Opens the mail client with cc, subject and body filled in
  {
    field: 'email',
    icon: envelopeIcon,
    link: (email, e) =>
      mailto(email, {
        cc: 'hr@example.com',
        subject: \`Quick question, \${e.name}\`,
        body: \`Hi \${e.name.split(' ')[0]},\\n\\nThanks,\\n\`,
      }),
  },

  // Several addresses in one cell, each its own link (one per line).
  // With an array field it's just: link: emails => emails.map(a => ({ text: a, href: mailto(a) }))
  {
    id: 'contacts',          // a second column on the same field needs its own id
    field: 'email',
    label: 'Contacts',
    sortable: false,
    link: (email, e) =>
      [email, \`\${e.department.toLowerCase()}@example.com\`].map(address => ({
        text: address,
        href: mailto(address, { subject: \`About \${e.name}\` }),
      })),
  },

  // A web link (opens in a new tab) with a second line
  {
    field: 'city',
    label: 'Location',
    icon: mapMarkerIcon,
    subtext: (_, e) => e.country,
    link: (city, e) => \`https://www.openstreetmap.org/search?query=\${encodeURIComponent(\`\${city}, \${e.country}\`)}\`,
  },

  // An icon that depends on the value, coloured, with text for screen readers
  {
    field: 'status',
    icon: status =>
      status === 'Active'
        ? { shape: checkCircleIcon, status: 'success', solid: true, label: 'Active' }
        : { shape: timesCircleIcon, status: 'danger', label: status },
  },
];`,
  };

  // ---- 5. Several emails in one cell ---------------------------------------------------------

  protected readonly mailingLists = MAILING_LISTS;
  protected readonly emailColumns: GridColumn<MailingList>[] = [
    { field: 'name', subtext: (_, l) => `Owner: ${l.owner}` },
    // An array of addresses: each one its own link, one per line.
    {
      field: 'members',
      link: (members, l) => members.map(a => ({ text: a, href: mailto(a, { subject: `[${l.name}] ` }) })),
    },
    // The same addresses as one link that opens a single email to all of them.
    {
      id: 'emailAll',
      field: 'members',
      label: 'Email everyone',
      sortable: false,
      icon: envelopeIcon,
      format: members => `All ${members.length}`,
      link: (members, l) => mailto(members, { cc: splitEmails(l.cc), subject: `[${l.name}] ` }),
    },
    // A comma-separated string: split it, then the same as the array.
    {
      field: 'cc',
      label: 'CC',
      link: cc => splitEmails(cc).map(a => ({ text: a, href: mailto(a) })),
    },
  ];
  protected readonly emailCode = {
    html: `<dg-data-grid
  style="height: 420px"
  ariaLabel="Mailing lists"
  [items]="mailingLists"
  [columns]="columns"
  trackBy="name"
/>`,
    ts: `interface MailingList {
  name: string;
  owner: string;
  members: string[];   // an array of addresses
  cc: string;          // "a@x.com, b@x.com"
}

const splitEmails = (list: string) => list.split(',').map(a => a.trim()).filter(Boolean);

columns: GridColumn<MailingList>[] = [
  { field: 'name', subtext: (_, l) => \`Owner: \${l.owner}\` },

  // Each address its own link, one per line
  {
    field: 'members',
    link: (members, l) => members.map(a => ({ text: a, href: mailto(a, { subject: \`[\${l.name}] \` }) })),
  },

  // One link that opens a single email to all of them (with the cc list filled in)
  {
    id: 'emailAll',          // second column on the same field: give it its own id
    field: 'members',
    label: 'Email everyone',
    sortable: false,
    icon: envelopeIcon,
    format: members => \`All \${members.length}\`,
    link: (members, l) => mailto(members, { cc: splitEmails(l.cc), subject: \`[\${l.name}] \` }),
  },

  // A comma-separated string: split it first
  { field: 'cc', label: 'CC', link: cc => splitEmails(cc).map(a => ({ text: a, href: mailto(a) })) },
];`,
  };

  // ---- 6. A column with several email fields -------------------------------------------------

  protected readonly customers = CUSTOMERS;
  protected readonly customerColumns: GridColumn<Customer>[] = [
    { field: 'company', subtext: (_, c) => c.contact },
    // Four fields of the row in one column, labelled. Empty ones are left out.
    {
      id: 'emails',
      field: 'workEmail', // what the column sorts and filters by
      label: 'Emails',
      link: (_, c) =>
        mailtoLinks(
          { Work: c.workEmail, Personal: c.personalEmail, Billing: c.billingEmail, Support: c.supportEmail },
          { subject: `${c.company}: ` },
        ),
    },
    // One link that writes to all of them at once.
    {
      id: 'emailAll',
      field: 'workEmail',
      label: 'Email all',
      sortable: false,
      icon: envelopeIcon,
      format: () => 'Write to all',
      link: (_, c) =>
        mailto(
          [c.workEmail, c.personalEmail, c.billingEmail, c.supportEmail].filter((a): a is string => !!a),
          { subject: `${c.company}: ` },
        ),
    },
  ];
  protected readonly customerCode = {
    html: `<dg-data-grid
  style="height: 420px"
  ariaLabel="Customers"
  [items]="customers"
  [columns]="columns"
  trackBy="company"
/>`,
    ts: `import { GridColumn, mailto, mailtoLinks } from '@tontonton/clarity-grid-w-dnd';

interface Customer {
  company: string;
  contact: string;
  workEmail: string;
  personalEmail?: string;
  billingEmail?: string;
  supportEmail?: string;
}

columns: GridColumn<Customer>[] = [
  { field: 'company', subtext: (_, c) => c.contact },

  // Several fields in one column, each a labelled link; empty ones are skipped
  {
    id: 'emails',
    field: 'workEmail',      // what the column sorts and filters by
    label: 'Emails',
    link: (_, c) =>
      mailtoLinks(
        { Work: c.workEmail, Personal: c.personalEmail, Billing: c.billingEmail, Support: c.supportEmail },
        { subject: \`\${c.company}: \` },
      ),
  },

  // One link that writes to all of them at once
  {
    id: 'emailAll',
    field: 'workEmail',
    label: 'Email all',
    sortable: false,
    icon: envelopeIcon,
    format: () => 'Write to all',
    link: (_, c) =>
      mailto(
        [c.workEmail, c.personalEmail, c.billingEmail, c.supportEmail].filter((a): a is string => !!a),
        { subject: \`\${c.company}: \` },
      ),
  },
];

// mailtoLinks also takes an array, mailtoLinks(list.members),
// or a "a@x.com; b@x.com" string, mailtoLinks(row.cc).`,
  };
}
