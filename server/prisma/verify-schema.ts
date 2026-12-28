// Verifies the SRS 5.2 constraints that Prisma cannot express actually fire in
// PostgreSQL. Run with: npx tsx prisma/verify-schema.ts
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const owner = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
});
const app = new PrismaClient();

let failures = 0;

function check(name: string, passed: boolean, detail = '') {
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!passed) failures += 1;
}

async function expectReject(name: string, fn: () => Promise<unknown>, expected: RegExp) {
  try {
    await fn();
    check(name, false, 'expected an error but the statement succeeded');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    check(name, expected.test(message), message.split('\n')[0]);
  }
}

async function main() {
  const suffix = Date.now();
  // SRS 5.2 requires keys to match ^[A-Z]{2,10}$, so probes use letters only.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const probeKey = (prefix: string) => {
    let tail = '';
    for (const byte of randomBytes(8)) tail += alphabet[byte % alphabet.length];
    return `${prefix}${tail}`.slice(0, 10);
  };

  const admin = await owner.user.create({
    data: {
      fullName: 'Schema Probe Admin',
      email: `probe-admin-${suffix}@example.com`,
      passwordHash: 'x',
      role: 'ADMIN',
      mustResetPw: false,
    },
  });
  const member = await owner.user.create({
    data: {
      fullName: 'Schema Probe Member',
      email: `probe-member-${suffix}@example.com`,
      passwordHash: 'x',
      mustResetPw: false,
    },
  });

  const project = await owner.project.create({
    data: {
      key: probeKey('PB'),
      name: 'Schema probe project',
      startDate: new Date('2026-11-01'),
      endDate: new Date('2026-12-31'),
      managerId: admin.id,
    },
  });

  // --- CHECK constraints -----------------------------------------------------

  await expectReject(
    'projects.key must match ^[A-Z]{2,10}$',
    () =>
      owner.project.create({
        data: {
          key: 'bad-key',
          name: 'x',
          startDate: new Date('2026-11-01'),
          endDate: new Date('2026-12-31'),
          managerId: admin.id,
        },
      }),
    /projects_key_check|check constraint/i,
  );

  await expectReject(
    'projects.end_date must be >= start_date',
    () =>
      owner.project.create({
        data: {
          key: probeKey('PC'),
          name: 'x',
          startDate: new Date('2026-12-31'),
          endDate: new Date('2026-11-01'),
          managerId: admin.id,
        },
      }),
    /projects_end_date_check|check constraint/i,
  );

  const issue = await owner.issue.create({
    data: {
      projectId: project.id,
      number: 1,
      type: 'TASK',
      title: 'Probe issue',
      backlogRank: 1000,
      reporterId: admin.id,
    },
  });

  await expectReject(
    'issues.story_points restricted to the Fibonacci set',
    () => owner.issue.update({ where: { id: issue.id }, data: { storyPoints: 4 } }),
    /issues_story_points_check|check constraint/i,
  );

  await expectReject(
    'issues.title must not be blank',
    () =>
      owner.issue.create({
        data: {
          projectId: project.id,
          number: 2,
          type: 'TASK',
          title: '   ',
          backlogRank: 2000,
          reporterId: admin.id,
        },
      }),
    /issues_title_check|check constraint/i,
  );

  await expectReject(
    'issues (project_id, number) is unique',
    () =>
      owner.issue.create({
        data: {
          projectId: project.id,
          number: 1,
          type: 'TASK',
          title: 'Duplicate number',
          backlogRank: 3000,
          reporterId: admin.id,
        },
      }),
    /unique constraint|Unique constraint/i,
  );

  // --- Partial unique indexes ------------------------------------------------

  const activeSprint = await owner.sprint.create({
    data: {
      projectId: project.id,
      name: 'Probe sprint 1',
      startDate: new Date('2026-11-02'),
      endDate: new Date('2026-11-15'),
      status: 'ACTIVE',
    },
  });

  await expectReject(
    'BR-01 at most one ACTIVE sprint per project',
    () =>
      owner.sprint.create({
        data: {
          projectId: project.id,
          name: 'Probe sprint 2',
          startDate: new Date('2026-11-16'),
          endDate: new Date('2026-11-29'),
          status: 'ACTIVE',
        },
      }),
    /one_active_sprint|unique/i,
  );

  await expectReject(
    'sprints.end_date must be start_date + 13 (14-day sprint)',
    () =>
      owner.sprint.create({
        data: {
          projectId: project.id,
          name: 'Bad length sprint',
          startDate: new Date('2026-12-01'),
          endDate: new Date('2026-12-31'),
        },
      }),
    /sprints_check|check constraint/i,
  );

  await owner.sprintIssue.create({
    data: { sprintId: activeSprint.id, issueId: issue.id },
  });

  const secondSprint = await owner.sprint.create({
    data: {
      projectId: project.id,
      name: 'Probe sprint 3',
      startDate: new Date('2026-11-16'),
      endDate: new Date('2026-11-29'),
      status: 'PLANNED',
    },
  });

  await expectReject(
    'BR-03 an issue may be in only one open sprint',
    () => owner.sprintIssue.create({ data: { sprintId: secondSprint.id, issueId: issue.id } }),
    /one_open_sprint_per_issue|unique/i,
  );

  // --- Append-only audit log (FR-ACT-02) -------------------------------------

  const activity = await owner.activity.create({
    data: {
      projectId: project.id,
      entityType: 'ISSUE',
      entityId: issue.id,
      actorId: admin.id,
      action: 'CREATED',
    },
  });

  await expectReject(
    'FR-ACT-02 app role cannot UPDATE activities',
    () =>
      app.$executeRaw`UPDATE activities SET action = 'TAMPERED' WHERE id = ${activity.id}`,
    /permission denied/i,
  );

  await expectReject(
    'FR-ACT-02 app role cannot DELETE activities',
    () => app.$executeRaw`DELETE FROM activities WHERE id = ${activity.id}`,
    /permission denied/i,
  );

  const insertable = await app.activity.create({
    data: {
      projectId: project.id,
      entityType: 'ISSUE',
      entityId: issue.id,
      actorId: member.id,
      action: 'FIELD_CHANGED',
      field: 'status',
      oldValue: 'TO_DO',
      newValue: 'IN_PROGRESS',
    },
  });
  check('FR-ACT-02 app role can INSERT activities', insertable.id > 0n);

  await expectReject(
    'activities.entity_type restricted to the allowed set',
    () =>
      owner.activity.create({
        data: {
          projectId: project.id,
          entityType: 'EPIC',
          entityId: issue.id,
          actorId: admin.id,
          action: 'CREATED',
        },
      }),
    /activities_entity_type_check|check constraint/i,
  );

  await expectReject(
    'comments.body length between 1 and 5000',
    () =>
      owner.comment.create({
        data: { issueId: issue.id, authorId: admin.id, body: '' },
      }),
    /comments_body_check|check constraint/i,
  );

  // --- Cleanup ---------------------------------------------------------------
  // SRS 5.2 declares no ON DELETE CASCADE, so children must be removed in order.
  await owner.activity.deleteMany({ where: { projectId: project.id } });
  await owner.sprintIssue.deleteMany({ where: { issue: { projectId: project.id } } });
  await owner.bugDetails.deleteMany({ where: { issue: { projectId: project.id } } });
  await owner.comment.deleteMany({ where: { issue: { projectId: project.id } } });
  await owner.issue.deleteMany({ where: { projectId: project.id } });
  await owner.sprint.deleteMany({ where: { projectId: project.id } });
  await owner.projectMember.deleteMany({ where: { projectId: project.id } });
  await owner.project.delete({ where: { id: project.id } });
  await owner.user.deleteMany({ where: { id: { in: [admin.id, member.id] } } });

  console.log(failures === 0 ? '\nAll schema constraints verified.' : `\n${failures} check(s) failed.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await owner.$disconnect();
    await app.$disconnect();
  });
