

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Prisma} from '@prisma/client';
import { PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';

loadEnvFile();

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
});

const NOW = new Date('2026-12-29T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

const SEED_PASSWORD = 'Stacklist2026';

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

const POINTS = [1, 2, 3, 5, 8, 13] as const;
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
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

type Status = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';

const STATUS_PATH: Record<Status, Status[]> = {
  TODO: ['TODO'],
  IN_PROGRESS: ['TODO', 'IN_PROGRESS'],
  IN_REVIEW: ['TODO', 'IN_PROGRESS', 'IN_REVIEW'],
  DONE: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'],
};

const SEND_BACK_PATH: Status[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'IN_PROGRESS', 'IN_REVIEW'];
const SEND_BACK_INDEX = 3;

interface SprintSpec {
  name: string;
  goal: string;
  start: string;

  plannedAt: string;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';

  atStart: number[];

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

  pinStatus?: Status;
  pinVersion?: number;
  sendBack?: boolean;
}

type ContextKind = 'completed' | 'active' | 'planned' | 'backlog';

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

const ECOM_SPRINTS: SprintSpec[] = [
  {
    name: 'ECOM Sprint 1',
    goal: 'Stand up the storefront shell and customer registration.',
    start: '2026-11-08',
    plannedAt: '2026-11-05',
    status: 'COMPLETED',
    atStart: range(1, 20),
    afterStart: [],
  },
  {
    name: 'ECOM Sprint 2',
    goal: 'Catalogue browsing, search and the shopping cart.',
    start: '2026-11-22',
    plannedAt: '2026-11-19',
    status: 'COMPLETED',
    atStart: range(21, 45),
    afterStart: [],
  },
  {
    name: 'ECOM Sprint 3',
    goal: 'Checkout, payment integration and order history.',
    start: '2026-12-06',
    plannedAt: '2026-12-03',
    status: 'COMPLETED',
    atStart: range(46, 80),
    afterStart: [81],
  },
  {
    name: 'ECOM Sprint 4',
    goal: 'Harden checkout, close out registration defects and ship order emails.',
    start: '2026-12-20',
    plannedAt: '2026-12-17',
    status: 'ACTIVE',

    atStart: [101, 102, 105],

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
    status: 'COMPLETED',
    atStart: range(1, 14),
    afterStart: [],
  },
  {
    name: 'HRMS Sprint 2',
    goal: 'Leave and attendance workflows.',
    start: '2026-12-06',
    plannedAt: '2026-12-03',
    status: 'COMPLETED',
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

const userIdByEmail = new Map<string, bigint>();

function userId(email: string): bigint {
  const id = userIdByEmail.get(email);
  if (id === undefined) throw new Error(`Unknown seed user ${email}`);
  return id;
}

async function main() {
  console.log('Seeding Stacklist...');

  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      notifications, chat_messages, feedback, problems, time_logs, attachments,
      checklist_items, activities, comments, issue_links, bug_details,
      sprint_issues, issues, sprints, epics, invitations, project_members,
      organization_members, projects, organizations, refresh_tokens, users
    RESTART IDENTITY CASCADE
  `);

  const passwordHash = await hash(SEED_PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const userSeeds = [
    { email: 'admin@stacklist.local', fullName: 'Nusrat Jahan', role: 'ADMIN' },
    { email: 'rahim@stacklist.local', fullName: 'Rahim Ahmed', role: 'PM' },
    { email: 'sadia@stacklist.local', fullName: 'Sadia Islam', role: 'PM' },
    { email: 'karim@stacklist.local', fullName: 'Karim Hossain', role: 'MEMBER' },
    { email: 'hasan@stacklist.local', fullName: 'Hasan Mahmud', role: 'MEMBER' },
    { email: 'nila@stacklist.local', fullName: 'Nila Akter', role: 'MEMBER' },
    { email: 'tomal@stacklist.local', fullName: 'Tomal Roy', role: 'MEMBER' },
    { email: 'rashed@stacklist.local', fullName: 'Rashedul Islam', role: 'MEMBER' },
    { email: 'farhana@stacklist.local', fullName: 'Farhana Yasmin', role: 'MEMBER' },
    { email: 'imtiaz@stacklist.local', fullName: 'Imtiaz Chowdhury', role: 'MEMBER' },
    { email: 'shafiq@stacklist.local', fullName: 'Shafiq Ahmed', role: 'MEMBER' },
  ] as const;

  for (const u of userSeeds) {
    const created = await prisma.user.create({
      data: {
        email: u.email,
        fullName: u.fullName,
        passwordHash,
        role: u.role,

        mustResetPw: false,
      },
    });
    userIdByEmail.set(u.email, created.id);
  }

  const org = await prisma.organization.create({
    data: { name: 'Acme Digital' },
  });

  await prisma.organizationMember.createMany({
    data: userSeeds.map((u) => ({
      organizationId: org.id,
      userId: userId(u.email),
      role: u.role === 'ADMIN' ? ('OWNER' as const) : ('MEMBER' as const),
    })),
  });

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
      managerId: userId('rahim@stacklist.local'),
      organizationId: org.id,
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
      managerId: userId('sadia@stacklist.local'),
      organizationId: org.id,
      nextIssueNumber: 41,
    },
  });

  const ecomMembers = [
    'rahim@stacklist.local',
    'karim@stacklist.local',
    'hasan@stacklist.local',
    'nila@stacklist.local',
    'tomal@stacklist.local',
    'rashed@stacklist.local',
    'farhana@stacklist.local',
    'imtiaz@stacklist.local',
    'shafiq@stacklist.local',
  ];
  const hrmsMembers = [
    'sadia@stacklist.local',
    'karim@stacklist.local',
    'nila@stacklist.local',
    'tomal@stacklist.local',
    'rashed@stacklist.local',
    'farhana@stacklist.local',
    'imtiaz@stacklist.local',
    'shafiq@stacklist.local',
  ];



  await prisma.projectMember.createMany({
    data: [
      ...ecomMembers.map((email) => ({
        projectId: ecom.id,
        userId: userId(email),
        role: email === 'rahim@stacklist.local' ? ('PM' as const) : ('MEMBER' as const),
      })),
      ...hrmsMembers.map((email) => ({
        projectId: hrms.id,
        userId: userId(email),
        role: email === 'sadia@stacklist.local' ? ('PM' as const) : ('MEMBER' as const),
      })),
    ],
  });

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
      ...ecomSpecs.map((s) => toIssueRow(s, ecom.id, 'ECOM', ecomTimelines.get(s.number)!)),
      ...hrmsSpecs.map((s) => toIssueRow(s, hrms.id, 'HRMS', hrmsTimelines.get(s.number)!)),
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

  const activityRows: Prisma.ActivityCreateManyInput[] = [];

  await seedSprints(ecom, ECOM_SPRINTS, ecomByNumber, ecomContexts, ecomTimelines, activityRows);
  await seedSprints(hrms, HRMS_SPRINTS, hrmsByNumber, hrmsContexts, hrmsTimelines, activityRows);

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

        severity: spec.number === 125 && row.projectId === ecom.id ? 'HIGH' : pick(SEVERITIES),
      });
    }
  }
  await prisma.bugDetails.createMany({ data: bugRows });

  const linkRows: Prisma.IssueLinkCreateManyInput[] = [];

  const bug125 = ecomByNumber.get(125);
  const story101 = ecomByNumber.get(101);
  if (bug125 && story101) {
    linkRows.push({
      fromId: bug125.id,
      toId: story101.id,
      kind: 'RELATES',
      createdAt: new Date('2026-12-21T10:30:00.000Z'),
    });
  }

  for (const rows of [ecomRows, hrmsRows]) {
    const stories = rows.filter((r) => r.type === 'STORY');
    if (stories.length === 0) continue;
    for (const bug of rows.filter((r) => r.type === 'BUG').slice(0, 12)) {
      if (linkRows.some((l) => l.fromId === bug.id)) continue;
      const story = stories[Math.floor(random() * stories.length)];
      linkRows.push({
        fromId: bug.id,
        toId: story.id,
        kind: 'RELATES',
        createdAt: clamp(addDays(bug.createdAt, 1), NOW),
      });
    }
  }
  await prisma.issueLink.createMany({ data: linkRows });

  await prisma.comment.createMany({
    data: buildComments(ecomByNumber, ecomTimelines, ecomSpecs),
  });

  await prisma.activity.createMany({ data: activityRows });

  await report();
  await selfCheck();
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

const ECOM_PINS: Record<number, Partial<IssueSpec>> = {
  101: {
    type: 'STORY',
    title: 'Customer registration',
    pinStatus: 'IN_PROGRESS',
    priority: 'HIGH',
    storyPoints: 5,
    assigneeEmail: 'karim@stacklist.local',
    pinVersion: 8,
  },
  102: {
    type: 'TASK',
    title: 'Set up email templates',
    pinStatus: 'IN_REVIEW',
    priority: 'MEDIUM',
    storyPoints: 3,
    assigneeEmail: 'nila@stacklist.local',
  },
  105: {
    type: 'STORY',
    title: 'Checkout payment integration',
    pinStatus: 'DONE',
    priority: 'HIGH',
    storyPoints: 8,
    assigneeEmail: 'karim@stacklist.local',
  },
  120: {
    type: 'STORY',
    title: 'Coupon and discount engine',
    pinStatus: 'TODO',
    priority: 'HIGH',
    storyPoints: 5,
    assigneeEmail: 'tomal@stacklist.local',
  },
  125: {
    type: 'BUG',
    title: 'Duplicate registration allowed',
    pinStatus: 'IN_REVIEW',
    priority: 'HIGH',
    storyPoints: 3,
    assigneeEmail: 'karim@stacklist.local',
    reporterEmail: 'hasan@stacklist.local',
    sendBack: true,
  },
  130: {
    type: 'TASK',
    title: 'Order confirmation email',
    pinStatus: 'TODO',
    priority: 'MEDIUM',
    storyPoints: 3,
    assigneeEmail: 'farhana@stacklist.local',
  },
};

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
    'karim@stacklist.local',
    'hasan@stacklist.local',
    'nila@stacklist.local',
    'tomal@stacklist.local',
    'rashed@stacklist.local',
    'farhana@stacklist.local',
    'imtiaz@stacklist.local',
    'shafiq@stacklist.local',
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
      reporterEmail: pin?.reporterEmail ?? 'rahim@stacklist.local',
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
    'karim@stacklist.local',
    'nila@stacklist.local',
    'tomal@stacklist.local',
    'rashed@stacklist.local',
    'farhana@stacklist.local',
    'imtiaz@stacklist.local',
    'shafiq@stacklist.local',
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
      reporterEmail: 'sadia@stacklist.local',
      createdAt: createdAtFor('HRMS', number),
    });
  }

  return specs;
}

function romanise(n: number): string {
  return n <= 1 ? '' : `(${['I', 'II', 'III', 'IV', 'V'][Math.min(n - 2, 4)]})`;
}

function buildContexts(sprints: SprintSpec[], specs: IssueSpec[]): Map<number, IssueContext> {
  const contexts = new Map<number, IssueContext>();

  for (const sprint of sprints) {
    const startDate = dateOnly(sprint.start);
    const endDate = addDays(startDate, 13);
    const plannedAt = dateOnly(sprint.plannedAt);
    const closedAt = addDays(endDate, 1);

    const kind: ContextKind =
      sprint.status === 'COMPLETED' ? 'completed' : sprint.status === 'ACTIVE' ? 'active' : 'planned';

    const windowEnd =
      kind === 'completed' ? closedAt : kind === 'active' ? clamp(endDate, NOW) : NOW;

    for (const number of sprint.atStart) {
      const spec = specs.find((s) => s.number === number);
      if (!spec) continue;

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

  if (kind === 'planned') return 'TODO';

  const roll = random();
  if (kind === 'completed') {
    if (roll < 0.25) return 'TODO';
    if (roll < 0.5) return 'IN_PROGRESS';
    if (roll < 0.68) return 'IN_REVIEW';
    return 'DONE';
  }
  if (roll < 0.34) return 'TODO';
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

function toIssueRow(
  spec: IssueSpec,
  projectId: bigint,
  projectKey: string,
  timeline: Timeline,
) {
  return {
    projectId,
    number: spec.number,
    key: `${projectKey}-${spec.number}`,
    type: spec.type,
    title: spec.title.trim().slice(0, 200),
    description: `Seeded ${spec.type.toLowerCase()} for the Stacklist demo dataset.`,
    status: timeline.status,
    priority: spec.priority,
    storyPoints: spec.storyPoints,
    assigneeId: spec.assigneeEmail ? userId(spec.assigneeEmail) : null,
    reporterId: userId(spec.reporterEmail),
    rank: spec.number * 1000,

    version: spec.pinVersion ?? 1 + timeline.transitions.length,
    createdAt: spec.createdAt,
    updatedAt: timeline.updatedAt,
    doneAt: timeline.doneAt,
  };
}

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
  const managerEmail = project.key === 'ECOM' ? 'rahim@stacklist.local' : 'sadia@stacklist.local';

  for (const spec of sprints) {
    const startDate = dateOnly(spec.start);
    const endDate = addDays(startDate, 13);
    const plannedAt = dateOnly(spec.plannedAt);
    const isCompleted = spec.status === 'COMPLETED';
    const completedAt = isCompleted ? addDays(endDate, 1) : null;

    const allNumbers = [...spec.atStart, ...spec.afterStart];

    const committedPoints = spec.status === 'PLANNED' ? null : sumPoints(spec.atStart, issuesByNumber);

    const completedPoints = isCompleted ? sumDonePoints(allNumbers, issuesByNumber) : null;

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
        completedAt,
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

    const currentIssueIds: bigint[] = [];

    for (const number of allNumbers) {
      const issue = issuesByNumber.get(number);
      const context = contexts.get(number);
      const timeline = timelines.get(number);
      if (!issue || !context || !timeline) continue;

      const addedAfterStart = spec.afterStart.includes(number);
      const addedAt = context.addedAt ?? startDate;

      const stayed = !isCompleted || issue.status === 'DONE';
      if (stayed) currentIssueIds.push(issue.id);

      await prisma.sprintIssue.create({
        data: {
          sprintId: sprint.id,
          issueId: issue.id,
          addedAfterStart,
          addedAt,
          pointsAtStart: addedAfterStart ? null : issue.storyPoints,
          removedAt: stayed ? null : completedAt,
          removalReason: stayed ? null : 'SPRINT_COMPLETED',
        },
      });
    }

    if (currentIssueIds.length > 0) {
      await prisma.issue.updateMany({
        where: { id: { in: currentIssueIds } },
        data: { sprintId: sprint.id },
      });
    }

    if (isCompleted) {
      activityRows.push({
        projectId: project.id,
        entityType: 'SPRINT',
        entityId: sprint.id,
        actorId: userId(managerEmail),
        action: 'SPRINT_COMPLETED',
        createdAt: completedAt!,
      });
    }

    console.log(
      `  ${project.key} ${spec.name.padEnd(15)} ${spec.status.padEnd(8)} ` +
        `committed=${committedPoints ?? '-'} after-start=+${sumPoints(spec.afterStart, issuesByNumber)} completed=${completedPoints ?? '-'}`,
    );
  }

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

function buildComments(
  ecomByNumber: Map<number, IssueRow>,
  timelines: Map<number, Timeline>,
  specs: IssueSpec[],
): Prisma.CommentCreateManyInput[] {
  const rows: Prisma.CommentCreateManyInput[] = [];
  const bug125 = ecomByNumber.get(125);
  const story101 = ecomByNumber.get(101);

  const bugSpec = specs.find((s) => s.number === 125);
  const bugTimeline = timelines.get(125);
  if (bug125 && bugSpec && bugTimeline) {
    const readyForRetest = bugTimeline.transitions[1];
    const sentBack = bugTimeline.transitions[SEND_BACK_INDEX - 1];

    rows.push(
      {
        issueId: bug125.id,
        authorId: userId('hasan@stacklist.local'),
        body: 'Repro steps updated',
        createdAt: clamp(addDays(bugSpec.createdAt, 1), NOW),
      },
      {
        issueId: bug125.id,
        authorId: userId('karim@stacklist.local'),
        body: 'Fix deployed to staging, ready for retest.',
        createdAt: clamp(new Date(readyForRetest.at.getTime() + 30 * 60 * 1000), NOW),
      },

      {
        issueId: bug125.id,
        authorId: userId('hasan@stacklist.local'),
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
        authorId: userId('rahim@stacklist.local'),
        body: 'Registration must reject duplicate emails case-insensitively.',
        createdAt: clamp(new Date(base.getTime() + 2 * HOUR), NOW),
      },
      {
        issueId: story101.id,
        authorId: userId('karim@stacklist.local'),
        body: 'Unique index on lower(email) added in this branch.',
        createdAt: clamp(new Date(base.getTime() + 26 * HOUR), NOW),

        editedAt: clamp(new Date(base.getTime() + 26 * HOUR + 5 * 60 * 1000), NOW),
      },
    );
  }

  return rows;
}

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
    include: {
      project: { select: { key: true } },
      issues: { where: { removedAt: null }, select: { issueId: true } },
    },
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
  if (ecomCount !== 160) problems.push(`ECOM has ${ecomCount} issues, expected 160`);

  const activeSprint = await prisma.sprint.findFirst({
    where: { project: { key: 'ECOM' }, status: 'ACTIVE' },
  });
  if (activeSprint?.committedPoints !== 16) {
    problems.push(`ECOM active sprint committed ${activeSprint?.committedPoints}, expected 16`);
  }

  if (problems.length > 0) {
    console.error('\nSeed self-check FAILED:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return;
  }

  console.log('  self-check passed: no future dates, timelines coherent, fixtures intact');
}

function loadEnvFile() {
  if (process.env.DIRECT_DATABASE_URL) return;
  const path = join(__dirname, '..', '.env');
  let contents: string;
  try {
    contents = readFileSync(path, 'utf8');
  } catch {
    return;
  }

  for (const line of contents.split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match || match[1].startsWith('#')) continue;
    process.env[match[1]] ??= match[2].replace(/^["']|["']$/g, '');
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
