import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { createTestApp, resetLoginRateLimit } from './setup-app';

describe('Comments, activity, links and reports', () => {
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
    const email = `m4-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const passwords = new PasswordService(new ConfigService(process.env));

    const user = await owner.user.create({
      data: {
        email,
        fullName: 'Milestone Four User',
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

  async function createOrg(user: { token: string }) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set(auth(user))
      .send({ name: `Org ${Date.now()}-${Math.floor(Math.random() * 1e6)}` })
      .expect(201);
    createdOrgIds.push(res.body.id as string);
    return res.body.id as string;
  }

  async function createProject(key: string, user = manager, organizationId = orgId) {
    createdKeys.push(key);
    const res = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth(user))
      .send({
        key,
        name: 'M4 project',
        startDate: '2026-11-02',
        endDate: '2027-01-22',
        organizationId,
      })
      .expect(201);
    return res.body;
  }

  beforeAll(async () => {
    app = await createTestApp();

    manager = await createUser('PM');
    member = await createUser('MEMBER');
    outsider = await createUser('MEMBER');

    orgId = await createOrg(manager);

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

  async function createIssue(body: Record<string, unknown> = {}, user = manager, key = projectKey) {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${key}/issues`)
      .set(auth(user))
      .send({ type: 'STORY', title: 'Untitled', ...body })
      .expect(201);
    return res.body;
  }

  async function transition(issueKey: string, to: string, user = manager) {
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/issues/${issueKey}`)
      .set(auth(user))
      .expect(200);
    const current = detail.body.version;

    const res = await request(app.getHttpServer())
      .post(`/api/v1/issues/${issueKey}/transition`)
      .set(auth(user))
      .set('If-Match', `"${current}"`)
      .send({ to })
      .expect(200);
    return res.body;
  }

  describe('comments', () => {
    it('shows the author and time, oldest first', async () => {
      const issue = await createIssue({ title: 'Comment target' });

      await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(member))
        .send({ body: 'Repro steps updated' })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(manager))
        .send({ body: 'Second comment' })
        .expect(201);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(member))
        .expect(200);

      expect(res.body).toHaveLength(2);
      expect(res.body[0].body).toBe('Repro steps updated');
      expect(res.body[0].author.fullName).toBe('Milestone Four User');
      expect(res.body[0].createdAt).toEqual(expect.any(String));
      expect(res.body[1].body).toBe('Second comment');
      expect(new Date(res.body[1].createdAt).getTime()).toBeGreaterThanOrEqual(
        new Date(res.body[0].createdAt).getTime(),
      );
    });

    it('rejects an empty body', async () => {
      const issue = await createIssue({ title: 'Empty comment' });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(member))
        .send({ body: '   ' })
        .expect(422);

      expect(res.body.field).toBe('body');
    });

    it('refuses a non-member with 403', async () => {
      const issue = await createIssue({ title: 'Private comments' });

      const post = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(outsider))
        .send({ body: 'Should not work' })
        .expect(403);
      expect(post.body.code).toBe('NOT_A_MEMBER');

      const list = await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(outsider))
        .expect(403);
      expect(list.body.code).toBe('NOT_A_MEMBER');
    });

    it('marks an edited comment and keeps both versions in the activity log', async () => {
      const issue = await createIssue({ title: 'Editable comment' });

      const created = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(member))
        .send({ body: 'Repro steps updatd' })
        .expect(201);

      const edited = await request(app.getHttpServer())
        .patch(`/api/v1/comments/${created.body.id}`)
        .set(auth(member))
        .send({ body: 'Repro steps updated' })
        .expect(200);

      expect(edited.body.body).toBe('Repro steps updated');
      expect(edited.body.isEdited).toBe(true);
      expect(edited.body.editedAt).not.toBeNull();

      const activity = await owner.activity.findMany({
        where: { issueId: BigInt(issue.id), action: 'COMMENT_EDITED' },
      });
      expect(activity).toHaveLength(1);
      expect(activity[0].oldValue).toBe('Repro steps updatd');
      expect(activity[0].newValue).toBe('Repro steps updated');
    });

    it("refuses to edit someone else's comment", async () => {
      const issue = await createIssue({ title: 'Not yours' });

      const created = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(member))
        .send({ body: 'Mine' })
        .expect(201);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/comments/${created.body.id}`)
        .set(auth(manager))
        .send({ body: 'Changed by another' })
        .expect(403);

      expect(res.body.code).toBe('NOT_AUTHOR');
    });

    it('refuses to edit after the 15-minute window', async () => {
      const issue = await createIssue({ title: 'Too late' });

      const created = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(member))
        .send({ body: 'Original' })
        .expect(201);

      await owner.comment.update({
        where: { id: BigInt(created.body.id) },
        data: { createdAt: new Date(Date.now() - 16 * 60 * 1000) },
      });

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/comments/${created.body.id}`)
        .set(auth(member))
        .send({ body: 'Too late now' })
        .expect(403);

      expect(res.body.code).toBe('COMMENT_EDIT_WINDOW_EXPIRED');
    });

    it('allows an edit inside the window', async () => {
      const issue = await createIssue({ title: 'Still fresh' });

      const created = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(member))
        .send({ body: 'Original' })
        .expect(201);

      await owner.comment.update({
        where: { id: BigInt(created.body.id) },
        data: { createdAt: new Date(Date.now() - 10 * 60 * 1000) },
      });

      await request(app.getHttpServer())
        .patch(`/api/v1/comments/${created.body.id}`)
        .set(auth(member))
        .send({ body: 'Still editable' })
        .expect(200);
    });

    it('tells the people an @mention names', async () => {
      const issue = await createIssue({ title: 'Mention target' });

      const mentioned = await owner.user.findUniqueOrThrow({
        where: { email: 'hasan@stacklist.local' },
      });
      await owner.projectMember.create({
        data: { projectId: BigInt((await owner.project.findFirstOrThrow({ where: { key: projectKey } })).id), userId: mentioned.id, role: 'MEMBER' },
      });

      const before = await owner.notification.count({
        where: { userId: mentioned.id, type: 'MENTIONED', issueId: BigInt(issue.id) },
      });

      await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(member))
        .send({ body: '@Hasan Mahmud please take a look' })
        .expect(201);

      const after = await owner.notification.count({
        where: { userId: mentioned.id, type: 'MENTIONED', issueId: BigInt(issue.id) },
      });

      expect(after).toBe(before + 1);
    });
  });

  describe('activity', () => {
    it('records a status change with old and new values', async () => {
      const issue = await createIssue({ title: 'Traceable' });

      await transition(issue.key, 'IN_PROGRESS', member);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}/activity`)
        .set(auth(manager))
        .expect(200);

      const change = res.body.find((a: { field: string }) => a.field === 'status');
      expect(change.oldValue).toBe('TODO');
      expect(change.newValue).toBe('IN_PROGRESS');
      expect(change.actor.fullName).toBe('Milestone Four User');
      expect(change.createdAt).toEqual(expect.any(String));
    });

    it('refuses every mutating method on activity', async () => {
      for (const [method, path] of [
        ['post', '/api/v1/activity'],
        ['patch', '/api/v1/activity/1'],
        ['put', '/api/v1/activity/1'],
        ['delete', '/api/v1/activity/1'],
      ] as const) {
        const res = await request(app.getHttpServer())[method](path).set(auth(manager)).send({});
        expect(res.status).toBe(405);
        expect(res.body.code).toBe('METHOD_NOT_ALLOWED');
      }
    });

    it('refuses a non-member with 403', async () => {
      const issue = await createIssue({ title: 'Hidden history' });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}/activity`)
        .set(auth(outsider))
        .expect(403);

      expect(res.body.code).toBe('NOT_A_MEMBER');
    });
  });

  describe('issue links', () => {
    it('links two issues and lists both directions', async () => {
      const from = await createIssue({ type: 'STORY', title: 'Link source' });
      const to = await createIssue({ type: 'TASK', title: 'Link target' });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/issues/${from.key}/links`)
        .set(auth(member))
        .send({ toKey: to.key, kind: 'BLOCKS' })
        .expect(201);

      expect(res.body.kind).toBe('BLOCKS');

      const outbound = await request(app.getHttpServer())
        .get(`/api/v1/issues/${from.key}/links`)
        .set(auth(member))
        .expect(200);
      expect(outbound.body[0].direction).toBe('outbound');
      expect(outbound.body[0].key).toBe(to.key);
      expect(outbound.body[0].kind).toBe('BLOCKS');

      const inbound = await request(app.getHttpServer())
        .get(`/api/v1/issues/${to.key}/links`)
        .set(auth(member))
        .expect(200);
      expect(inbound.body[0].direction).toBe('inbound');
      expect(inbound.body[0].key).toBe(from.key);
    });

    it('refuses to link an issue to itself', async () => {
      const issue = await createIssue({ type: 'STORY', title: 'Self link' });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/links`)
        .set(auth(manager))
        .send({ toKey: issue.key, kind: 'RELATES' })
        .expect(422);

      expect(res.body.code).toBe('LINK_INVALID');
    });

    it('refuses to link to an issue in another project', async () => {
      const otherKey = uniqueKey();
      await createProject(otherKey);

      const outside = await createIssue({ type: 'STORY', title: 'Outside' }, manager, otherKey);
      const mine = await createIssue({ type: 'STORY', title: 'Mine' });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/issues/${mine.key}/links`)
        .set(auth(manager))
        .send({ toKey: outside.key, kind: 'RELATES' })
        .expect(404);

      expect(res.body.code).toBe('NOT_FOUND');
    });

    it('removes a link by its id', async () => {
      const from = await createIssue({ type: 'STORY', title: 'Unlink source' });
      const to = await createIssue({ type: 'STORY', title: 'Unlink target' });

      const created = await request(app.getHttpServer())
        .post(`/api/v1/issues/${from.key}/links`)
        .set(auth(manager))
        .send({ toKey: to.key, kind: 'DUPLICATES' })
        .expect(201);

      await request(app.getHttpServer())
        .delete(`/api/v1/issues/${from.key}/links/${created.body.id}`)
        .set(auth(manager))
        .expect(204);

      const list = await request(app.getHttpServer())
        .get(`/api/v1/issues/${from.key}/links`)
        .set(auth(member))
        .expect(200);
      expect(list.body).toHaveLength(0);
    });
  });

  describe('burndown', () => {
    async function setUpSprint() {
      const key = uniqueKey();
      await createProject(key);

      const start = new Date();
      start.setUTCDate(start.getUTCDate() - 7);
      const startDate = start.toISOString().slice(0, 10);

      const sprint = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/sprints`)
        .set(auth(manager))
        .send({ name: 'Burndown sprint', startDate })
        .expect(201);

      const five = await createIssue({ type: 'STORY', title: 'Five points', storyPoints: 5 }, manager, key);
      const eight = await createIssue({ type: 'STORY', title: 'Eight points', storyPoints: 8 }, manager, key);

      for (const issue of [five, eight]) {
        await request(app.getHttpServer())
          .post(`/api/v1/issues/${issue.key}/sprint`)
          .set(auth(manager))
          .send({ sprintId: sprint.body.id })
          .expect(200);
      }

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/start`)
        .set(auth(manager))
        .expect(200);

      return { key, sprint: sprint.body, five, eight };
    }

    it('runs the ideal line from committed points down to zero', async () => {
      const { sprint } = await setUpSprint();

      const res = await request(app.getHttpServer())
        .get(`/api/v1/sprints/${sprint.id}/burndown`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.sprint.committedPoints).toBe(13);
      expect(res.body.totalDays).toBe(14);
      expect(res.body.ideal[0].remainingPoints).toBe(13);
      expect(res.body.ideal[res.body.ideal.length - 1].remainingPoints).toBe(0);
      expect(res.body.series[0].remainingPoints).toBe(13);
    });

    it('drops by the points of an issue that finishes, and rises again when it reopens', async () => {
      const { sprint, five } = await setUpSprint();

      const seriesFor = async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/sprints/${sprint.id}/burndown`)
          .set(auth(manager))
          .expect(200);
        return res.body.series as { day: number; remainingPoints: number; completedPoints: number }[];
      };

      const before = await seriesFor();
      expect(before[0].remainingPoints).toBe(13);

      for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
        await transition(five.key, status, manager);
      }

      const afterDone = await seriesFor();
      const doneDay = afterDone.findIndex((p) => p.completedPoints === 5);
      expect(doneDay).toBeGreaterThanOrEqual(0);
      expect(afterDone[doneDay].remainingPoints).toBe(8);

      await transition(five.key, 'IN_PROGRESS', manager);

      const afterReopen = await seriesFor();
      const last = afterReopen[afterReopen.length - 1];
      expect(last.remainingPoints).toBe(13);
      expect(last.completedPoints).toBe(0);
    });

    it('refuses a non-member with 403', async () => {
      const { sprint } = await setUpSprint();

      const res = await request(app.getHttpServer())
        .get(`/api/v1/sprints/${sprint.id}/burndown`)
        .set(auth(outsider))
        .expect(403);

      expect(res.body.code).toBe('NOT_A_MEMBER');
    });
  });

  describe('sprint report', () => {
    it('shows the agreed figures for a completed sprint', async () => {
      const key = uniqueKey();
      await createProject(key);

      const sprint = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/sprints`)
        .set(auth(manager))
        .send({ name: 'Report sprint', startDate: '2026-11-08', goal: 'Ship it' })
        .expect(201);

      const done = await createIssue({ type: 'STORY', title: 'Done work', storyPoints: 5 }, manager, key);
      const notDone = await createIssue({ type: 'TASK', title: 'Unfinished', storyPoints: 8 }, manager, key);

      for (const issue of [done, notDone]) {
        await request(app.getHttpServer())
          .post(`/api/v1/issues/${issue.key}/sprint`)
          .set(auth(manager))
          .send({ sprintId: sprint.body.id })
          .expect(200);
      }

      for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
        await transition(done.key, status, manager);
      }

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/start`)
        .set(auth(manager))
        .expect(200);

      const late = await createIssue({ type: 'TASK', title: 'Added after start', storyPoints: 3 }, manager, key);
      await request(app.getHttpServer())
        .post(`/api/v1/issues/${late.key}/sprint`)
        .set(auth(manager))
        .send({ sprintId: sprint.body.id })
        .expect(200);

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/complete`)
        .set(auth(manager))
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/sprints/${sprint.body.id}/report`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.totalPoints).toBe(16);
      expect(res.body.donePoints).toBe(5);
      expect(res.body.doneCount).toBe(1);
      expect(res.body.issueCount).toBe(3);
      expect(res.body.issuesAddedAfterStart).toBe(1);
      expect(res.body.pointsAddedAfterStart).toBe(3);
      expect(res.body.carriedOut).toBe(2);
      expect(res.body.sprint.completedAt).not.toBeNull();
      expect(res.body.sprint.goal).toBe('Ship it');
    });
  });

  describe('dashboard', () => {
    it('is open to any member of a project', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/dashboard').set(auth(member)).expect(200);
      expect(res.body.totals).toBeDefined();
    });

    it('returns every widget', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/dashboard').set(auth(manager)).expect(200);

      expect(res.body.projects).toEqual(expect.any(Array));
      expect(res.body.totals.issues).toEqual(expect.any(Number));
      expect(res.body.byType).toEqual(expect.any(Array));
      expect(res.body.byStatus).toEqual(expect.any(Array));
      expect(res.body.byPriority).toEqual(expect.any(Array));
      expect(res.body.activeSprints).toEqual(expect.any(Array));
      expect(res.body.sprintHistory).toEqual(expect.any(Array));
      expect(res.body.overview).toEqual(expect.any(Array));
    });

    it('applies the project filter to every widget', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/dashboard?project=${projectKey}`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.filters.project).toBe(projectKey);
      expect(res.body.projects.every((p: { key: string }) => p.key === projectKey)).toBe(true);
    });

    it('refuses a project the caller does not belong to', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/dashboard?project=ECOM')
        .set(auth(outsider))
        .expect(403);

      expect(res.body.code).toBe('NOT_A_MEMBER');
    });

    it('only counts projects the caller belongs to', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/dashboard').set(auth(manager)).expect(200);

      const mine = await owner.project.findMany({
        where: { members: { some: { userId: BigInt(manager.id) } } },
        select: { key: true },
      });
      const myKeys = mine.map((p) => p.key);

      expect(res.body.projects.every((p: { key: string }) => myKeys.includes(p.key))).toBe(true);
    });
  });
});
