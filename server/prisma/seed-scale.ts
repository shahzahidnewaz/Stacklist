import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';

loadEnvFile();

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
});

const PROJECT_COUNT = Number(process.env.SCALE_PROJECTS ?? 10);
const ISSUES_PER_PROJECT = Number(process.env.SCALE_ISSUES ?? 1000);
const BATCH = 500;

const TYPES = ['STORY', 'TASK', 'BUG'] as const;
const STATUSES = ['TO_DO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const;
const PRIORITIES = ['LOWEST', 'LOW', 'MEDIUM', 'HIGH', 'HIGHEST'] as const;
const POINTS = [1, 2, 3, 5, 8, 13, 21];

const WORDS = [
  'checkout', 'payment', 'cart', 'catalogue', 'search', 'inventory', 'shipping',
  'account', 'profile', 'notification', 'dashboard', 'report', 'export', 'import',
  'authentication', 'authorisation', 'billing', 'refund', 'review', 'rating',
];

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

async function main() {
  console.log(`Generating scale data: ${PROJECT_COUNT} projects x ${ISSUES_PER_PROJECT} issues`);

  const passwordHash = await hash('Stacklist2026', {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const users: bigint[] = [];
  for (let i = 0; i < 12; i += 1) {
    const user = await prisma.user.upsert({
      where: { email: `scale${i}@stacklist.local` },
      update: {},
      create: {
        email: `scale${i}@stacklist.local`,
        fullName: `Scale User ${i}`,
        passwordHash,
        role: i === 0 ? 'PROJECT_MANAGER' : 'TEAM_MEMBER',
        mustResetPw: false,
      },
    });
    users.push(user.id);
  }

  const managerId = users[0];
  const random = rng(4242);

  const developer = await prisma.role.findUnique({ where: { key: 'DEVELOPER' }, select: { id: true } });
  if (!developer) throw new Error('Seed is missing the DEVELOPER role. Run the migrations first.');
  const developerRoleId = developer.id;

  const managerRole = await prisma.role.findUnique({ where: { key: 'PROJECT_MANAGER' }, select: { id: true } });
  if (!managerRole) throw new Error('Seed is missing the PROJECT_MANAGER role. Run the migrations first.');
  const managerRoleId = managerRole.id;

  for (let p = 0; p < PROJECT_COUNT; p += 1) {
    const key = `SC${String.fromCharCode(65 + p)}${String.fromCharCode(65 + (p % 26))}`;
    const existing = await prisma.project.findFirst({ where: { key } });
    if (existing) {
      console.log(`  ${key} already present, skipping`);
      continue;
    }

    const project = await prisma.project.create({
      data: {
        key,
        name: `Scale Project ${p}`,
        description: 'Generated project for performance measurement',
        startDate: new Date('2026-01-01'),
        endDate: new Date('2027-01-01'),
        managerId,
        nextIssueNumber: ISSUES_PER_PROJECT + 1,
      },
    });

    await prisma.projectMember.createMany({
      data: users.map((userId) => ({
        projectId: project.id,
        userId,
        roleId: userId === managerId ? managerRoleId : developerRoleId,
      })),
    });

    const rows: Prisma.IssueCreateManyInput[] = [];
    for (let n = 1; n <= ISSUES_PER_PROJECT; n += 1) {
      const word = WORDS[Math.floor(random() * WORDS.length)];
      rows.push({
        projectId: project.id,
        number: n,
        type: TYPES[Math.floor(random() * TYPES.length)],
        title: `${word} flow ${n} ${Math.floor(random() * 1000)}`,
        description: 'Generated issue for performance measurement',
        status: STATUSES[Math.floor(random() * STATUSES.length)],
        priority: PRIORITIES[Math.floor(random() * PRIORITIES.length)],
        storyPoints: POINTS[Math.floor(random() * POINTS.length)],
        assigneeId: users[Math.floor(random() * users.length)],
        reporterId: managerId,
        backlogRank: new Prisma.Decimal(n * 1000),
        version: 1,
      });
    }

    for (let i = 0; i < rows.length; i += BATCH) {
      await prisma.issue.createMany({ data: rows.slice(i, i + BATCH) });
    }

    const created = await prisma.issue.findMany({
      where: { projectId: project.id },
      orderBy: { number: 'asc' },
      take: 60,
      select: { id: true, storyPoints: true },
    });

    const sprint = await prisma.sprint.create({
      data: {
        projectId: project.id,
        name: `${key} Sprint 1`,
        goal: 'Scale sprint with 60 cards on the board',
        startDate: new Date('2026-11-08'),
        endDate: new Date('2026-11-21'),
        status: 'ACTIVE',
        committedPoints: created.reduce((t, i) => t + (i.storyPoints ?? 0), 0),
        startedAt: new Date('2026-11-08'),
      },
    });

    await prisma.sprintIssue.createMany({
      data: created.map((issue) => ({
        sprintId: sprint.id,
        issueId: issue.id,
        isOpen: true,
      })),
    });

    console.log(`  ${key}: ${ISSUES_PER_PROJECT} issues, active sprint ${sprint.id} with ${created.length} cards`);
  }

  const total = await prisma.issue.count();
  console.log(`Done. Total issues in database: ${total}`);
}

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
    // Rely on the ambient environment.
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
