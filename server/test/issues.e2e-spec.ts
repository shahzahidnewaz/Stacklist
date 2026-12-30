import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { createTestApp, resetLoginRateLimit } from './setup-app';

describe('Issues', () => {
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
    const email = `iss-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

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

  async function createProject(key: string, user = manager) {
    createdKeys.push(key);
    const res = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth(user))
      .send({
        key,
        name: 'Issues Test Project',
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
      .send({ name: `Issues org ${Date.now()}` })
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
      .send({ type: 'STORY', title: 'Untitled', ...body });
    return res;
  }

  async function createIssueOk(body: Record<string, unknown> = {}, key = projectKey, user = manager) {
    const res = await createIssue(body, key, user);
    expect(res.status).toBe(201);
    return res.body;
  }

  async function currentVersion(issueKey: string, user = manager) {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/issues/${issueKey}`)
      .set(auth(user))
      .expect(200);
    return res.body.version as number;
  }

  async function patch(issueKey: string, body: Record<string, unknown>, user = manager) {
    const version = await currentVersion(issueKey, user);
    return request(app.getHttpServer())
      .patch(`/api/v1/issues/${issueKey}`)
      .set(auth(user))
      .set('If-Match', `"${version}"`)
      .send(body);
  }

  async function transition(issueKey: string, to: string, user = member, reviewNote?: string) {
    const version = await currentVersion(issueKey, user);
    return request(app.getHttpServer())
      .post(`/api/v1/issues/${issueKey}/transition`)
      .set(auth(user))
      .set('If-Match', `"${version}"`)
      .send(reviewNote ? { to, reviewNote } : { to });
  }

  describe('create', () => {
    it('issues keys in order, starting at 101, with status To Do', async () => {
      const key = uniqueKey();
      await createProject(key);

      const first = await createIssueOk({ title: 'First' }, key);
      const second = await createIssueOk({ title: 'Second' }, key);

      expect(first.key).toBe(`${key}-101`);
      expect(second.key).toBe(`${key}-102`);
      expect(first.status).toBe('TODO');
      expect(first.priority).toBe('MEDIUM');
      expect(first.reporter.id).toBe(manager.id);
      expect(first.version).toBe(1);
    });

    it('never duplicates a key under concurrency', async () => {
      const key = uniqueKey();
      await createProject(key);

      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) => createIssue({ title: `Concurrent ${i}` }, key)),
      );

      for (const res of results) expect(res.status).toBe(201);

      const keys = results.map((r) => r.body.key);
      expect(new Set(keys).size).toBe(keys.length);

      const numbers = keys.map((k: string) => Number(k.split('-')[1])).sort((a: number, b: number) => a - b);
      expect(numbers).toEqual([101, 102, 103, 104, 105, 106, 107, 108]);
    });

    it('rejects a blank title naming the field', async () => {
      const res = await createIssue({ title: '   ' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('requires the bug-only fields when the type is BUG', async () => {
      const res = await createIssue({ type: 'BUG', title: 'Broken thing' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('stores the bug-only fields for a complete bug', async () => {
      const res = await createIssue({
        type: 'BUG',
        title: 'Broken thing',
        bugDetails: {
          environment: 'Staging, Chrome 130',
          stepsToReproduce: '1. Open the page\n2. Click twice',
          expectedResult: 'One submission',
          actualResult: 'Two submissions',
          severity: 'HIGH',
        },
      });

      expect(res.status).toBe(201);
      expect(res.body.bugDetails).toMatchObject({
        environment: 'Staging, Chrome 130',
        expectedResult: 'One submission',
        actualResult: 'Two submissions',
        severity: 'HIGH',
      });
    });

    it('refuses a non-member with 403', async () => {
      const res = await createIssue({ title: 'Not mine' }, projectKey, outsider);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NOT_A_MEMBER');
    });
  });

  describe('story points', () => {
    it.each([1, 2, 3, 5, 8, 13])('accepts %i', async (points) => {
      const res = await createIssue({ title: `${points} points`, storyPoints: points });
      expect(res.status).toBe(201);
      expect(res.body.storyPoints).toBe(points);
    });

    it.each([0, 4, 6, 20, -1])('rejects %i with INVALID_POINTS', async (points) => {
      const res = await createIssue({ title: `${points} points`, storyPoints: points });
      expect([400, 422]).toContain(res.status);

      if (res.status === 422) expect(res.body.code).toBe('INVALID_POINTS');
      else expect(res.body.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('assignee', () => {
    it('accepts a project member', async () => {
      const res = await createIssue({ title: 'Assigned', assigneeId: member.id });
      expect(res.status).toBe(201);
      expect(res.body.assignee.id).toBe(member.id);
    });

    it('lets a member assign themselves', async () => {
      const res = await createIssue({ title: 'Mine', assigneeId: member.id }, projectKey, member);
      expect(res.status).toBe(201);
      expect(res.body.assignee.id).toBe(member.id);
    });

    it('lets a member assign anyone on the project', async () => {
      const res = await createIssue({ title: 'Theirs', assigneeId: manager.id }, projectKey, member);
      expect(res.status).toBe(201);
      expect(res.body.assignee.id).toBe(manager.id);
    });

    it('rejects a non-member with ASSIGNEE_NOT_MEMBER', async () => {
      const res = await createIssue({ title: 'Bad assignee', assigneeId: outsider.id });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('ASSIGNEE_NOT_MEMBER');
    });

    it('records a reassignment in the activity history', async () => {
      const issue = await createIssueOk({ title: 'Reassign me' });

      const res = await patch(issue.key, { assigneeId: member.id });
      expect(res.status).toBe(200);
      expect(res.body.assignee.id).toBe(member.id);

      const activity = await owner.activity.findMany({
        where: { issueId: BigInt(issue.id), action: 'ASSIGNEE_CHANGED' },
      });
      expect(activity.length).toBeGreaterThanOrEqual(1);
    });

    it('unassigns when assigneeId is null', async () => {
      const issue = await createIssueOk({ title: 'Unassign me', assigneeId: member.id });

      const res = await patch(issue.key, { assigneeId: null });
      expect(res.status).toBe(200);
      expect(res.body.assignee).toBeNull();
    });
  });

  describe('optimistic locking', () => {
    it('requires If-Match', async () => {
      const issue = await createIssueOk({ title: 'Needs a version' });

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/issues/${issue.key}`)
        .set(auth(manager))
        .send({ title: 'No header' })
        .expect(428);

      expect(res.body.code).toBe('PRECONDITION_REQUIRED');
    });

    it('increments the version on every accepted edit', async () => {
      const issue = await createIssueOk({ title: 'Versioned' });

      const first = await patch(issue.key, { title: 'Second' });
      expect(first.status).toBe(200);
      expect(first.body.version).toBe(issue.version + 1);

      const second = await patch(issue.key, { title: 'Third' });
      expect(second.status).toBe(200);
      expect(second.body.version).toBe(issue.version + 2);
    });

    it('rejects the second of two concurrent edits and returns the current issue', async () => {
      const issue = await createIssueOk({ title: 'Race' });

      const results = await Promise.all([
        request(app.getHttpServer())
          .patch(`/api/v1/issues/${issue.key}`)
          .set(auth(manager))
          .set('If-Match', `"${issue.version}"`)
          .send({ title: 'Winner' }),
        request(app.getHttpServer())
          .patch(`/api/v1/issues/${issue.key}`)
          .set(auth(member))
          .set('If-Match', `"${issue.version}"`)
          .send({ title: 'Loser' }),
      ]);

      const ok = results.filter((r) => r.status === 200);
      const conflict = results.filter((r) => r.status === 409);

      expect(ok).toHaveLength(1);
      expect(conflict).toHaveLength(1);
      expect(conflict[0].body.code).toBe('VERSION_CONFLICT');
      expect(conflict[0].body.issue).toBeDefined();
    });
  });

  describe('status workflow', () => {
    it('lets any member move an issue to any status', async () => {
      const issue = await createIssueOk({ title: 'Free movement' });

      for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE', 'TODO', 'DONE']) {
        const res = await transition(issue.key, status, member);
        expect(res.status).toBe(200);
        expect(res.body.status).toBe(status);
      }
    });

    it('sets doneAt when an issue reaches Done and clears it afterwards', async () => {
      const issue = await createIssueOk({ title: 'Done stamp' });

      const done = await transition(issue.key, 'DONE', member);
      expect(done.body.doneAt).not.toBeNull();

      const reopened = await transition(issue.key, 'IN_PROGRESS', member);
      expect(reopened.body.doneAt).toBeNull();
      expect(reopened.body.reopenedAt).not.toBeNull();
    });

    it('records the note when work is sent back from review', async () => {
      const issue = await createIssueOk({ title: 'Send me back' });

      await transition(issue.key, 'IN_REVIEW', member);

      const back = await transition(issue.key, 'IN_PROGRESS', manager, 'Needs tests');
      expect(back.status).toBe(200);
      expect(back.body.reviewNote).toBe('Needs tests');

      const comment = await owner.comment.findFirst({
        where: { issueId: BigInt(issue.id) },
        orderBy: { createdAt: 'desc' },
      });
      expect(comment?.body).toContain('Needs tests');
    });

    it('records every status change in the activity history', async () => {
      const issue = await createIssueOk({ title: 'Traced' });

      await transition(issue.key, 'IN_PROGRESS', member);

      const activity = await owner.activity.findMany({
        where: { issueId: BigInt(issue.id), action: 'STATUS_CHANGED' },
      });
      expect(activity.length).toBeGreaterThanOrEqual(1);
      expect(activity[activity.length - 1].oldValue).toBe('TODO');
      expect(activity[activity.length - 1].newValue).toBe('IN_PROGRESS');
    });

    it('lets a member reopen a Done issue', async () => {
      const issue = await createIssueOk({ title: 'Reopenable' });

      await transition(issue.key, 'DONE', member);
      const res = await transition(issue.key, 'IN_PROGRESS', member);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('IN_PROGRESS');
    });
  });

  describe('immutability and access', () => {
    it('refuses to change the type', async () => {
      const issue = await createIssueOk({ type: 'STORY', title: 'Fixed type' });

      const res = await patch(issue.key, { type: 'TASK' });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('FIELD_IMMUTABLE');
    });

    it('refuses a non-member with 403', async () => {
      const issue = await createIssueOk({ title: 'Hidden' });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}`)
        .set(auth(outsider))
        .expect(403);

      expect(res.body.code).toBe('NOT_A_MEMBER');
    });

    it('returns 404 for a malformed key', async () => {
      await request(app.getHttpServer()).get('/api/v1/issues/not-a-key').set(auth(manager)).expect(404);
    });

    it('lets only a project manager delete an issue', async () => {
      const issue = await createIssueOk({ title: 'Deletable' });

      const refused = await request(app.getHttpServer())
        .delete(`/api/v1/issues/${issue.key}`)
        .set(auth(member))
        .expect(403);
      expect(refused.body.code).toBe('FORBIDDEN_ROLE');

      await request(app.getHttpServer())
        .delete(`/api/v1/issues/${issue.key}`)
        .set(auth(manager))
        .expect(204);

      await request(app.getHttpServer()).get(`/api/v1/issues/${issue.key}`).set(auth(manager)).expect(404);
    });
  });

  describe('search and filter', () => {
    it('finds an issue by its full key', async () => {
      const issue = await createIssueOk({ title: 'Searchable by key' });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/issues?q=${issue.key}`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.items.map((i: { key: string }) => i.key)).toContain(issue.key);
    });

    it('matches the title case-insensitively', async () => {
      const issue = await createIssueOk({ title: 'Case Sensitive Title' });

      const res = await request(app.getHttpServer())
        .get('/api/v1/issues?q=case sensitive')
        .set(auth(manager))
        .expect(200);

      expect(res.body.items.map((i: { key: string }) => i.key)).toContain(issue.key);
    });

    it('filters by type, status and priority', async () => {
      const key = uniqueKey();
      await createProject(key);

      await createIssueOk({ type: 'BUG', title: 'A bug', priority: 'CRITICAL', bugDetails: {
        environment: 'Staging',
        stepsToReproduce: '1. Do it',
        expectedResult: 'Works',
        actualResult: 'Breaks',
        severity: 'CRITICAL',
      } }, key);
      const task = await createIssueOk({ type: 'TASK', title: 'A task', priority: 'LOW' }, key);

      const byType = await request(app.getHttpServer())
        .get(`/api/v1/issues?project=${key}&type=TASK`)
        .set(auth(manager))
        .expect(200);
      expect(byType.body.items.map((i: { key: string }) => i.key)).toEqual([task.key]);

      const byPriority = await request(app.getHttpServer())
        .get(`/api/v1/issues?project=${key}&priority=CRITICAL`)
        .set(auth(manager))
        .expect(200);
      expect(byPriority.body.items).toHaveLength(1);
      expect(byPriority.body.items[0].priority).toBe('CRITICAL');
    });

    it('only returns issues from projects the caller belongs to', async () => {
      const otherKey = uniqueKey();
      await createProject(otherKey);

      const outside = await createIssueOk({ title: 'Outside' }, otherKey);

      const res = await request(app.getHttpServer()).get('/api/v1/issues').set(auth(outsider)).expect(200);
      expect(res.body.items.map((i: { key: string }) => i.key)).not.toContain(outside.key);
    });

    it('paginates', async () => {
      const key = uniqueKey();
      await createProject(key);

      for (let i = 0; i < 5; i += 1) {
        await createIssueOk({ title: `Page ${i}` }, key);
      }

      const res = await request(app.getHttpServer())
        .get(`/api/v1/issues?project=${key}&size=2&page=1`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.items).toHaveLength(2);
      expect(res.body.total).toBe(5);
      expect(res.body.totalPages).toBe(3);
    });
  });

  describe('backlog ranking', () => {
    it('lets a project manager reorder the backlog', async () => {
      const key = uniqueKey();
      await createProject(key);

      const a = await createIssueOk({ title: 'A' }, key);
      const b = await createIssueOk({ title: 'B' }, key);
      const c = await createIssueOk({ title: 'C' }, key);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/backlog/rank`)
        .set(auth(manager))
        .send({ issueKey: c.key, beforeKey: a.key })
        .expect(200);

      expect(res.body.key).toBe(c.key);

      const backlog = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}/backlog?size=200`)
        .set(auth(manager))
        .expect(200);

      expect(backlog.body.items.map((i: { key: string }) => i.key)).toEqual([c.key, a.key, b.key]);
    });

    it('refuses a plain member', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: member.id, role: 'MEMBER' })
        .expect(201);

      const a = await createIssueOk({ title: 'A' }, key);
      const b = await createIssueOk({ title: 'B' }, key);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/backlog/rank`)
        .set(auth(member))
        .send({ issueKey: b.key, beforeKey: a.key })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });
  });

  describe('archived projects', () => {
    it('refuses to create an issue in an archived project', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}`)
        .set(auth(manager))
        .send({ isArchived: true })
        .expect(200);

      const res = await createIssue({ title: 'Into the archive' }, key);
      expect(res.status).toBe(404);
    });
  });
});
