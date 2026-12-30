import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { createTestApp, resetLoginRateLimit } from './setup-app';

describe('Sprints', () => {
  let app: INestApplication;
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
  });

  const PASSWORD = 'Testpass2026';
  const createdEmails: string[] = [];
  const createdKeys: string[] = [];
  const createdOrgIds: string[] = [];
  let manager: { id: string; token: string };
  let member: { id: string; token: string };
  let outsider: { id: string; token: string };
  let projectKey: string;
  let orgId: string;

  const uniqueKey = () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let key = '';
    for (const byte of randomBytes(8)) key += alphabet[byte % alphabet.length];
    return key.slice(0, 10);
  };

  async function createUser(role: 'PM' | 'MEMBER') {
    const email = `spr-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const passwords = new PasswordService(new ConfigService(process.env));

    const user = await owner.user.create({
      data: {
        email,
        fullName: 'Sprints Test User',
        passwordHash: await passwords.hash(PASSWORD),
        role,
        mustResetPw: false,
      },
    });

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);

    return { id: user.id.toString(), token: login.body.accessToken as string };
  }

  async function createProject(key: string, user = manager) {
    createdKeys.push(key);
    const res = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth(user))
      .send({
        key,
        name: 'Sprints Test Project',
        startDate: '2026-11-02',
        endDate: '2027-01-22',
        organizationId: orgId,
      })
      .expect(201);
    return res.body;
  }

  beforeAll(async () => {
    app = await createTestApp();

    manager = await createUser('PM');
    member = await createUser('MEMBER');
    outsider = await createUser('MEMBER');

    const org = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set(auth(manager))
      .send({ name: `Sprints org ${Date.now()}` })
      .expect(201);
    orgId = org.body.id as string;
    createdOrgIds.push(orgId);

    projectKey = uniqueKey();
    await createProject(projectKey);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/members`)
      .set(auth(manager))
      .send({ userId: member.id, role: 'MEMBER' })
      .expect(201);
  });

  beforeEach(() => {
    resetLoginRateLimit(app);
  });

  afterAll(async () => {
    for (const key of createdKeys) {
      const project = await owner.project.findFirst({ where: { key } });
      if (!project) continue;
      await owner.activity.deleteMany({ where: { projectId: project.id } });
      await owner.comment.deleteMany({ where: { issue: { projectId: project.id } } });
      await owner.issueLink.deleteMany({
        where: { OR: [{ from: { projectId: project.id } }, { to: { projectId: project.id } }] },
      });
      await owner.sprintIssue.deleteMany({ where: { issue: { projectId: project.id } } });
      await owner.bugDetails.deleteMany({ where: { issue: { projectId: project.id } } });
      await owner.issue.deleteMany({ where: { projectId: project.id } });
      await owner.sprint.deleteMany({ where: { projectId: project.id } });
      await owner.invitation.deleteMany({ where: { projectId: project.id } });
      await owner.projectMember.deleteMany({ where: { projectId: project.id } });
      await owner.project.delete({ where: { id: project.id } });
    }

    for (const id of createdOrgIds) {
      await owner.organizationMember.deleteMany({ where: { organizationId: BigInt(id) } });
      await owner.organization.deleteMany({ where: { id: BigInt(id) } });
    }

    await owner.refreshToken.deleteMany({ where: { user: { email: { in: createdEmails } } } });
    await owner.activity.deleteMany({ where: { actor: { email: { in: createdEmails } } } });
    await owner.user.deleteMany({ where: { email: { in: createdEmails } } });
    await owner.$disconnect();
    await app.close();
  });

  const auth = (user: { token: string }) => ({ Authorization: `Bearer ${user.token}` });

  async function createIssue(body: Record<string, unknown> = {}, key = projectKey, user = manager) {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${key}/issues`)
      .set(auth(user))
      .send({ type: 'STORY', title: 'Untitled', ...body })
      .expect(201);
    return res.body;
  }

  async function createSprint(name: string, startDate: string, key = projectKey, user = manager) {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${key}/sprints`)
      .set(auth(user))
      .send({ name, startDate, goal: 'Ship the thing' })
      .expect(201);
    return res.body;
  }

  async function moveToSprint(issueKey: string, sprintId: string, user = manager) {
    return request(app.getHttpServer())
      .post(`/api/v1/issues/${issueKey}/sprint`)
      .set(auth(user))
      .send({ sprintId })
      .expect(200);
  }

  async function transition(issueKey: string, to: string, user = member) {
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/issues/${issueKey}`)
      .set(auth(user))
      .expect(200);

    return request(app.getHttpServer())
      .post(`/api/v1/issues/${issueKey}/transition`)
      .set(auth(user))
      .set('If-Match', `"${detail.body.version}"`)
      .send({ to })
      .expect(200);
  }

  async function driveToDone(issueKey: string, user = member) {
    for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
      await transition(issueKey, status, user);
    }
  }

  describe('create', () => {
    it('derives a 14-day end date and starts PLANNED', async () => {
      const sprint = await createSprint('Sprint A', '2026-11-08');

      expect(sprint.startDate).toBe('2026-11-08');
      expect(sprint.endDate).toBe('2026-11-21');
      expect(sprint.status).toBe('PLANNED');
      expect(sprint.goal).toBe('Ship the thing');
      expect(sprint.dayCount).toBe(14);
    });

    it('defaults the dates when none are given', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/sprints`)
        .set(auth(manager))
        .send({ name: 'No dates' })
        .expect(201);

      expect(res.body.status).toBe('PLANNED');
      expect(res.body.dayCount).toBe(14);
    });

    it('refuses to let a plain member create a sprint', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/sprints`)
        .set(auth(member))
        .send({ name: 'Not allowed', startDate: '2026-11-08' })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });
  });

  describe('plan content', () => {
    it('totals the planned points', async () => {
      const sprint = await createSprint('Plan points', '2026-12-06');
      const five = await createIssue({ title: 'Five points', storyPoints: 5 });
      const three = await createIssue({ title: 'Three points', storyPoints: 3 });
      const eight = await createIssue({ title: 'Eight points', storyPoints: 8 });

      for (const issue of [five, three, eight]) {
        await moveToSprint(issue.key, sprint.id);
      }

      const res = await request(app.getHttpServer()).get(`/api/v1/sprints/${sprint.id}`).set(auth(member)).expect(200);
      expect(res.body.issueCount).toBe(3);
      expect(res.body.totalPoints).toBe(16);
      expect(res.body.unestimatedCount).toBe(0);
    });

    it('counts unestimated issues separately', async () => {
      const sprint = await createSprint('Plan unestimated', '2026-12-20');
      const unestimated = await createIssue({ title: 'No estimate' });

      await moveToSprint(unestimated.key, sprint.id);

      const res = await request(app.getHttpServer()).get(`/api/v1/sprints/${sprint.id}`).set(auth(member)).expect(200);
      expect(res.body.issueCount).toBe(1);
      expect(res.body.unestimatedCount).toBe(1);
      expect(res.body.totalPoints).toBe(0);
    });

    it('moves an issue that is already in another sprint', async () => {
      const first = await createSprint('Hold A', '2027-01-03');
      const second = await createSprint('Hold B', '2027-01-17');
      const issue = await createIssue({ title: 'Already planned' });

      await moveToSprint(issue.key, first.id);
      await moveToSprint(issue.key, second.id);

      const inFirst = await request(app.getHttpServer()).get(`/api/v1/sprints/${first.id}`).set(auth(manager)).expect(200);
      expect(inFirst.body.issues).toHaveLength(0);

      const inSecond = await request(app.getHttpServer()).get(`/api/v1/sprints/${second.id}`).set(auth(manager)).expect(200);
      expect(inSecond.body.issues.map((r: { issue: { key: string } }) => r.issue.key)).toContain(issue.key);

      const closedFirst = inFirst.body.issues;
      expect(closedFirst).toHaveLength(0);
    });

    it('leaves the ledger on the sprint the issue left', async () => {
      const first = await createSprint('Ledger A', '2027-01-24');
      const second = await createSprint('Ledger B', '2027-02-07');
      const issue = await createIssue({ title: 'Ledger mover' });

      await moveToSprint(issue.key, first.id);
      await moveToSprint(issue.key, second.id);

      const left = await owner.sprintIssue.findFirst({
        where: { sprintId: BigInt(first.id), issueId: BigInt(issue.id) },
      });
      expect(left?.removalReason).toBe('MOVED_TO_OTHER_SPRINT');
      expect(left?.removedAt).not.toBeNull();
    });

    it('returns an issue to the backlog', async () => {
      const sprint = await createSprint('Remove from sprint', '2027-02-14');
      const issue = await createIssue({ title: 'Removable' });

      await moveToSprint(issue.key, sprint.id);
      await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/sprint`)
        .set(auth(manager))
        .send({ sprintId: null })
        .expect(200);

      const detail = await request(app.getHttpServer()).get(`/api/v1/sprints/${sprint.id}`).set(auth(manager)).expect(200);
      expect(detail.body.issues).toHaveLength(0);

      const backlog = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/backlog?size=200`)
        .set(auth(member))
        .expect(200);
      expect(backlog.body.items.some((i: { key: string }) => i.key === issue.key)).toBe(true);
    });
  });

  describe('start', () => {
    it('freezes committed points and marks the sprint active', async () => {
      const key = uniqueKey();
      await createProject(key);

      const sprint = await createSprint('Start me', '2026-11-08', key);
      const five = await createIssue({ title: 'S five', storyPoints: 5 }, key);
      const three = await createIssue({ title: 'S three', storyPoints: 3 }, key);
      const eight = await createIssue({ title: 'S eight', storyPoints: 8 }, key);

      for (const issue of [five, three, eight]) {
        await moveToSprint(issue.key, sprint.id);
      }

      const started = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/start`)
        .set(auth(manager))
        .expect(200);

      expect(started.body.status).toBe('ACTIVE');

      const ledger = await owner.sprintIssue.findMany({ where: { sprintId: BigInt(sprint.id) } });
      expect(ledger.reduce((sum, row) => sum + (row.pointsAtStart ?? 0), 0)).toBe(16);
    });

    it('rejects an empty sprint', async () => {
      const sprint = await createSprint('Empty sprint', '2027-03-14');

      const res = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/start`)
        .set(auth(manager))
        .expect(422);

      expect(res.body.code).toBe('SPRINT_EMPTY');
    });

    it('lets exactly one of two simultaneous starts win', async () => {
      const key = uniqueKey();
      await createProject(key);

      const sprints = await Promise.all([
        createSprint('S1', '2026-11-08', key),
        createSprint('S2', '2026-11-22', key),
      ]);

      for (const sprint of sprints) {
        const issue = await createIssue({ type: 'TASK', title: `Content ${sprint.id}` }, key);
        await moveToSprint(issue.key, sprint.id);
      }

      const results = await Promise.all(
        sprints.map((sprint) =>
          request(app.getHttpServer())
            .post(`/api/v1/sprints/${sprint.id}/start`)
            .set(auth(manager))
            .then((res) => ({ status: res.status, body: res.body })),
        ),
      );

      const winners = results.filter((r) => r.status === 200);
      const losers = results.filter((r) => r.status !== 200);

      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      expect(losers[0].status).toBeGreaterThanOrEqual(400);

      const active = await owner.sprint.count({ where: { project: { key }, status: 'ACTIVE' } });
      expect(active).toBe(1);
    });

    it('refuses a second active sprint', async () => {
      const key = uniqueKey();
      await createProject(key);

      const first = await createSprint('First active', '2027-03-21', key);
      const firstIssue = await createIssue({ title: 'For the first sprint' }, key);
      await moveToSprint(firstIssue.key, first.id);
      await request(app.getHttpServer()).post(`/api/v1/sprints/${first.id}/start`).set(auth(manager)).expect(200);

      const second = await createSprint('Second active', '2027-03-28', key);
      const secondIssue = await createIssue({ title: 'For the second sprint' }, key);
      await moveToSprint(secondIssue.key, second.id);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${second.id}/start`)
        .set(auth(manager))
        .expect(409);

      expect(res.body.code).toBe('ACTIVE_SPRINT_EXISTS');
    });
  });

  describe('complete', () => {
    it('keeps Done issues, carries unfinished work into the next sprint', async () => {
      const key = uniqueKey();
      await createProject(key);

      const sprint = await createSprint('Closing sprint', '2026-11-08', key);

      const done = await createIssue({ type: 'STORY', title: 'Finished', storyPoints: 5 }, key);
      const unfinished = await createIssue({ type: 'TASK', title: 'Unfinished', storyPoints: 13 }, key);

      for (const issue of [done, unfinished]) {
        await moveToSprint(issue.key, sprint.id);
      }

      await driveToDone(done.key, manager);

      await request(app.getHttpServer()).post(`/api/v1/sprints/${sprint.id}/start`).set(auth(manager)).expect(200);

      const completed = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/complete`)
        .set(auth(manager))
        .expect(200);

      expect(completed.body.status).toBe('COMPLETED');
      expect(completed.body.carriedCount).toBe(1);
      expect(completed.body.nextSprint.name).toBeDefined();

      const after = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}/backlog?size=200`)
        .set(auth(manager))
        .expect(200);
      const keys = after.body.items.map((i: { key: string }) => i.key);
      expect(keys).not.toContain(done.key);
      expect(keys).not.toContain(unfinished.key);

      const carried = await request(app.getHttpServer())
        .get(`/api/v1/issues/${unfinished.key}`)
        .set(auth(manager))
        .expect(200);
      expect(carried.body.sprint.id).toBe(completed.body.nextSprint.id);
      expect(carried.body.status).toBe('TODO');

      const doneIssue = await request(app.getHttpServer())
        .get(`/api/v1/issues/${done.key}`)
        .set(auth(manager))
        .expect(200);
      expect(doneIssue.body.sprint.id).toBe(sprint.id);
      expect(doneIssue.body.status).toBe('DONE');
    });

    it('records the removal reason on the sprint that closed', async () => {
      const key = uniqueKey();
      await createProject(key);

      const sprint = await createSprint('Ledger closing sprint', '2026-11-08', key);
      const unfinished = await createIssue({ type: 'TASK', title: 'Ledger unfinished', storyPoints: 3 }, key);
      await moveToSprint(unfinished.key, sprint.id);

      await request(app.getHttpServer()).post(`/api/v1/sprints/${sprint.id}/start`).set(auth(manager)).expect(200);
      await request(app.getHttpServer()).post(`/api/v1/sprints/${sprint.id}/complete`).set(auth(manager)).expect(200);

      const row = await owner.sprintIssue.findFirstOrThrow({
        where: { sprintId: BigInt(sprint.id), issueId: BigInt(unfinished.id) },
      });
      expect(row.removalReason).toBe('SPRINT_COMPLETED');
      expect(row.removedAt).not.toBeNull();
    });

    it('rejects completing a sprint that was never started', async () => {
      const sprint = await createSprint('Never started', '2027-04-11');

      const res = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/complete`)
        .set(auth(manager))
        .expect(422);

      expect(res.body.code).toBe('SPRINT_NOT_ACTIVE');
    });
  });

  describe('scope change', () => {
    it('marks an issue added after the start as a scope change', async () => {
      const key = uniqueKey();
      await createProject(key);

      const sprint = await createSprint('Scope sprint', '2026-11-08', key);

      const first = await createIssue({ type: 'STORY', title: 'At start', storyPoints: 5 }, key);
      await moveToSprint(first.key, sprint.id);

      await request(app.getHttpServer()).post(`/api/v1/sprints/${sprint.id}/start`).set(auth(manager)).expect(200);

      const late = await createIssue({ type: 'TASK', title: 'Added mid-sprint', storyPoints: 3 }, key);
      await moveToSprint(late.key, sprint.id);

      const detail = await request(app.getHttpServer()).get(`/api/v1/sprints/${sprint.id}`).set(auth(manager)).expect(200);

      const row = detail.body.issues.find((r: { issue: { key: string } }) => r.issue.key === late.key);
      expect(row.membership.addedAfterStart).toBe(true);
      expect(row.membership.pointsAtStart).toBeNull();

      const firstRow = detail.body.issues.find((r: { issue: { key: string } }) => r.issue.key === first.key);
      expect(firstRow.membership.addedAfterStart).toBe(false);
      expect(firstRow.membership.pointsAtStart).toBe(5);
    });
  });

  describe('notes', () => {
    it('saves the retrospective on a completed sprint', async () => {
      const key = uniqueKey();
      await createProject(key);

      const sprint = await createSprint('Retro sprint', '2026-11-08', key);
      const issue = await createIssue({ type: 'STORY', title: 'Retro work', storyPoints: 8 }, key);
      await moveToSprint(issue.key, sprint.id);

      await request(app.getHttpServer()).post(`/api/v1/sprints/${sprint.id}/start`).set(auth(manager)).expect(200);
      await request(app.getHttpServer()).post(`/api/v1/sprints/${sprint.id}/complete`).set(auth(manager)).expect(200);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/sprints/${sprint.id}`)
        .set(auth(manager))
        .send({ retroWell: 'Shipped on time', retroImprove: 'Fewer surprises' })
        .expect(200);

      expect(res.body.retroWell).toBe('Shipped on time');
      expect(res.body.retroImprove).toBe('Fewer surprises');
    });

    it('refuses to rename a completed sprint', async () => {
      const key = uniqueKey();
      await createProject(key);

      const sprint = await createSprint('Locked sprint', '2026-11-08', key);
      const issue = await createIssue({ type: 'STORY', title: 'Locked work' }, key);
      await moveToSprint(issue.key, sprint.id);

      await request(app.getHttpServer()).post(`/api/v1/sprints/${sprint.id}/start`).set(auth(manager)).expect(200);
      await request(app.getHttpServer()).post(`/api/v1/sprints/${sprint.id}/complete`).set(auth(manager)).expect(200);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/sprints/${sprint.id}`)
        .set(auth(manager))
        .send({ name: 'Renamed after the fact' })
        .expect(409);

      expect(res.body.code).toBe('SPRINT_COMPLETED');
    });
  });

  describe('access', () => {
    it('lists sprints for a member and refuses a non-member', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/sprints`)
        .set(auth(member))
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/sprints`)
        .set(auth(outsider))
        .expect(403);

      expect(res.body.code).toBe('NOT_A_MEMBER');
    });

    it('refuses a sprint detail to a non-member', async () => {
      const sprint = await createSprint('Hidden sprint', '2027-04-25');

      const res = await request(app.getHttpServer())
        .get(`/api/v1/sprints/${sprint.id}`)
        .set(auth(outsider))
        .expect(403);

      expect(res.body.code).toBe('NOT_A_MEMBER');
    });
  });
});
