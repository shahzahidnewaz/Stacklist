// Deterministic seed data.
//
// SRS 2.3: "Seed data per BRD §9: 1 admin, 2 project managers, ~8 team members,
// 2 projects, ~150 issues across sprints." FR-ISS-06 pins ECOM at 160 issues.
//
// Everything here is derived from fixed constants and a seeded PRNG — no Date.now(),
// no Math.random() — so the dataset is identical on every run and the dashboard
// figures in FR-RPT-03 can be asserted as constants.
//
// Connects as the schema owner: the runtime role has no DELETE on activities (FR-ACT-02).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient, Prisma } from '@prisma/client';
import { hash } from '@node-rs/argon2';

loadEnvFile();

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
});

// ---------------------------------------------------------------------------
// Fixed clock
// ---------------------------------------------------------------------------

/** All seeded data is strictly before this instant. */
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
// Shape helpers
// ---------------------------------------------------------------------------

type Status = 'TO_DO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';

/** Status path each issue walks, per the transition table in SRS 4.1. */
const STATUS_PATH: Record<Status, Status[]> = {
  TO_DO: ['TO_DO'],
  IN_PROGRESS: ['TO_DO', 'IN_PROGRESS'],
  IN_REVIEW: ['TO_DO', 'IN_PROGRESS', 'IN_REVIEW'],
  DONE: ['TO_DO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'],
};

interface SprintSpec {
  name: string;
  goal: string;
  start: string;
  status: 'PLANNED' | 'ACTIVE' | 'CLOSED';
  /** Issue numbers present when the sprint started. */
  atStart: number[];
  /** Issue numbers added mid-sprint (FR-SPR-06 scope change). */
  afterStart: number[];
}

const dateOnly = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

interface IssueSpec {
  number: number;
  type: 'STORY' | 'TASK' | 'BUG';
  title: string;
  status: Status;
  priority: (typeof PRIORITIES)[number];
  storyPoints: number | null;
  assigneeEmail: string | null;
  reporterEmail: string;
  createdAt: Date;
  /** Overrides for the pinned scenario issues. */
  version?: number;
  sendBack?: boolean;
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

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

  const usersByEmail = new Map<string, { id: bigint; email: string }>();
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
    usersByEmail.set(u.email, created);
    userIdByEmail.set(u.email, created.id);
  }

  const userId = (email: string) => {
    const user = usersByEmail.get(email);
    if (!user) throw new Error(`Unknown seed user ${email}`);
    return user.id;
  };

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

  // --- Sprints --------------------------------------------------------------
  // 14 calendar days, start Sunday, end = start + 13 (SRS 5.2 CHECK).
  // "ECOM Sprint 1" starts 2026-11-08 exactly as FR-SPR-01 specifies.

  const ecomSprints: SprintSpec[] = [
    {
      name: 'ECOM Sprint 1',
      goal: 'Stand up the storefront shell and customer registration.',
      start: '2026-11-08',
      status: 'CLOSED',
      atStart: range(1, 20),
      afterStart: [],
    },
    {
      name: 'ECOM Sprint 2',
      goal: 'Catalogue browsing, search and the shopping cart.',
      start: '2026-11-22',
      status: 'CLOSED',
      atStart: range(21, 45),
      afterStart: [],
    },
    {
      name: 'ECOM Sprint 3',
      goal: 'Checkout, payment integration and order history.',
      start: '2026-12-06',
      status: 'CLOSED',
      atStart: range(46, 80),
      afterStart: [81],
    },
    {
      name: 'ECOM Sprint 4',
      goal: 'Harden checkout, close out registration defects and ship order emails.',
      start: '2026-12-20',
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
      status: 'PLANNED',
      atStart: range(131, 145),
      afterStart: [],
    },
  ];

  const hrmsSprints: SprintSpec[] = [
    {
      name: 'HRMS Sprint 1',
      goal: 'Employee directory and onboarding checklist.',
      start: '2026-11-22',
      status: 'CLOSED',
      atStart: range(1, 14),
      afterStart: [],
    },
    {
      name: 'HRMS Sprint 2',
      goal: 'Leave and attendance workflows.',
      start: '2026-12-06',
      status: 'CLOSED',
      atStart: range(15, 28),
      afterStart: [],
    },
    {
      name: 'HRMS Sprint 3',
      goal: 'Payroll preview and approval queue.',
      start: '2026-12-20',
      status: 'ACTIVE',
      atStart: range(29, 36),
      afterStart: [],
    },
  ];

  // --- Issues ---------------------------------------------------------------

  const ecomIssues = buildEcomIssues();
  const hrmsIssues = buildHrmsIssues();

  await prisma.issue.createMany({
    data: [
      ...ecomIssues.map((i) => toIssueRow(i, ecom.id)),
      ...hrmsIssues.map((i) => toIssueRow(i, hrms.id)),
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

  await seedSprints(ecom, ecomSprints, ecomByNumber, ecomIssues, userId, activityRows);
  await seedSprints(hrms, hrmsSprints, hrmsByNumber, hrmsIssues, userId, activityRows);

  // Activity for issues that never entered a sprint.
  for (const [rows, specs] of [
    [ecomRows, ecomIssues],
    [hrmsRows, hrmsIssues],
  ] as const) {
    for (const row of rows) {
      const spec = specs.find((s) => s.number === row.number);
      if (!spec) continue;
      activityRows.push({
        projectId: row.projectId,
        entityType: 'ISSUE',
        entityId: row.id,
        actorId: userId(spec.reporterEmail),
        action: 'CREATED',
        createdAt: spec.createdAt,
      });
    }
  }

  // --- Bug details ----------------------------------------------------------
  // FR-BUG-01: the bug-only fields are mandatory, so every BUG gets a row.

  const bugRows: Prisma.BugDetailsCreateManyInput[] = [];
  for (const [rows, specs] of [
    [ecomRows, ecomIssues],
    [hrmsRows, hrmsIssues],
  ] as const) {
    for (const row of rows) {
      if (row.type !== 'BUG') continue;
      const spec = specs.find((s) => s.number === row.number);
      const severity = spec?.number === 125 ? 'MAJOR' : pick(SEVERITIES);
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
        severity,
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
        createdAt: addDays(bug.createdAt, 1),
      });
    }
  }
  await prisma.issueLink.createMany({ data: linkRows });

  // --- Comments -------------------------------------------------------------

  await prisma.comment.createMany({ data: buildComments(ecomByNumber, userId) });

  // --- Activity -------------------------------------------------------------

  await prisma.activity.createMany({ data: activityRows });

  await report();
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
    status: 'IN_PROGRESS',
    priority: 'HIGH',
    storyPoints: 5,
    assigneeEmail: 'karim@devtrack.local',
    version: 8,
  },
  102: {
    type: 'TASK',
    title: 'Set up email templates',
    status: 'IN_REVIEW',
    priority: 'MEDIUM',
    storyPoints: 3,
    assigneeEmail: 'nila@devtrack.local',
  },
  105: {
    type: 'STORY',
    title: 'Checkout payment integration',
    status: 'DONE',
    priority: 'HIGH',
    storyPoints: 8,
    assigneeEmail: 'karim@devtrack.local',
  },
  120: {
    type: 'STORY',
    title: 'Coupon and discount engine',
    status: 'TO_DO',
    priority: 'HIGH',
    storyPoints: 5,
    assigneeEmail: 'tomal@devtrack.local',
  },
  125: {
    type: 'BUG',
    title: 'Duplicate registration allowed',
    status: 'IN_REVIEW',
    priority: 'HIGH',
    storyPoints: 3,
    assigneeEmail: 'karim@devtrack.local',
    reporterEmail: 'hasan@devtrack.local',
    sendBack: true,
  },
  130: {
    type: 'TASK',
    title: 'Order confirmation email',
    status: 'TO_DO',
    priority: 'MEDIUM',
    storyPoints: 3,
    assigneeEmail: 'farhana@devtrack.local',
  },
};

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

  // Spread creation over 2026-11-01 .. 2026-12-24, strictly increasing by key so
  // BR-05 (keys sequential, never reused) holds against created_at too.
  const first = new Date('2026-11-01T09:00:00.000Z');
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
      status: pin?.status ?? pickWeightedStatus(),
      priority: pin?.priority ?? pick(PRIORITIES),
      storyPoints: pin?.storyPoints ?? (random() < 0.12 ? null : pick(POINTS)),
      assigneeEmail: pin?.assigneeEmail ?? (random() < 0.08 ? null : pick(assignees)),
      reporterEmail: pin?.reporterEmail ?? 'rahim@devtrack.local',
      createdAt: new Date(first.getTime() + (number - 1) * 8 * HOUR),
      version: pin?.version,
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

  const first = new Date('2026-11-05T09:00:00.000Z');
  const specs: IssueSpec[] = [];

  for (let number = 1; number <= 40; number += 1) {
    const isBug = random() < 0.22;
    specs.push({
      number,
      type: isBug ? 'BUG' : random() < 0.45 ? 'STORY' : 'TASK',
      title: isBug
        ? `${pick(BUG_TITLES)} (HR ${number})`
        : `${HRMS_TITLES[(number - 1) % HRMS_TITLES.length]} ${romanise(Math.floor((number - 1) / HRMS_TITLES.length) + 1)}`,
      status: pickWeightedStatus(),
      priority: pick(PRIORITIES),
      storyPoints: random() < 0.15 ? null : pick(POINTS),
      assigneeEmail: random() < 0.08 ? null : pick(assignees),
      reporterEmail: 'sadia@devtrack.local',
      createdAt: new Date(first.getTime() + (number - 1) * 30 * HOUR),
    });
  }

  return specs;
}

function pickWeightedStatus(): Status {
  const roll = random();
  if (roll < 0.34) return 'TO_DO';
  if (roll < 0.62) return 'IN_PROGRESS';
  if (roll < 0.78) return 'IN_REVIEW';
  return 'DONE';
}

function romanise(n: number): string {
  return n <= 1 ? '' : `(${['I', 'II', 'III', 'IV', 'V', 'VI'][Math.min(n - 2, 4)]})`;
}

function toIssueRow(spec: IssueSpec, projectId: bigint) {
  const path = STATUS_PATH[spec.status];
  const doneAt =
    spec.status === 'DONE' ? new Date(Math.min(NOW.getTime(), spec.createdAt.getTime() + 12 * DAY)) : null;

  return {
    projectId,
    number: spec.number,
    type: spec.type,
    title: spec.title.slice(0, 200),
    description: `Seeded ${spec.type.toLowerCase()} for the Stacklist demo dataset.`,
    status: spec.status,
    priority: spec.priority,
    storyPoints: spec.storyPoints,
    assigneeId: spec.assigneeEmail ? lookupUserId(spec.assigneeEmail) : null,
    reporterId: lookupUserId(spec.reporterEmail),
    backlogRank: new Prisma.Decimal(spec.number * 1000),
    version: spec.version ?? path.length,
    createdAt: spec.createdAt,
    updatedAt: doneAt ?? spec.createdAt,
    doneAt,
  };
}

// Set during user creation; createMany cannot return rows.
const userIdByEmail = new Map<string, bigint>();
function lookupUserId(email: string): bigint {
  const id = userIdByEmail.get(email);
  if (id === undefined) throw new Error(`Unknown seed user ${email}`);
  return id;
}

// ---------------------------------------------------------------------------
// Sprint seeding
// ---------------------------------------------------------------------------

async function seedSprints(
  project: { id: bigint; key: string },
  sprints: SprintSpec[],
  issuesByNumber: Map<number, { id: bigint; number: number; storyPoints: number | null; status: string }>,
  specs: IssueSpec[],
  userId: (email: string) => bigint,
  activityRows: Prisma.ActivityCreateManyInput[],
) {
  const managerEmail = project.key === 'ECOM' ? 'rahim@devtrack.local' : 'sadia@devtrack.local';

  for (const spec of sprints) {
    const startDate = dateOnly(spec.start);
    const endDate = addDays(startDate, 13);
    const isClosed = spec.status === 'CLOSED';
    const isActive = spec.status === 'ACTIVE';

    const allNumbers = [...spec.atStart, ...spec.afterStart];
    const atStartPoints = sumPoints(spec.atStart, issuesByNumber);
    const afterStartPoints = sumPoints(spec.afterStart, issuesByNumber);

    // BR-09: committed points are frozen at start and exclude later additions.
    const committedPoints = spec.status === 'PLANNED' ? null : atStartPoints;
    // BR-08: completed counts only issues currently Done.
    const completedPoints = isClosed ? sumDonePoints(allNumbers, issuesByNumber) : null;

    const startedAt = spec.status === 'PLANNED' ? null : startDate;
    const closedAt = isClosed ? addDays(endDate, 1) : null;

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
        startedAt,
        closedAt,
      },
    });

    activityRows.push({
      projectId: project.id,
      entityType: 'SPRINT',
      entityId: sprint.id,
      actorId: userId(managerEmail),
      action: 'CREATED',
      createdAt: addDays(startDate, -3),
    });

    if (isActive) {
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
      const issueSpec = specs.find((s) => s.number === number);
      if (!issue || !issueSpec) continue;

      const addedAfterStart = spec.afterStart.includes(number);
      const addedAt = addedAfterStart ? addDays(startDate, 4) : startDate;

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

      // Status history inside the sprint window, so the burndown can be read back
      // from activities (SRS 5.2 burndown rule).
      const windowStart = new Date(Math.max(addedAt.getTime(), issueSpec.createdAt.getTime()));
      const windowEnd = isClosed ? closedAt! : new Date(Math.min(NOW.getTime(), endDate.getTime()));
      pushStatusHistory(
        activityRows,
        project.id,
        issue.id,
        issueSpec,
        userId,
        windowStart,
        windowEnd,
      );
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
        `committed=${committedPoints ?? '-'} after-start=+${afterStartPoints} completed=${completedPoints ?? '-'}`,
    );
  }
}

function sumPoints(
  numbers: number[],
  issuesByNumber: Map<number, { storyPoints: number | null }>,
): number {
  return numbers.reduce((total, n) => total + (issuesByNumber.get(n)?.storyPoints ?? 0), 0);
}

function sumDonePoints(
  numbers: number[],
  issuesByNumber: Map<number, { storyPoints: number | null; status: string }>,
): number {
  return numbers.reduce((total, n) => {
    const issue = issuesByNumber.get(n);
    if (!issue || issue.status !== 'DONE') return total;
    return total + (issue.storyPoints ?? 0);
  }, 0);
}

function pushStatusHistory(
  activityRows: Prisma.ActivityCreateManyInput[],
  projectId: bigint,
  issueId: bigint,
  spec: IssueSpec,
  userId: (email: string) => bigint,
  windowStart: Date,
  windowEnd: Date,
) {
  const path = STATUS_PATH[spec.status];
  if (path.length === 1) return;

  const span = Math.max(windowEnd.getTime() - windowStart.getTime(), HOUR);
  const step = Math.floor(span / path.length);

  // ECOM-125 demonstrates FR-BUG-03: QA sends the fix back before it is verified.
  const sequence: Status[] = spec.sendBack
    ? ['TO_DO', 'IN_PROGRESS', 'IN_REVIEW', 'IN_PROGRESS', 'IN_REVIEW']
    : path;

  const actor = spec.assigneeEmail ?? spec.reporterEmail;

  for (let i = 1; i < sequence.length; i += 1) {
    activityRows.push({
      projectId,
      entityType: 'ISSUE',
      entityId: issueId,
      actorId: userId(spec.sendBack && i === 3 ? 'hasan@devtrack.local' : actor),
      action: 'FIELD_CHANGED',
      field: 'status',
      oldValue: sequence[i - 1],
      newValue: sequence[i],
      createdAt: new Date(windowStart.getTime() + step * i),
    });
  }
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

function buildComments(
  ecomByNumber: Map<number, { id: bigint }>,
  userId: (email: string) => bigint,
): Prisma.CommentCreateManyInput[] {
  const rows: Prisma.CommentCreateManyInput[] = [];
  const bug125 = ecomByNumber.get(125);
  const story101 = ecomByNumber.get(101);

  // FR-COL-01: comments show author and time, newest last.
  if (bug125) {
    rows.push(
      {
        issueId: bug125.id,
        authorId: userId('hasan@devtrack.local'),
        body: 'Repro steps updated',
        createdAt: new Date('2026-12-21T11:00:00.000Z'),
      },
      {
        issueId: bug125.id,
        authorId: userId('karim@devtrack.local'),
        body: 'Fix deployed to staging, ready for retest.',
        createdAt: new Date('2026-12-22T15:30:00.000Z'),
      },
      // FR-BUG-03: QA sends the fix back.
      {
        issueId: bug125.id,
        authorId: userId('hasan@devtrack.local'),
        body: 'Still reproducible on Firefox',
        createdAt: new Date('2026-12-23T09:45:00.000Z'),
      },
    );
  }

  if (story101) {
    rows.push(
      {
        issueId: story101.id,
        authorId: userId('rahim@devtrack.local'),
        body: 'Registration must reject duplicate emails case-insensitively.',
        createdAt: new Date('2026-12-20T09:15:00.000Z'),
      },
      {
        issueId: story101.id,
        authorId: userId('karim@devtrack.local'),
        body: 'Unique index on lower(email) added in this branch.',
        createdAt: new Date('2026-12-22T10:20:00.000Z'),
        // FR-COL-02: an edit inside the 15-minute window is marked.
        editedAt: new Date('2026-12-22T10:25:00.000Z'),
      },
    );
  }

  return rows;
}

// ---------------------------------------------------------------------------
// Summary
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
