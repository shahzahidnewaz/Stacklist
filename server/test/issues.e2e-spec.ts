import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { createTestApp, resetLoginRateLimit } from './setup-app';

describe('Issues', () => {
  let app: INestApplication;
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
  });

  const PASSWORD = 'Testpass2026';
  const createdEmails: string[] = [];
  const createdKeys: string[] = [];
  let manager: { id: string; token: string };
  let member: { id: string; token: string };
  let qa: { id: string; token: string };
  let other: { id: string; token: string };
  let projectKey: string;

  const uniqueKey = () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let key = '';
    for (const byte of randomBytes(8)) key += alphabet[byte % alphabet.length];
    return key.slice(0, 10);
  };

  async function createUser(role: 'PROJECT_MANAGER' | 'TEAM_MEMBER') {
    const email = `iss-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const { PasswordService } = await import('../src/auth/password.service');
    const { ConfigService } = await import('@nestjs/config');
    const passwords = new PasswordService(new ConfigService(process.env));

    const user = await owner.user.create({
      data: {
        email,
        fullName: 'Issues Test User',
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

  beforeAll(async () => {
    app = await createTestApp();

    manager = await createUser('PROJECT_MANAGER');
    member = await createUser('TEAM_MEMBER');
    qa = await createUser('TEAM_MEMBER');
    other = await createUser('TEAM_MEMBER');

    projectKey = uniqueKey();
    createdKeys.push(projectKey);

    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth(manager))
      .send({
        key: projectKey,
        name: 'Issues Test Project',
        startDate: '2026-11-02',
        endDate: '2027-01-22',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/members`)
      .set(auth(manager))
      .send({ userId: member.id })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/members`)
      .set(auth(manager))
      .send({ userId: qa.id, function: 'QA' })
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
        where: { OR: [{ bug: { projectId: project.id } }, { story: { projectId: project.id } }] },
      });
      await owner.sprintIssue.deleteMany({ where: { issue: { projectId: project.id } } });
      await owner.bugDetails.deleteMany({ where: { issue: { projectId: project.id } } });
      await owner.issue.deleteMany({ where: { projectId: project.id } });
      await owner.sprint.deleteMany({ where: { projectId: project.id } });
      await owner.projectMember.deleteMany({ where: { projectId: project.id } });
      await owner.project.delete({ where: { id: project.id } });
    }
    await owner.refreshToken.deleteMany({ where: { user: { email: { in: createdEmails } } } });
    await owner.activity.deleteMany({ where: { actor: { email: { in: createdEmails } } } });
    await owner.user.deleteMany({ where: { email: { in: createdEmails } } });
    await owner.$disconnect();
    await app.close();
  });

  const auth = (user: { token: string }) => ({ Authorization: `Bearer ${user.token}` });

  async function createIssue(body: Record<string, unknown> = {}, user = manager) {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/issues`)
      .set(auth(user))
      .send({ type: 'STORY', title: 'Untitled story', ...body })
      .expect(201);
    return res.body;
  }

  describe('create', () => {
    it('issues keys in order, starting at 1, with status To Do', async () => {
      const first = await createIssue({ title: 'Customer registration' });
      const second = await createIssue({ type: 'TASK', title: 'Set up email templates' });

      expect(first.key).toBe(`${projectKey}-1`);
      expect(second.key).toBe(`${projectKey}-2`);
      expect(first.status).toBe('TO_DO');
      expect(first.reporter.id).toBe(manager.id);
    });

    it('never duplicates a key under concurrency', async () => {
      const before = await owner.project.findFirstOrThrow({ where: { key: projectKey } });
      const start = before.nextIssueNumber;

      const created = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          request(app.getHttpServer())
            .post(`/api/v1/projects/${projectKey}/issues`)
            .set(auth(manager))
            .send({ type: 'TASK', title: `Concurrent ${i}` })
            .expect(201),
        ),
      );

      const numbers = created.map((res) => res.body.number).sort((a: number, b: number) => a - b);
      expect(new Set(numbers).size).toBe(20);
      expect(numbers[0]).toBe(start);
      expect(numbers[19]).toBe(start + 19);
    });

    it('rejects a blank title with 422 naming the field', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: '   ' })
        .expect(422);

      expect(res.body.field).toBe('title');
    });

    it('requires the bug-only fields when the type is BUG', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/issues`)
        .set(auth(manager))
        .send({ type: 'BUG', title: 'Broken thing' })
        .expect(422);

      expect(res.body.field).toBe('bugDetails');
    });

    it('stores the bug-only fields for a complete bug', async () => {
      const bug = await createIssue({
        type: 'BUG',
        title: 'Duplicate registration allowed',
        priority: 'HIGH',
        bugDetails: {
          environment: 'Staging, Chrome 130',
          stepsToReproduce: '1. Register twice',
          expectedResult: 'Rejected',
          actualResult: 'Two accounts',
          severity: 'MAJOR',
        },
      });

      expect(bug.bugDetails.severity).toBe('MAJOR');
      expect(bug.bugDetails.environment).toBe('Staging, Chrome 130');
      expect(bug.priority).toBe('HIGH');
    });

    it('refuses a non-member', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/issues`)
        .set(auth(other))
        .send({ type: 'TASK', title: 'Sneaky' })
        .expect(404);
    });
  });

  describe('story points', () => {
    it.each([1, 2, 3, 5, 8, 13, 21])('accepts %i', async (points) => {
      const issue = await createIssue({ title: `Points ${points}`, storyPoints: points });
      expect(issue.storyPoints).toBe(points);
    });

    it.each([0, 4, 6, 20, -1])('rejects %i with INVALID_POINTS', async (points) => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'Bad points', storyPoints: points })
        .expect(422);

      expect(res.body.code).toBe('INVALID_POINTS');
    });
  });

  describe('assignee', () => {
    it('accepts a project member', async () => {
      const issue = await createIssue({ title: 'Assigned story', assigneeId: member.id });
      expect(issue.assignee.id).toBe(member.id);
    });

    it('lets a team member assign themselves', async () => {
      const issue = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/issues`)
        .set(auth(member))
        .send({ type: 'TASK', title: 'Pick up', assigneeId: member.id })
        .expect(201);

      expect(issue.body.assignee.id).toBe(member.id);
    });

    it('refuses to let a team member assign someone else', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/issues`)
        .set(auth(member))
        .send({ type: 'TASK', title: 'Hand off', assigneeId: manager.id })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('lets a manager assign anyone', async () => {
      const issue = await createIssue({ title: 'Manager assigns', assigneeId: member.id });
      expect(issue.assignee.id).toBe(member.id);
    });

    it('refuses to let a team member reassign an issue to someone else', async () => {
      const issue = await createIssue({ title: 'Owned by member', assigneeId: member.id });

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(member))
        .set('If-Match', `"${issue.version}"`)
        .send({ assigneeId: manager.id })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('rejects a non-member with ASSIGNEE_NOT_MEMBER', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'Bad assignee', assigneeId: other.id })
        .expect(422);

      expect(res.body.code).toBe('ASSIGNEE_NOT_MEMBER');
    });

    it('records a reassignment in the activity history', async () => {
      const issue = await createIssue({ title: 'Reassign me', assigneeId: member.id });

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(manager))
        .set('If-Match', `"${issue.version}"`)
        .send({ assigneeId: manager.id })
        .expect(200);

      expect(res.body.assignee.id).toBe(manager.id);

      const activity = await owner.activity.findMany({
        where: { entityType: 'ISSUE', entityId: BigInt(issue.id), field: 'assignee' },
        orderBy: { createdAt: 'desc' },
      });
      expect(activity.length).toBeGreaterThan(0);
      expect(activity[0].newValue).toBe(manager.id);
    });

    it('unassigns when assigneeId is null', async () => {
      const issue = await createIssue({ title: 'Unassign me', assigneeId: member.id });

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(manager))
        .set('If-Match', `"${issue.version}"`)
        .send({ assigneeId: null })
        .expect(200);

      expect(res.body.assignee).toBeNull();
    });
  });

  describe('optimistic locking', () => {
    it('requires If-Match', async () => {
      const issue = await createIssue({ title: 'Needs a version' });

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(manager))
        .send({ priority: 'HIGH' })
        .expect(428);

      expect(res.body.code).toBe('PRECONDITION_REQUIRED');
    });

    it('increments the version and returns it in the ETag', async () => {
      const issue = await createIssue({ title: 'Version me' });

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(manager))
        .set('If-Match', `"${issue.version}"`)
        .send({ priority: 'HIGH' })
        .expect(200);

      expect(res.body.version).toBe(issue.version + 1);
      expect(res.headers.etag).toBe(`"${issue.version + 1}"`);
    });

    it('rejects the second of two concurrent edits and returns the current issue', async () => {
      const issue = await createIssue({ title: 'Contested' });

      const first = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(manager))
        .set('If-Match', `"${issue.version}"`)
        .send({ priority: 'HIGH' })
        .expect(200);

      const second = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(member))
        .set('If-Match', `"${issue.version}"`)
        .send({ priority: 'LOW' })
        .expect(409);

      expect(second.body.code).toBe('VERSION_CONFLICT');
      expect(second.body.issue.version).toBe(first.body.version);
      expect(second.body.issue.priority).toBe('HIGH');
      expect(second.body.changedSince).toContain('priority');

      const reapplied = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(member))
        .set('If-Match', `"${first.body.version}"`)
        .send({ priority: 'LOW' })
        .expect(200);

      expect(reapplied.body.priority).toBe('LOW');
      expect(reapplied.body.version).toBe(first.body.version + 1);
    });
  });

  describe('status workflow', () => {
    it('follows the allowed path to Done', async () => {
      const issue = await createIssue({ title: 'Through the workflow' });

      let version = issue.version;
      for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/issues/${issue.key}/transitions`)
          .set(auth(status === 'DONE' ? qa : member))
          .set('If-Match', `"${version}"`)
          .send({ to: status })
          .expect(200);
        version = res.body.version;
        expect(res.body.status).toBe(status);
      }

      const final = await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}`)
        .set(auth(manager))
        .expect(200);
      expect(final.body.doneAt).not.toBeNull();
    });

    it('refuses to let a Developer verify or send back from In Review', async () => {
      const issue = await createIssue({ title: 'Not for developers to verify' });
      let version = issue.version;

      for (const status of ['IN_PROGRESS', 'IN_REVIEW']) {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/issues/${issue.key}/transitions`)
          .set(auth(member))
          .set('If-Match', `"${version}"`)
          .send({ to: status })
          .expect(200);
        version = res.body.version;
      }

      const verify = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/transitions`)
        .set(auth(member))
        .set('If-Match', `"${version}"`)
        .send({ to: 'DONE' })
        .expect(403);
      expect(verify.body.code).toBe('FORBIDDEN_ROLE');

      const sendBack = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/transitions`)
        .set(auth(member))
        .set('If-Match', `"${version}"`)
        .send({ to: 'IN_PROGRESS' })
        .expect(403);
      expect(sendBack.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('lets a manager verify from In Review regardless of function', async () => {
      const issue = await createIssue({ title: 'Manager verifies' });
      let version = issue.version;

      for (const status of ['IN_PROGRESS', 'IN_REVIEW']) {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/issues/${issue.key}/transitions`)
          .set(auth(member))
          .set('If-Match', `"${version}"`)
          .send({ to: status })
          .expect(200);
        version = res.body.version;
      }

      await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/transitions`)
        .set(auth(manager))
        .set('If-Match', `"${version}"`)
        .send({ to: 'DONE' })
        .expect(200);
    });

    it('rejects a jump from To Do straight to Done', async () => {
      const issue = await createIssue({ title: 'Skip ahead' });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/transitions`)
        .set(auth(member))
        .set('If-Match', `"${issue.version}"`)
        .send({ to: 'DONE' })
        .expect(422);

      expect(res.body.code).toBe('INVALID_TRANSITION');
      expect(res.body.from).toBe('TO_DO');
      expect(res.body.to).toBe('DONE');
    });

    it('lets a QA member send an issue back from In Review', async () => {
      const issue = await createIssue({ title: 'Sent back' });
      let version = issue.version;

      for (const status of ['IN_PROGRESS', 'IN_REVIEW']) {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/issues/${issue.key}/transitions`)
          .set(auth(member))
          .set('If-Match', `"${version}"`)
          .send({ to: status })
          .expect(200);
        version = res.body.version;
      }

      const back = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/transitions`)
        .set(auth(qa))
        .set('If-Match', `"${version}"`)
        .send({ to: 'IN_PROGRESS' })
        .expect(200);

      expect(back.body.status).toBe('IN_PROGRESS');
    });

    it('only lets a manager or admin reopen a Done issue', async () => {
      const issue = await createIssue({ title: 'Reopen me' });
      let version = issue.version;

      for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/issues/${issue.key}/transitions`)
          .set(auth(status === 'DONE' ? qa : member))
          .set('If-Match', `"${version}"`)
          .send({ to: status })
          .expect(200);
        version = res.body.version;
      }

      const refused = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/transitions`)
        .set(auth(member))
        .set('If-Match', `"${version}"`)
        .send({ to: 'IN_PROGRESS' })
        .expect(403);
      expect(refused.body.code).toBe('FORBIDDEN_ROLE');

      const reopened = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/transitions`)
        .set(auth(manager))
        .set('If-Match', `"${version}"`)
        .send({ to: 'IN_PROGRESS' })
        .expect(200);
      expect(reopened.body.status).toBe('IN_PROGRESS');
      expect(reopened.body.doneAt).toBeNull();
    });
  });

  describe('immutability and access', () => {
    it('refuses to change the type', async () => {
      const issue = await createIssue({ title: 'Type is fixed' });

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(manager))
        .set('If-Match', `"${issue.version}"`)
        .send({ type: 'BUG' })
        .expect(422);

      expect(res.body.code).toBe('FIELD_IMMUTABLE');
    });

    it('hides an issue from a non-member behind 404', async () => {
      const issue = await createIssue({ title: 'Private' });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}`)
        .set(auth(other))
        .expect(404);

      expect(res.body.code).toBe('NOT_FOUND');
      expect(JSON.stringify(res.body)).not.toContain('Private');
    });

    it('returns 404 for a malformed key', async () => {
      await request(app.getHttpServer()).get('/api/v1/issues/not-a-key').set(auth(manager)).expect(404);
    });
  });

  describe('search and filter', () => {
    it('finds an issue by its full key', async () => {
      const issue = await createIssue({ title: 'Findable by key' });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/issues?q=${encodeURIComponent(issue.key)}`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.items[0].key).toBe(issue.key);
    });

    it('matches the title case-insensitively', async () => {
      await createIssue({ title: 'Unique Searchable Title' });

      const res = await request(app.getHttpServer())
        .get('/api/v1/issues?q=unique searchable')
        .set(auth(manager))
        .expect(200);

      expect(res.body.items.some((i: { title: string }) => i.title === 'Unique Searchable Title')).toBe(true);
    });

    it('combines filters and paginates with a total count', async () => {
      const bugFields = {
        environment: 'Staging',
        stepsToReproduce: '1. Reproduce',
        expectedResult: 'Works',
        actualResult: 'Broken',
        severity: 'MAJOR',
      };
      await createIssue({ type: 'BUG', title: 'Filtered bug A', priority: 'HIGH', bugDetails: bugFields });
      await createIssue({ type: 'BUG', title: 'Filtered bug B', priority: 'HIGH', bugDetails: bugFields });
      await createIssue({ type: 'TASK', title: 'Filtered task', priority: 'HIGH' });

      const res = await request(app.getHttpServer())
        .get('/api/v1/issues?type=BUG&priority=HIGH&size=1&page=1')
        .set(auth(manager))
        .expect(200);

      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].type).toBe('BUG');
      expect(res.body.total).toBeGreaterThanOrEqual(2);
      expect(res.body.totalPages).toBeGreaterThanOrEqual(2);
    });

    it('only returns issues from projects the caller belongs to', async () => {
      const outsideKey = uniqueKey();
      createdKeys.push(outsideKey);
      const otherManager = await createUser('PROJECT_MANAGER');
      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(otherManager))
        .send({ key: outsideKey, name: 'Other project', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${outsideKey}/issues`)
        .set(auth(otherManager))
        .send({ type: 'TASK', title: 'Should not leak' })
        .expect(201);

      const res = await request(app.getHttpServer()).get('/api/v1/issues').set(auth(manager)).expect(200);

      expect(res.body.items.every((i: { projectKey: string }) => i.projectKey === projectKey)).toBe(true);
    });

    it('rejects an out-of-range page size', async () => {
      await request(app.getHttpServer()).get('/api/v1/issues?size=1000').set(auth(manager)).expect(400);
    });
  });

  describe('backlog ranking', () => {
    it('moves an issue above another and persists the order', async () => {
      const low = await createIssue({ title: 'Rank low' });
      const mid = await createIssue({ title: 'Rank mid' });
      const high = await createIssue({ title: 'Rank high' });

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/backlog/rank`)
        .set(auth(manager))
        .send({ issueKey: high.key, beforeKey: low.key })
        .expect(200);

      const backlog = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/backlog?size=200`)
        .set(auth(member))
        .expect(200);

      const keys = backlog.body.items.map((i: { key: string }) => i.key);
      expect(keys.indexOf(high.key)).toBeLessThan(keys.indexOf(low.key));
      expect(keys.indexOf(low.key)).toBeLessThan(keys.indexOf(mid.key));
    });

    it('rejects a rank request that names neither neighbour', async () => {
      const issue = await createIssue({ title: 'Rank nowhere' });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/backlog/rank`)
        .set(auth(manager))
        .send({ issueKey: issue.key })
        .expect(422);

      expect(res.body.field).toBe('beforeKey');
    });

    it('refuses to let a team member reorder the backlog', async () => {
      const issue = await createIssue({ title: 'Rank denied' });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/backlog/rank`)
        .set(auth(member))
        .send({ issueKey: issue.key, beforeKey: issue.key })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });
  });

  describe('archived projects', () => {
    it('are read-only', async () => {
      const archivedKey = uniqueKey();
      createdKeys.push(archivedKey);
      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key: archivedKey, name: 'Archived project', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      const issue = await request(app.getHttpServer())
        .post(`/api/v1/projects/${archivedKey}/issues`)
        .set(auth(manager))
        .send({ type: 'TASK', title: 'Created before archiving' })
        .expect(201);

      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${archivedKey}`)
        .set(auth(manager))
        .send({ isArchived: true })
        .expect(200);

      const create = await request(app.getHttpServer())
        .post(`/api/v1/projects/${archivedKey}/issues`)
        .set(auth(manager))
        .send({ type: 'TASK', title: 'Should fail' })
        .expect(409);
      expect(create.body.code).toBe('PROJECT_ARCHIVED');

      const edit = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.body.key}`)
        .set(auth(manager))
        .set('If-Match', `"${issue.body.version}"`)
        .send({ priority: 'HIGH' })
        .expect(409);
      expect(edit.body.code).toBe('PROJECT_ARCHIVED');
    });
  });
});
