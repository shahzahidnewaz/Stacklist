import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { createTestApp, resetLoginRateLimit } from './setup-app';

describe('Comments, activity, links and reports', () => {
  let app: INestApplication;
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
  });

  const PASSWORD = 'Testpass2026';
  const createdEmails: string[] = [];
  const createdKeys: string[] = [];
  let manager: { id: string; token: string };
  let member: { id: string; token: string };
  let outsider: { id: string; token: string };
  let projectKey: string;

  const uniqueKey = () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let key = '';
    for (const byte of randomBytes(8)) key += alphabet[byte % alphabet.length];
    return key.slice(0, 10);
  };

  async function createUser(role: 'PROJECT_MANAGER' | 'TEAM_MEMBER') {
    const email = `m4-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const { PasswordService } = await import('../src/auth/password.service');
    const { ConfigService } = await import('@nestjs/config');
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

  beforeAll(async () => {
    app = await createTestApp();

    manager = await createUser('PROJECT_MANAGER');
    member = await createUser('TEAM_MEMBER');
    outsider = await createUser('TEAM_MEMBER');

    projectKey = uniqueKey();
    createdKeys.push(projectKey);

    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth(manager))
      .send({ key: projectKey, name: 'M4 project', startDate: '2026-11-02', endDate: '2027-01-22' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/members`)
      .set(auth(manager))
      .send({ userId: member.id })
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
      .send({ type: 'STORY', title: 'Untitled', ...body })
      .expect(201);
    return res.body;
  }

  describe('comments', () => {
    it('shows the author and time, newest last', async () => {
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

    it('hides comments from a non-member behind 404', async () => {
      const issue = await createIssue({ title: 'Private comments' });

      await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(outsider))
        .send({ body: 'Should not work' })
        .expect(404);

      await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}/comments`)
        .set(auth(outsider))
        .expect(404);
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
        where: { entityType: 'COMMENT', entityId: BigInt(created.body.id), action: 'COMMENT_EDITED' },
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
  });

  describe('activity', () => {
    it('records a status change with old and new values', async () => {
      const issue = await createIssue({ title: 'Traceable' });

      await request(app.getHttpServer())
        .post(`/api/v1/issues/${issue.key}/transitions`)
        .set(auth(member))
        .set('If-Match', `"${issue.version}"`)
        .send({ to: 'IN_PROGRESS' })
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}/activity`)
        .set(auth(manager))
        .expect(200);

      const change = res.body.find((a: { field: string }) => a.field === 'status');
      expect(change.oldValue).toBe('TO_DO');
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

    it('hides activity from a non-member', async () => {
      const issue = await createIssue({ title: 'Hidden history' });

      await request(app.getHttpServer())
        .get(`/api/v1/issues/${issue.key}/activity`)
        .set(auth(outsider))
        .expect(404);
    });
  });

  describe('bug links', () => {
    async function createBug(title: string) {
      return createIssue({
        type: 'BUG',
        title,
        bugDetails: {
          environment: 'Staging',
          stepsToReproduce: '1. Reproduce',
          expectedResult: 'Works',
          actualResult: 'Broken',
          severity: 'MAJOR',
        },
      });
    }

    it('links a bug to a story in the same project', async () => {
      const story = await createIssue({ type: 'STORY', title: 'Link target' });
      const bug = await createBug('Linkable bug');

      const res = await request(app.getHttpServer())
        .post(`/api/v1/issues/${bug.key}/links/${story.key}`)
        .set(auth(manager))
        .expect(201);

      expect(res.body.storyKey).toBe(story.key);

      const list = await request(app.getHttpServer())
        .get(`/api/v1/issues/${bug.key}/links`)
        .set(auth(member))
        .expect(200);
      expect(list.body.map((l: { storyKey: string }) => l.storyKey)).toContain(story.key);
    });

    it('refuses to link a bug to a task', async () => {
      const task = await createIssue({ type: 'TASK', title: 'Not a story' });
      const bug = await createBug('Bug for task link');

      const res = await request(app.getHttpServer())
        .post(`/api/v1/issues/${bug.key}/links/${task.key}`)
        .set(auth(manager))
        .expect(422);

      expect(res.body.code).toBe('LINK_INVALID');
    });

    it('refuses to link a story to another story', async () => {
      const first = await createIssue({ type: 'STORY', title: 'First story' });
      const second = await createIssue({ type: 'STORY', title: 'Second story' });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/issues/${first.key}/links/${second.key}`)
        .set(auth(manager))
        .expect(422);

      expect(res.body.code).toBe('LINK_INVALID');
    });

    it('refuses to link to a story in another project', async () => {
      const otherKey = uniqueKey();
      createdKeys.push(otherKey);
      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key: otherKey, name: 'Other', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      const outsideStory = await request(app.getHttpServer())
        .post(`/api/v1/projects/${otherKey}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'Outside story' })
        .expect(201);

      const bug = await createBug('Cross-project bug');

      const res = await request(app.getHttpServer())
        .post(`/api/v1/issues/${bug.key}/links/${outsideStory.body.key}`)
        .set(auth(manager))
        .expect(422);

      expect(res.body.code).toBe('LINK_INVALID');
    });

    it('removes a link', async () => {
      const story = await createIssue({ type: 'STORY', title: 'Unlink target' });
      const bug = await createBug('Unlinkable bug');

      await request(app.getHttpServer())
        .post(`/api/v1/issues/${bug.key}/links/${story.key}`)
        .set(auth(manager))
        .expect(201);

      await request(app.getHttpServer())
        .delete(`/api/v1/issues/${bug.key}/links/${story.key}`)
        .set(auth(manager))
        .expect(204);

      const list = await request(app.getHttpServer())
        .get(`/api/v1/issues/${bug.key}/links`)
        .set(auth(member))
        .expect(200);
      expect(list.body).toHaveLength(0);
    });
  });

  describe('burndown', () => {
    async function setUpSprint() {
      const key = uniqueKey();
      createdKeys.push(key);

      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key, name: 'Burndown project', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      const start = new Date();
      start.setUTCDate(start.getUTCDate() - 7);
      const startDate = start.toISOString().slice(0, 10);

      const sprint = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/sprints`)
        .set(auth(manager))
        .send({ name: 'Burndown sprint', startDate })
        .expect(201);

      const five = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'Five points', storyPoints: 5 })
        .expect(201);

      const eleven = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'Eleven as 8+3', storyPoints: 8 })
        .expect(201);

      for (const issue of [five, eleven]) {
        await request(app.getHttpServer())
          .post(`/api/v1/sprints/${sprint.body.id}/issues`)
          .set(auth(manager))
          .send({ issueKey: issue.body.key })
          .expect(201);
      }

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/start`)
        .set(auth(manager))
        .expect(200);

      return { key, sprint: sprint.body, five: five.body, eight: eleven.body };
    }

    it('runs the ideal line from committed to zero across the sprint', async () => {
      const { sprint } = await setUpSprint();

      const res = await request(app.getHttpServer())
        .get(`/api/v1/sprints/${sprint.id}/burndown`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.sprint.committedPoints).toBe(13);
      expect(res.body.totalDays).toBe(14);
      expect(res.body.ideal[0].remainingPoints).toBe(13);
      expect(res.body.ideal[res.body.ideal.length - 1].remainingPoints).toBe(0);

      const midpoint = res.body.ideal[7].remainingPoints;
      expect(midpoint).toBeGreaterThan(0);
      expect(midpoint).toBeLessThan(13);
    });

    it('rises again when a Done issue is reopened', async () => {
      const { sprint, five, eight } = await setUpSprint();

      const seriesFor = async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/sprints/${sprint.id}/burndown`)
          .set(auth(manager))
          .expect(200);
        return res.body.series as { day: number; remainingPoints: number; completedPoints: number }[];
      };

      const before = await seriesFor();
      expect(before[0].remainingPoints).toBe(13);

      let version = five.version;
      for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/issues/${five.key}/transitions`)
          .set(auth(manager))
          .set('If-Match', `"${version}"`)
          .send({ to: status })
          .expect(200);
        version = res.body.version;
      }

      const afterDone = await seriesFor();
      const doneDay = afterDone.findIndex((p) => p.completedPoints === 5);
      expect(doneDay).toBeGreaterThanOrEqual(0);
      expect(afterDone[doneDay].remainingPoints).toBe(8);

      await request(app.getHttpServer())
        .post(`/api/v1/issues/${five.key}/transitions`)
        .set(auth(manager))
        .set('If-Match', `"${version}"`)
        .send({ to: 'IN_PROGRESS' })
        .expect(200);

      const afterReopen = await seriesFor();
      const reopenDay = afterReopen.findIndex((p, i) => i > doneDay && p.completedPoints === 0);
      expect(reopenDay).toBeGreaterThan(doneDay);
      expect(afterReopen[reopenDay].remainingPoints).toBe(13);

      const finalDay = afterReopen[afterReopen.length - 1];
      expect(finalDay.remainingPoints).toBe(13);
      expect(finalDay.completedPoints).toBe(0);
      expect(eight.storyPoints).toBe(8);
    });

    it('hides the burndown from a non-member', async () => {
      const { sprint } = await setUpSprint();

      await request(app.getHttpServer())
        .get(`/api/v1/sprints/${sprint.id}/burndown`)
        .set(auth(outsider))
        .expect(404);
    });
  });

  describe('sprint report', () => {
    it('shows the agreed figures for a closed sprint', async () => {
      const key = uniqueKey();
      createdKeys.push(key);

      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key, name: 'Report project', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      const sprint = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/sprints`)
        .set(auth(manager))
        .send({ name: 'Report sprint', startDate: '2026-11-08', goal: 'Ship it' })
        .expect(201);

      const done = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'Done work', storyPoints: 5 })
        .expect(201);
      const notDone = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'TASK', title: 'Unfinished work', storyPoints: 8 })
        .expect(201);

      for (const issue of [done, notDone]) {
        await request(app.getHttpServer())
          .post(`/api/v1/sprints/${sprint.body.id}/issues`)
          .set(auth(manager))
          .send({ issueKey: issue.body.key })
          .expect(201);
      }

      let version = done.body.version;
      for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/issues/${done.body.key}/transitions`)
          .set(auth(manager))
          .set('If-Match', `"${version}"`)
          .send({ to: status })
          .expect(200);
        version = res.body.version;
      }

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/start`)
        .set(auth(manager))
        .expect(200);

      const late = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'TASK', title: 'Added after start', storyPoints: 3 })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: late.body.key })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/close`)
        .set(auth(manager))
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/sprints/${sprint.body.id}/report`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.committedPoints).toBe(13);
      expect(res.body.completedPoints).toBe(5);
      expect(res.body.completionPercent).toBe(38);
      expect(res.body.issuesCompleted).toBe(1);
      expect(res.body.issuesNotCompleted).toBe(2);
      expect(res.body.issuesAddedAfterStart).toBe(1);
      expect(res.body.pointsAddedAfterStart).toBe(3);
      expect(res.body.sprint.closedAt).not.toBeNull();
      expect(res.body.sprint.goal).toBe('Ship it');
    });
  });

  describe('dashboard', () => {
    it('is refused to a team member', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/dashboard').set(auth(member)).expect(403);
      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('returns every widget for a manager', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/dashboard').set(auth(manager)).expect(200);

      expect(res.body.activeProjects).toEqual(expect.any(Array));
      expect(res.body.issuesByProject).toEqual(expect.any(Array));
      expect(res.body.issuesByType).toEqual(expect.any(Object));
      expect(res.body.issuesByPriority).toEqual(expect.any(Object));
      expect(res.body.issuesByStatus).toEqual(expect.any(Object));
      expect(res.body.activeSprintProgress).toEqual(expect.any(Array));
      expect(res.body.bugsBySeverity).toEqual(expect.any(Object));
      expect(res.body.bugsByStatus).toEqual(expect.any(Object));
      expect(res.body.sprintHistory).toEqual(expect.any(Array));
      expect(res.body.workload.members).toEqual(expect.any(Array));
      expect(typeof res.body.completedPoints).toBe('number');
      expect(typeof res.body.remainingPoints).toBe('number');
    });

    it('applies the type filter to every widget', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/dashboard?type=BUG')
        .set(auth(manager))
        .expect(200);

      expect(Object.keys(res.body.issuesByType)).toEqual(['BUG']);
      expect(res.body.totals.issues).toBe(res.body.totals.bugs);
    });

    it('applies the project filter to every widget', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/dashboard?project=${projectKey}`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.filters.project).toBe(projectKey);
      expect(res.body.issuesByProject.every((p: { key: string }) => p.key === projectKey)).toBe(true);
      expect(res.body.activeProjects.every((p: { key: string }) => p.key === projectKey)).toBe(true);
    });

    it('sorts the workload by open points, highest first', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/dashboard').set(auth(manager)).expect(200);

      const points = res.body.workload.members.map((m: { openPoints: number }) => m.openPoints);
      const sorted = [...points].sort((a: number, b: number) => b - a);
      expect(points).toEqual(sorted);
    });

    it('only counts projects the caller belongs to', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/dashboard').set(auth(manager)).expect(200);

      const mine = await owner.project.findMany({
        where: { members: { some: { userId: BigInt(manager.id) } } },
        select: { key: true },
      });
      const myKeys = mine.map((p) => p.key);

      expect(
        res.body.issuesByProject.every((p: { key: string }) => myKeys.includes(p.key)),
      ).toBe(true);
    });
  });
});
