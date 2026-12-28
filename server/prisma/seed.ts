// Deterministic seed data.
//
// SRS 2.3: "Seed data per BRD §9: 1 admin, 2 project managers, ~8 team members,
// 2 projects, ~150 issues across sprints." FR-ISS-06 pins ECOM at 160 issues.
//
// Everything is derived from fixed constants and a seeded PRNG — no Date.now(), no
// Math.random() — so the dataset is identical on every run and the dashboard figures
// in FR-RPT-03 can be asserted as constants.
//
// Every timestamp is coherent: an issue is created before it joins a sprint, its status
// transitions fall inside that sprint's window, and nothing is dated after NOW. The
// run ends with a self-check that fails loudly if any of that drifts.
//
// Connects as the schema owner: the runtime role has no DELETE on activities (BR-12).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';

loadEnvFile();

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
});

// ---------------------------------------------------------------------------
// Fixed clock
// ---------------------------------------------------------------------------

/** No seeded row may be dated after this instant. */
const NOW = new Date('2026-12-29T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

/** Every seeded account uses this password. Satisfies NFR-SEC-01 (8-64, a letter and a digit). */
const SEED_PASSWORD = 'Devtrack2026';

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32)
// ---------------------------------------------------------------------------

function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = rng(20261108);
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];

const dateOnly = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const clamp = (d: Date, max: Date) => new Date(Math.min(d.getTime(), max.getTime()));

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

const POINTS = [1, 2, 3, 5, 8, 13, 21] as const;
const PRIORITIES = ['LOWEST', 'LOW', 'MEDIUM', 'HIGH', 'HIGHEST'] as const;
const SEVERITIES = ['MINOR', 'MAJOR', 'CRITICAL', 'BLOCKER'] as const;
const ENVIRONMENTS = [
  'Staging, Chrome 130',
  'Staging, Firefox 132',
  'Production, Safari 18',
  'QA, Edge 130',
  'Staging, mobile Safari 18',
];

const ECOM_TITLES = [
  'Customer registration',
  'Set up email templates',
  'Product catalogue listing page',
  'Shopping cart persistence',
  'Checkout payment integration',
  'Order history page',
  'Password reset flow',
  'Product search and filtering',
  'Wishlist management',
  'Inventory stock reservation',
  'Coupon and discount engine',
  'Shipping cost calculation',
  'Guest checkout',
  'Address book management',
  'Order confirmation email',
  'Product image gallery',
  'Customer reviews and ratings',
  'Category navigation menu',
  'Payment failure retry',
  'Refund request workflow',
  'Seller dashboard overview',
  'Bulk product import',
  'Currency and locale switching',
  'Session timeout handling',
  'Two-factor authentication',
  'API rate limiting',
  'Audit log for admin actions',
  'Report export to CSV',
  'Notification preferences',
  'Accessibility audit fixes',
  'Mobile responsive layout',
  'Performance tuning for catalogue',
  'Database index optimisation',
  'Cart abandonment tracking',
  'Loyalty points ledger',
  'Gift card redemption',
  'Return label generation',
  'Live stock updates',
  'Search autocomplete',
  'Product comparison view',
];

const HRMS_TITLES = [
  'Employee onboarding checklist',
  'Leave request workflow',
  'Attendance tracking',
  'Payroll run preview',
  'Performance review cycle',
  'Department org chart',
  'Employee directory search',
  'Document upload and expiry',
  'Shift scheduling',
  'Expense claim approval',
  'Training record tracking',
  'Exit interview form',
  'Holiday calendar',
  'Salary revision history',
  'Recruitment pipeline',
  'Interview feedback form',
  'Asset assignment register',
  'Probation review reminder',
  'Timesheet submission',
  'Manager approval queue',
];

const BUG_TITLES = [
  'Duplicate registration allowed',
  'Cart total ignores coupon discount',
  'Checkout fails on expired card',
  'Search returns deleted products',
  'Order history shows wrong currency',
  'Password reset link expires immediately',
  'Stock count goes negative',
  'Invoice PDF renders blank',
  'Session survives logout',
  'Address form accepts invalid postcode',
  'Product image fails to upload',
  'Refund status never updates',
  'Email notification sent twice',
  'Pagination skips the last page',
  'Filter resets on page change',
  'Report export truncates long names',
];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Status = 'TO_DO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';

/** Status path each issue walks, per the transition table in SRS 4.1. */
const STATUS_PATH: Record<Status, Status[]> = {
  TO_DO: ['TO_DO'],
  IN_PROGRESS: ['TO_DO', 'IN_PROGRESS'],
  IN_REVIEW: ['TO_DO', 'IN_PROGRESS', 'IN_REVIEW'],
  DONE: ['TO_DO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'],
};

/** FR-BUG-03: QA sends the fix back before it is verified. */
const SEND_BACK_PATH: Status[] = ['TO_DO', 'IN_PROGRESS', 'IN_REVIEW', 'IN_PROGRESS', 'IN_REVIEW'];
const SEND_BACK_INDEX = 3;

interface SprintSpec {
  name: string;
  goal: string;
  start: string;
  /** When the sprint was created and planned. Always before NOW. */
  plannedAt: string;
  status: 'PLANNED' | 'ACTIVE' | 'CLOSED';
  /** Issue numbers present when the sprint started. */
  atStart: number[];
  /** Issue numbers added mid-sprint (FR-SPR-06 scope change). */
  afterStart: number[];
}

interface IssueSpec {
  number: number;
  type: 'STORY' | 'TASK' | 'BUG';
  title: string;
  priority: (typeof PRIORITIES)[number];
  storyPoints: number | null;
  assigneeEmail: string | null;
  reporterEmail: string;
  createdAt: Date;
  /** Overrides for the scenario issues the SRS names by key. */
  pinStatus?: Status;
  pinVersion?: number;
  sendBack?: boolean;
}

type ContextKind = 'closed' | 'active' | 'planned' | 'backlog';

interface IssueContext {
  kind: ContextKind;
  addedAt: Date | null;
  windowEnd: Date;
}

interface Transition {
  from: Status;
  to: Status;
  at: Date;
  actorEmail: string;
}

interface Timeline {
  status: Status;
  transitions: Transition[];
  doneAt: Date | null;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Sprint plan
// ---------------------------------------------------------------------------
// 14 calendar days, end = start + 13 (SRS 5.2 CHECK). "ECOM Sprint 1" starts 2026-11-08
// exactly as FR-SPR-01 specifies. Planned sprints are planned before NOW, never after.

const ECOM_SPRINTS: SprintSpec[] = [
  {
    name: 'ECOM Sprint 1',
    goal: 'Stand up the storefront shell and customer registration.',
    start: '2026-11-08',
    plannedAt: '2026-11-05',
    status: 'CLOSED',
    atStart: range(1, 20),
    afterStart: [],
  },
  {
    name: 'ECOM Sprint 2',
    goal: 'Catalogue browsing, search and the shopping cart.',
    start: '2026-11-22',
    plannedAt: '2026-11-19',
    status: 'CLOSED',
    atStart: range(21, 45),
    afterStart: [],
  },
  {
    name: 'ECOM Sprint 3',
    goal: 'Checkout, payment integration and order history.',
    start: '2026-12-06',
    plannedAt: '2026-12-03',
    status: 'CLOSED',
    atStart: range(46, 80),
    afterStart: [81],
  },
  {
    name: 'ECOM Sprint 4',
    goal: 'Harden checkout, close out registration defects and ship order emails.',
    start: '2026-12-20',
    plannedAt: '2026-12-17',
    status: 'ACTIVE',
    // FR-SPR-02: ECOM-101 (5) + ECOM-102 (3) + ECOM-105 (8) = 16 planned points.
    atStart: [101, 102, 105],
    // FR-SPR-06: scope added mid-sprint, reported as scope change.
    afterStart: [125, 130],
  },
  {
    name: 'ECOM Sprint 5',
    goal: 'Seller dashboard and bulk import.',
    start: '2027-01-03',
    plannedAt: '2026-12-28',
    status: 'PLANNED',
    atStart: range(131, 145),
    afterStart: [],
  },
];

const HRMS_SPRINTS: SprintSpec[] = [
  {
    name: 'HRMS Sprint 1',
    goal: 'Employee directory and onboarding checklist.',
    start: '2026-11-22',
    plannedAt: '2026-11-19',
    status: 'CLOSED',
    atStart: range(1, 14),
    afterStart: [],
  },
  {
    name: 'HRMS Sprint 2',
    goal: 'Leave and attendance workflows.',
    start: '2026-12-06',
    plannedAt: '2026-12-03',
    status: 'CLOSED',
    atStart: range(15, 28),
    afterStart: [],
  },
  {
    name: 'HRMS Sprint 3',
    goal: 'Payroll preview and approval queue.',
    start: '2026-12-20',
    plannedAt: '2026-12-17',
    status: 'ACTIVE',
    atStart: range(29, 36),
    afterStart: [],
  },
];

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

const userIdByEmail = new Map<string, bigint>();

function userId(email: string): bigint {
  const id = userIdByEmail.get(email);
  if (id === undefined) throw new Error(`Unknown seed user ${email}`);
  return id;
}

async function main() {
  console.log('Seeding Stacklist...');

  // No ON DELETE CASCADE anywhere (SRS 5.2), so truncate in one statement and let
  // PostgreSQL cascade. RESTART IDENTITY keeps primary keys reproducible.
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      activities, comments, issue_links, bug_details, sprint_issues,
      issues, sprints, project_members, projects, refresh_tokens, users
    RESTART IDENTITY CASCADE
  `);

  const passwordHash = await hash(SEED_PASSWORD, {
    algorithm: 2, // Argon2id
    memoryCost: 19456, // 19 MiB, NFR-SEC-01
    timeCost: 2,
    parallelism: 1,
  });

  // --- Users ----------------------------------------------------------------

  const userSeeds = [
    { email: 'admin@devtrack.local', fullName: 'Nusrat Jahan', role: 'ADMIN' },
    { email: 'rahim@devtrack.local', fullName: 'Rahim Ahmed', role: 'PROJECT_MANAGER' },
    { email: 'sadia@devtrack.local', fullName: 'Sadia Islam', role: 'PROJECT_MANAGER' },
    { email: 'karim@devtrack.local', fullName: 'Karim Hossain', role: 'TEAM_MEMBER' },
    { email: 'hasan@devtrack.local', fullName: 'Hasan Mahmud', role: 'TEAM_MEMBER' },
    { email: 'nila@devtrack.local', fullName: 'Nila Akter', role: 'TEAM_MEMBER' },
    { email: 'tomal@devtrack.local', fullName: 'Tomal Roy', role: 'TEAM_MEMBER' },
    { email: 'rashed@devtrack.local', fullName: 'Rashedul Islam', role: 'TEAM_MEMBER' },
    { email: 'farhana@devtrack.local', fullName: 'Farhana Yasmin', role: 'TEAM_MEMBER' },
    { email: 'imtiaz@devtrack.local', fullName: 'Imtiaz Chowdhury', role: 'TEAM_MEMBER' },
    { email: 'shafiq@devtrack.local', fullName: 'Shafiq Ahmed', role: 'TEAM_MEMBER' },
  ] as const;

  for (const u of userSeeds) {
    const created = await prisma.user.create({
      data: {
        email: u.email,
        fullName: u.fullName,
        passwordHash,
        role: u.role,
        // Seeded accounts are established, so they skip the first-login reset that
        // FR-AUTH-02 applies to newly created users.
        mustResetPw: false,
      },
    });
    userIdByEmail.set(u.email, created.id);
  }

  // --- Projects -------------------------------------------------------------

  const ecom = await prisma.project.create({
    data: {
      key: 'ECOM',
      name: 'E-Commerce Platform',
      description:
        'Customer-facing storefront with catalogue, cart, checkout and order management.',
      objectives:
        'Launch a responsive storefront with guest and registered checkout, and reach 99.5% availability during the demo period.',
      startDate: dateOnly('2026-11-01'),
      endDate: dateOnly('2027-03-31'),
      managerId: userId('rahim@devtrack.local'),
      nextIssueNumber: 161,
    },
  });

  const hrms = await prisma.project.create({
    data: {
      key: 'HRMS',
      name: 'HR Management System',
      description: 'Internal HR platform covering onboarding, leave, attendance and payroll.',
      objectives: 'Replace spreadsheet-based HR workflows with an auditable web application.',
      startDate: dateOnly('2026-11-05'),
      endDate: dateOnly('2027-04-30'),
      managerId: userId('sadia@devtrack.local'),
      nextIssueNumber: 41,
    },
  });

  // FR-PRJ-03: Rahim adds Karim, Hasan, Nila and Tomal to ECOM.
  // FR-PRJ-04: Hasan is deliberately NOT a member of HRMS, so the 404 scenario works.
  const ecomMembers = [
    'rahim@devtrack.local',
    'karim@devtrack.local',
    'hasan@devtrack.local',
    'nila@devtrack.local',
    'tomal@devtrack.local',
    'rashed@devtrack.local',
    'farhana@devtrack.local',
    'imtiaz@devtrack.local',
    'shafiq@devtrack.local',
  ];
  const hrmsMembers = [
    'sadia@devtrack.local',
    'karim@devtrack.local',
    'nila@devtrack.local',
    'tomal@devtrack.local',
    'rashed@devtrack.local',
    'farhana@devtrack.local',
    'imtiaz@devtrack.local',
    'shafiq@devtrack.local',
  ];

  await prisma.projectMember.createMany({
    data: [
      ...ecomMembers.map((email) => ({ projectId: ecom.id, userId: userId(email) })),
      ...hrmsMembers.map((email) => ({ projectId: hrms.id, userId: userId(email) })),
    ],
  });

  // --- Issues ---------------------------------------------------------------

  const ecomSpecs = buildEcomIssues();
  const hrmsSpecs = buildHrmsIssues();

  const ecomContexts = buildContexts(ECOM_SPRINTS, ecomSpecs);
  const hrmsContexts = buildContexts(HRMS_SPRINTS, hrmsSpecs);

  const ecomTimelines = new Map(
    ecomSpecs.map((s) => [s.number, resolveTimeline(s, ecomContexts.get(s.number)!)]),
  );
  const hrmsTimelines = new Map(
    hrmsSpecs.map((s) => [s.number, resolveTimeline(s, hrmsContexts.get(s.number)!)]),
  );

  await prisma.issue.createMany({
    data: [
      ...ecomSpecs.map((s) => toIssueRow(s, ecom.id, ecomTimelines.get(s.number)!)),
      ...hrmsSpecs.map((s) => toIssueRow(s, hrms.id, hrmsTimelines.get(s.number)!)),
    ],
  });

  const ecomRows = await prisma.issue.findMany({
    where: { projectId: ecom.id },
    orderBy: { number: 'asc' },
  });
  const hrmsRows = await prisma.issue.findMany({
    where: { projectId: hrms.id },
    orderBy: { number: 'asc' },
  });

  const ecomByNumber = new Map(ecomRows.map((r) => [r.number, r]));
  const hrmsByNumber = new Map(hrmsRows.map((r) => [r.number, r]));

  // --- Sprints, membership and activity -------------------------------------

  const activityRows: Prisma.ActivityCreateManyInput[] = [];

  await seedSprints(ecom, ECOM_SPRINTS, ecomByNumber, ecomContexts, ecomTimelines, activityRows);
  await seedSprints(hrms, HRMS_SPRINTS, hrmsByNumber, hrmsContexts, hrmsTimelines, activityRows);

  // --- Bug details ----------------------------------------------------------
  // FR-BUG-01: the bug-only fields are mandatory, so every BUG gets a row.

  const bugRows: Prisma.BugDetailsCreateManyInput[] = [];
  for (const [rows, specs] of [
    [ecomRows, ecomSpecs],
    [hrmsRows, hrmsSpecs],
  ] as const) {
    for (const row of rows) {
      if (row.type !== 'BUG') continue;
      const spec = specs.find((s) => s.number === row.number)!;
      bugRows.push({
        issueId: row.id,
        environment: pick(ENVIRONMENTS),
        stepsToReproduce: [
          '1. Sign in with a seeded account.',
          '2. Open the affected screen.',
          '3. Repeat the action described in the title.',
        ].join('\n'),
        expectedResult: 'The action completes and the UI reflects the new state.',
        actualResult: 'The action fails or the UI shows stale data.',
        // FR-BUG-01 pins ECOM-125 as MAJOR.
        severity: spec.number === 125 && row.projectId === ecom.id ? 'MAJOR' : pick(SEVERITIES),
      });
    }
  }
  await prisma.bugDetails.createMany({ data: bugRows });

  // --- Bug to story links ---------------------------------------------------
  // BR-13: a bug may link only to a Story in the same project.

  const linkRows: Prisma.IssueLinkCreateManyInput[] = [];

  // FR-BUG-02: Hasan links ECOM-125 to ECOM-101.
  const bug125 = ecomByNumber.get(125);
  const story101 = ecomByNumber.get(101);
  if (bug125 && story101) {
    linkRows.push({
      bugId: bug125.id,
      storyId: story101.id,
      createdBy: userId('hasan@devtrack.local'),
      createdAt: new Date('2026-12-21T10:30:00.000Z'),
    });
  }

  for (const rows of [ecomRows, hrmsRows]) {
    const stories = rows.filter((r) => r.type === 'STORY');
    if (stories.length === 0) continue;
    for (const bug of rows.filter((r) => r.type === 'BUG').slice(0, 12)) {
      if (linkRows.some((l) => l.bugId === bug.id)) continue;
      const story = stories[Math.floor(random() * stories.length)];
      linkRows.push({
        bugId: bug.id,
        storyId: story.id,
        createdBy: userId('hasan@devtrack.local'),
        createdAt: clamp(addDays(bug.createdAt, 1), NOW),
      });
    }
  }
  await prisma.issueLink.createMany({ data: linkRows });

  // --- Comments -------------------------------------------------------------

  await prisma.comment.createMany({
    data: buildComments(ecomByNumber, ecomTimelines, ecomSpecs),
  });

  // --- Activity -------------------------------------------------------------

  await prisma.activity.createMany({ data: activityRows });

  await report();
  await selfCheck();
}

// ---------------------------------------------------------------------------
// Issue construction
// ---------------------------------------------------------------------------

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/**
 * Pins the issues the SRS scenarios name by key. Everything else is generated from
 * the PRNG so the bulk of the 160 issues stays deterministic but varied.
 */
const ECOM_PINS: Record<number, Partial<IssueSpec>> = {
  101: {
    type: 'STORY',
    title: 'Customer registration',
    pinStatus: 'IN_PROGRESS',
    priority: 'HIGH',
    storyPoints: 5,
    assigneeEmail: 'karim@devtrack.local',
    pinVersion: 8,
  },
  102: {
    type: 'TASK',
    title: 'Set up email templates',
    pinStatus: 'IN_REVIEW',
    priority: 'MEDIUM',
    storyPoints: 3,
    assigneeEmail: 'nila@devtrack.local',
  },
  105: {
    type: 'STORY',
    title: 'Checkout payment integration',
    pinStatus: 'DONE',
    priority: 'HIGH',
    storyPoints: 8,
    assigneeEmail: 'karim@devtrack.local',
  },
  120: {
    type: 'STORY',
    title: 'Coupon and discount engine',
    pinStatus: 'TO_DO',
    priority: 'HIGH',
    storyPoints: 5,
    assigneeEmail: 'tomal@devtrack.local',
  },
  125: {
    type: 'BUG',
    title: 'Duplicate registration allowed',
    pinStatus: 'IN_REVIEW',
    priority: 'HIGH',
    storyPoints: 3,
    assigneeEmail: 'karim@devtrack.local',
    reporterEmail: 'hasan@devtrack.local',
    sendBack: true,
  },
  130: {
    type: 'TASK',
    title: 'Order confirmation email',
    pinStatus: 'TO_DO',
    priority: 'MEDIUM',
    storyPoints: 3,
    assigneeEmail: 'farhana@devtrack.local',
  },
};

/**
 * Creation windows, grouped by issue number. Each group ends before the planning date
 * of the sprint its issues belong to, so no issue is ever added to a sprint before it
 * exists. Groups are sequential, so keys stay ordered by created_at (BR-05).
 */
const CREATION_WINDOWS = {
  ECOM: [
    { upTo: 20, from: '2026-11-01T09:00:00.000Z', to: '2026-11-04T18:00:00.000Z' },
    { upTo: 45, from: '2026-11-05T09:00:00.000Z', to: '2026-11-18T18:00:00.000Z' },
    { upTo: 80, from: '2026-11-19T09:00:00.000Z', to: '2026-12-02T18:00:00.000Z' },
    { upTo: 130, from: '2026-12-03T09:00:00.000Z', to: '2026-12-16T18:00:00.000Z' },
    { upTo: 160, from: '2026-12-17T09:00:00.000Z', to: '2026-12-24T18:00:00.000Z' },
  ],
  HRMS: [
    { upTo: 14, from: '2026-11-05T09:00:00.000Z', to: '2026-11-18T18:00:00.000Z' },
    { upTo: 28, from: '2026-11-19T09:00:00.000Z', to: '2026-12-02T18:00:00.000Z' },
    { upTo: 40, from: '2026-12-03T09:00:00.000Z', to: '2026-12-16T18:00:00.000Z' },
  ],
} as const;

function createdAtFor(projectKey: keyof typeof CREATION_WINDOWS, number: number): Date {
  const windows = CREATION_WINDOWS[projectKey];
  const found = windows.findIndex((w) => number <= w.upTo);
  const index = found === -1 ? windows.length - 1 : found;
  const window = windows[index];
  const first = index === 0 ? 1 : windows[index - 1].upTo + 1;
  const count = window.upTo - first + 1;

  const from = new Date(window.from).getTime();
  const to = new Date(window.to).getTime();
  const offset = Math.floor(((number - first) / Math.max(count - 1, 1)) * (to - from));
  return new Date(from + offset);
}

function buildEcomIssues(): IssueSpec[] {
  const assignees = [
    'karim@devtrack.local',
    'hasan@devtrack.local',
    'nila@devtrack.local',
    'tomal@devtrack.local',
    'rashed@devtrack.local',
    'farhana@devtrack.local',
    'imtiaz@devtrack.local',
    'shafiq@devtrack.local',
  ];

  const specs: IssueSpec[] = [];

  for (let number = 1; number <= 160; number += 1) {
    const pin = ECOM_PINS[number];
    const isBug = pin?.type === 'BUG' || (!pin && random() < 0.3);

    specs.push({
      number,
      type: pin?.type ?? (isBug ? 'BUG' : random() < 0.4 ? 'STORY' : 'TASK'),
      title:
        pin?.title ??
        (isBug
          ? `${pick(BUG_TITLES)} (${number})`
          : `${ECOM_TITLES[(number - 1) % ECOM_TITLES.length]} ${romanise(Math.floor((number - 1) / ECOM_TITLES.length) + 1)}`),
      priority: pin?.priority ?? pick(PRIORITIES),
      storyPoints: pin?.storyPoints ?? (random() < 0.12 ? null : pick(POINTS)),
      assigneeEmail: pin?.assigneeEmail ?? (random() < 0.08 ? null : pick(assignees)),
      reporterEmail: pin?.reporterEmail ?? 'rahim@devtrack.local',
      createdAt: createdAtFor('ECOM', number),
      pinStatus: pin?.pinStatus,
      pinVersion: pin?.pinVersion,
      sendBack: pin?.sendBack,
    });
  }

  return specs;
}

function buildHrmsIssues(): IssueSpec[] {
  const assignees = [
    'karim@devtrack.local',
    'nila@devtrack.local',
    'tomal@devtrack.local',
    'rashed@devtrack.local',
    'farhana@devtrack.local',
    'imtiaz@devtrack.local',
    'shafiq@devtrack.local',
  ];

  const specs: IssueSpec[] = [];

  for (let number = 1; number <= 40; number += 1) {
    const isBug = random() < 0.22;
    specs.push({
      number,
      type: isBug ? 'BUG' : random() < 0.45 ? 'STORY' : 'TASK',
      title: isBug
        ? `${pick(BUG_TITLES)} (HR ${number})`
        : `${HRMS_TITLES[(number - 1) % HRMS_TITLES.length]} ${romanise(Math.floor((number - 1) / HRMS_TITLES.length) + 1)}`,
      priority: pick(PRIORITIES),
      storyPoints: random() < 0.15 ? null : pick(POINTS),
      assigneeEmail: random() < 0.08 ? null : pick(assignees),
      reporterEmail: 'sadia@devtrack.local',
      createdAt: createdAtFor('HRMS', number),
    });
  }

  return specs;
}

function romanise(n: number): string {
  return n <= 1 ? '' : `(${['I', 'II', 'III', 'IV', 'V'][Math.min(n - 2, 4)]})`;
}

// ---------------------------------------------------------------------------
// Timeline resolution
// ---------------------------------------------------------------------------

/**
 * Works out when each issue joined its sprint and the window its status may change in.
 * An issue that is in no sprint is backlog: it may change status any time up to NOW.
 */
function buildContexts(sprints: SprintSpec[], specs: IssueSpec[]): Map<number, IssueContext> {
  const contexts = new Map<number, IssueContext>();

  for (const sprint of sprints) {
    const startDate = dateOnly(sprint.start);
    const endDate = addDays(startDate, 13);
    const plannedAt = dateOnly(sprint.plannedAt);
    const closedAt = addDays(endDate, 1);

    const kind: ContextKind =
      sprint.status === 'CLOSED' ? 'closed' : sprint.status === 'ACTIVE' ? 'active' : 'planned';

    const windowEnd =
      kind === 'closed' ? closedAt : kind === 'active' ? clamp(endDate, NOW) : NOW;

    for (const number of sprint.atStart) {
      const spec = specs.find((s) => s.number === number);
      if (!spec) continue;
      // Added during planning, never before the issue existed.
      const jitter = Math.floor(random() * 2 * DAY);
      const addedAt = new Date(
        Math.min(
          Math.max(plannedAt.getTime() + jitter, spec.createdAt.getTime() + HOUR),
          startDate.getTime(),
          NOW.getTime(),
        ),
      );
      contexts.set(number, { kind, addedAt, windowEnd });
    }

    for (const number of sprint.afterStart) {
      const spec = specs.find((s) => s.number === number);
      if (!spec) continue;
      // FR-SPR-06: added after the sprint started, so it counts as scope change.
      const jitter = Math.floor(random() * 2 * DAY);
      const addedAt = new Date(
        Math.min(
          Math.max(startDate.getTime() + 4 * DAY + jitter, spec.createdAt.getTime() + HOUR),
          windowEnd.getTime(),
        ),
      );
      contexts.set(number, { kind, addedAt, windowEnd });
    }
  }

  for (const spec of specs) {
    if (!contexts.has(spec.number)) {
      contexts.set(spec.number, { kind: 'backlog', addedAt: null, windowEnd: NOW });
    }
  }

  return contexts;
}

function pickStatus(kind: ContextKind): Status {
  // Nothing is worked on in a sprint that has not started.
  if (kind === 'planned') return 'TO_DO';

  const roll = random();
  if (kind === 'closed') {
    if (roll < 0.25) return 'TO_DO';
    if (roll < 0.5) return 'IN_PROGRESS';
    if (roll < 0.68) return 'IN_REVIEW';
    return 'DONE';
  }
  if (roll < 0.34) return 'TO_DO';
  if (roll < 0.62) return 'IN_PROGRESS';
  if (roll < 0.8) return 'IN_REVIEW';
  return 'DONE';
}

function resolveTimeline(spec: IssueSpec, context: IssueContext): Timeline {
  const status = spec.pinStatus ?? pickStatus(context.kind);
  const path = spec.sendBack ? SEND_BACK_PATH : STATUS_PATH[status];

  const windowStart = new Date(
    Math.max(spec.createdAt.getTime(), context.addedAt?.getTime() ?? 0),
  );
  const windowEnd = context.windowEnd;

  const transitions: Transition[] = [];
  if (path.length > 1) {
    const span = Math.max(windowEnd.getTime() - windowStart.getTime(), HOUR * path.length);
    const step = Math.floor(span / path.length);

    for (let i = 1; i < path.length; i += 1) {
      const at = clamp(new Date(windowStart.getTime() + step * i), windowEnd);
      // FR-BUG-03: the send-back is done by the reporter (QA), not the assignee.
      const isSendBack = spec.sendBack === true && i === SEND_BACK_INDEX;
      transitions.push({
        from: path[i - 1],
        to: path[i],
        at,
        actorEmail: isSendBack ? spec.reporterEmail : (spec.assigneeEmail ?? spec.reporterEmail),
      });
    }
  }

  const last = transitions[transitions.length - 1];
  return {
    status,
    transitions,
    doneAt: status === 'DONE' && last ? last.at : null,
    updatedAt: last?.at ?? spec.createdAt,
  };
}

function toIssueRow(spec: IssueSpec, projectId: bigint, timeline: Timeline) {
  return {
    projectId,
    number: spec.number,
    type: spec.type,
    title: spec.title.trim().slice(0, 200),
    description: `Seeded ${spec.type.toLowerCase()} for the Stacklist demo dataset.`,
    status: timeline.status,
    priority: spec.priority,
    storyPoints: spec.storyPoints,
    assigneeId: spec.assigneeEmail ? userId(spec.assigneeEmail) : null,
    reporterId: userId(spec.reporterEmail),
    backlogRank: new Prisma.Decimal(spec.number * 1000),
    // Optimistic-locking counter: one bump per recorded update.
    version: spec.pinVersion ?? 1 + timeline.transitions.length,
    createdAt: spec.createdAt,
    updatedAt: timeline.updatedAt,
    doneAt: timeline.doneAt,
  };
}

// ---------------------------------------------------------------------------
// Sprint seeding
// ---------------------------------------------------------------------------

interface IssueRow {
  id: bigint;
  number: number;
  projectId: bigint;
  storyPoints: number | null;
  status: string;
  createdAt: Date;
}

async function seedSprints(
  project: { id: bigint; key: string },
  sprints: SprintSpec[],
  issuesByNumber: Map<number, IssueRow>,
  contexts: Map<number, IssueContext>,
  timelines: Map<number, Timeline>,
  activityRows: Prisma.ActivityCreateManyInput[],
) {
  const managerEmail = project.key === 'ECOM' ? 'rahim@devtrack.local' : 'sadia@devtrack.local';

  for (const spec of sprints) {
    const startDate = dateOnly(spec.start);
    const endDate = addDays(startDate, 13);
    const plannedAt = dateOnly(spec.plannedAt);
    const isClosed = spec.status === 'CLOSED';
    const isActive = spec.status === 'ACTIVE';
    const closedAt = isClosed ? addDays(endDate, 1) : null;

    const allNumbers = [...spec.atStart, ...spec.afterStart];

    // BR-09: committed points are frozen at start and exclude later additions.
    const committedPoints = spec.status === 'PLANNED' ? null : sumPoints(spec.atStart, issuesByNumber);
    // BR-08: completed counts only issues currently Done.
    const completedPoints = isClosed ? sumDonePoints(allNumbers, issuesByNumber) : null;

    const sprint = await prisma.sprint.create({
      data: {
        projectId: project.id,
        name: spec.name,
        goal: spec.goal,
        startDate,
        endDate,
        status: spec.status,
        committedPoints,
        completedPoints,
        startedAt: spec.status === 'PLANNED' ? null : startDate,
        closedAt,
      },
    });

    activityRows.push({
      projectId: project.id,
      entityType: 'SPRINT',
      entityId: sprint.id,
      actorId: userId(managerEmail),
      action: 'CREATED',
      createdAt: plannedAt,
    });

    if (spec.status !== 'PLANNED') {
      activityRows.push({
        projectId: project.id,
        entityType: 'SPRINT',
        entityId: sprint.id,
        actorId: userId(managerEmail),
        action: 'SPRINT_STARTED',
        createdAt: startDate,
      });
    }

    for (const number of allNumbers) {
      const issue = issuesByNumber.get(number);
      const context = contexts.get(number);
      const timeline = timelines.get(number);
      if (!issue || !context || !timeline) continue;

      const addedAfterStart = spec.afterStart.includes(number);
      const addedAt = context.addedAt ?? startDate;

      // BR-10: closing returns every issue not in Done to the backlog; Done issues stay.
      const returnedToBacklog = isClosed && issue.status !== 'DONE';

      await prisma.sprintIssue.create({
        data: {
          sprintId: sprint.id,
          issueId: issue.id,
          isOpen: !isClosed,
          addedAfterStart,
          addedAt,
          removedAt: returnedToBacklog ? closedAt : null,
        },
      });
    }

    if (isClosed) {
      activityRows.push({
        projectId: project.id,
        entityType: 'SPRINT',
        entityId: sprint.id,
        actorId: userId(managerEmail),
        action: 'SPRINT_CLOSED',
        createdAt: closedAt!,
      });
    }

    console.log(
      `  ${project.key} ${spec.name.padEnd(15)} ${spec.status.padEnd(8)} ` +
        `committed=${committedPoints ?? '-'} after-start=+${sumPoints(spec.afterStart, issuesByNumber)} completed=${completedPoints ?? '-'}`,
    );
  }

  // Issue activity: creation plus every status change, each inside its window.
  for (const [number, issue] of issuesByNumber) {
    const timeline = timelines.get(number);
    if (!timeline) continue;

    activityRows.push({
      projectId: issue.projectId,
      entityType: 'ISSUE',
      entityId: issue.id,
      actorId: userId(managerEmail),
      action: 'CREATED',
      createdAt: issue.createdAt,
    });

    for (const transition of timeline.transitions) {
      activityRows.push({
        projectId: issue.projectId,
        entityType: 'ISSUE',
        entityId: issue.id,
        actorId: userId(transition.actorEmail),
        action: 'FIELD_CHANGED',
        field: 'status',
        oldValue: transition.from,
        newValue: transition.to,
        createdAt: transition.at,
      });
    }
  }
}

function sumPoints(numbers: number[], issuesByNumber: Map<number, IssueRow>): number {
  return numbers.reduce((total, n) => total + (issuesByNumber.get(n)?.storyPoints ?? 0), 0);
}

function sumDonePoints(numbers: number[], issuesByNumber: Map<number, IssueRow>): number {
  return numbers.reduce((total, n) => {
    const issue = issuesByNumber.get(n);
    if (!issue || issue.status !== 'DONE') return total;
    return total + (issue.storyPoints ?? 0);
  }, 0);
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

function buildComments(
  ecomByNumber: Map<number, IssueRow>,
  timelines: Map<number, Timeline>,
  specs: IssueSpec[],
): Prisma.CommentCreateManyInput[] {
  const rows: Prisma.CommentCreateManyInput[] = [];
  const bug125 = ecomByNumber.get(125);
  const story101 = ecomByNumber.get(101);

  // FR-COL-01: comments show author and time, newest last. Dates are tied to the
  // issue's own timeline so they never contradict its status history.
  const bugSpec = specs.find((s) => s.number === 125);
  const bugTimeline = timelines.get(125);
  if (bug125 && bugSpec && bugTimeline) {
    const readyForRetest = bugTimeline.transitions[1];
    const sentBack = bugTimeline.transitions[SEND_BACK_INDEX - 1];

    rows.push(
      {
        issueId: bug125.id,
        authorId: userId('hasan@devtrack.local'),
        body: 'Repro steps updated',
        createdAt: clamp(addDays(bugSpec.createdAt, 1), NOW),
      },
      {
        issueId: bug125.id,
        authorId: userId('karim@devtrack.local'),
        body: 'Fix deployed to staging, ready for retest.',
        createdAt: clamp(new Date(readyForRetest.at.getTime() + 30 * 60 * 1000), NOW),
      },
      // FR-BUG-03: QA sends the fix back.
      {
        issueId: bug125.id,
        authorId: userId('hasan@devtrack.local'),
        body: 'Still reproducible on Firefox',
        createdAt: clamp(new Date(sentBack.at.getTime() + 15 * 60 * 1000), NOW),
      },
    );
  }

  const storySpec = specs.find((s) => s.number === 101);
  const storyTimeline = timelines.get(101);
  if (story101 && storySpec && storyTimeline) {
    const base = storyTimeline.transitions[0]?.at ?? storySpec.createdAt;
    rows.push(
      {
        issueId: story101.id,
        authorId: userId('rahim@devtrack.local'),
        body: 'Registration must reject duplicate emails case-insensitively.',
        createdAt: clamp(new Date(base.getTime() + 2 * HOUR), NOW),
      },
      {
        issueId: story101.id,
        authorId: userId('karim@devtrack.local'),
        body: 'Unique index on lower(email) added in this branch.',
        createdAt: clamp(new Date(base.getTime() + 26 * HOUR), NOW),
        // FR-COL-02: an edit inside the 15-minute window is marked.
        editedAt: clamp(new Date(base.getTime() + 26 * HOUR + 5 * 60 * 1000), NOW),
      },
    );
  }

  return rows;
}

// ---------------------------------------------------------------------------
// Summary and self-check
// ---------------------------------------------------------------------------

async function report() {
  const [users, projects, issues, bugs, sprints, comments, activities] = await Promise.all([
    prisma.user.count(),
    prisma.project.count(),
    prisma.issue.count(),
    prisma.issue.count({ where: { type: 'BUG' } }),
    prisma.sprint.count(),
    prisma.comment.count(),
    prisma.activity.count(),
  ]);

  const activeSprints = await prisma.sprint.findMany({
    where: { status: 'ACTIVE' },
    include: { project: { select: { key: true } }, issues: { where: { isOpen: true } } },
  });

  console.log('\nSeed complete');
  console.log(`  users ${users}  projects ${projects}  issues ${issues} (bugs ${bugs})`);
  console.log(`  sprints ${sprints}  comments ${comments}  activities ${activities}`);
  for (const sprint of activeSprints) {
    console.log(
      `  ACTIVE ${sprint.project.key} "${sprint.name}" committed=${sprint.committedPoints} cards=${sprint.issues.length}`,
    );
  }
  console.log(`\n  All seeded accounts use the password: ${SEED_PASSWORD}`);
}

/** Fails the run if the dataset stops being internally consistent. */
async function selfCheck() {
  const problems: string[] = [];

  const future = async (label: string, sql: string) => {
    const rows = await prisma.$queryRawUnsafe<{ n: bigint }[]>(sql);
    const count = Number(rows[0].n);
    if (count > 0) problems.push(`${count} ${label} dated after NOW`);
  };

  await future('activities', `SELECT count(*) AS n FROM activities WHERE created_at > '${NOW.toISOString()}'`);
  await future('issues', `SELECT count(*) AS n FROM issues WHERE created_at > '${NOW.toISOString()}' OR done_at > '${NOW.toISOString()}'`);
  await future('comments', `SELECT count(*) AS n FROM comments WHERE created_at > '${NOW.toISOString()}'`);
  await future('sprint_issues', `SELECT count(*) AS n FROM sprint_issues WHERE added_at > '${NOW.toISOString()}'`);

  const doneBeforeSprint = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`
    SELECT count(*) AS n
    FROM issues i
    JOIN sprint_issues si ON si.issue_id = i.id
    JOIN sprints s ON s.id = si.sprint_id
    WHERE i.done_at IS NOT NULL AND i.done_at < s.start_date
  `);
  if (Number(doneBeforeSprint[0].n) > 0) {
    problems.push(`${doneBeforeSprint[0].n} issues marked Done before their sprint started`);
  }

  const addedBeforeCreated = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`
    SELECT count(*) AS n
    FROM sprint_issues si JOIN issues i ON i.id = si.issue_id
    WHERE si.added_at < i.created_at
  `);
  if (Number(addedBeforeCreated[0].n) > 0) {
    problems.push(`${addedBeforeCreated[0].n} issues joined a sprint before they existed`);
  }

  const ecomCount = await prisma.issue.count({ where: { project: { key: 'ECOM' } } });
  if (ecomCount !== 160) problems.push(`ECOM has ${ecomCount} issues, FR-ISS-06 expects 160`);

  const activeSprint = await prisma.sprint.findFirst({
    where: { project: { key: 'ECOM' }, status: 'ACTIVE' },
  });
  if (activeSprint?.committedPoints !== 16) {
    problems.push(`ECOM active sprint committed ${activeSprint?.committedPoints}, FR-SPR-02 expects 16`);
  }

  if (problems.length > 0) {
    console.error('\nSeed self-check FAILED:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return;
  }

  console.log('  self-check passed: no future dates, timelines coherent, SRS fixtures intact');
}

// ---------------------------------------------------------------------------
// Env
// ---------------------------------------------------------------------------

/**
 * Prisma Client does not read .env (only the Prisma CLI does), so the seed loads it
 * itself. Avoids adding a dotenv dependency for one file.
 */
function loadEnvFile() {
  if (process.env.DIRECT_DATABASE_URL) return;
  const path = join(__dirname, '..', '.env');
  try {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!match || match[1].startsWith('#')) continue;
      process.env[match[1]] ??= match[2].replace(/^["']|["']$/g, '');
    }
  } catch {
    // No .env: rely on the ambient environment.
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
