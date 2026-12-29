import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { createTestApp, resetLoginRateLimit } from './setup-app';

describe('Sprints and board', () => {
  let app: INestApplication;
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
  });

  const PASSWORD = 'Testpass2026';
  const createdEmails: string[] = [];
  const createdKeys: string[] = [];
  let manager: { id: string; token: string };
  let secondManager: { id: string; token: string };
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
    const email = `spr-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const { PasswordService } = await import('../src/auth/password.service');
    const { ConfigService } = await import('@nestjs/config');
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

  beforeAll(async () => {
    app = await createTestApp();

    manager = await createUser('PROJECT_MANAGER');
    secondManager = await createUser('PROJECT_MANAGER');
    member = await createUser('TEAM_MEMBER');
    outsider = await createUser('TEAM_MEMBER');

    projectKey = uniqueKey();
    createdKeys.push(projectKey);

    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth(manager))
      .send({ key: projectKey, name: 'Sprints Test Project', startDate: '2026-11-02', endDate: '2027-01-22' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/members`)
      .set(auth(manager))
      .send({ userId: member.id })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/members`)
      .set(auth(manager))
      .send({ userId: secondManager.id })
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

  async function createIssue(body: Record<string, unknown> = {}) {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/issues`)
      .set(auth(manager))
      .send({ type: 'STORY', title: 'Untitled', ...body })
      .expect(201);
    return res.body;
  }

  async function createSprint(name: string, startDate: string, user = manager) {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/sprints`)
      .set(auth(user))
      .send({ name, startDate, goal: 'Ship the thing' })
      .expect(201);
    return res.body;
  }

  async function moveToStatus(key: string, to: string, version: number, user = member) {
    return request(app.getHttpServer())
      .post(`/api/v1/issues/${key}/transitions`)
      .set(auth(user))
      .set('If-Match', `"${version}"`)
      .send({ to })
      .expect(200);
  }

  async function driveToDone(key: string, version: number, user = member) {
    let current = version;
    for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
      const res = await moveToStatus(key, status, current, user);
      current = res.body.version;
    }
    return current;
  }

  describe('create', () => {
    it('derives a 14-day end date and starts PLANNED', async () => {
      const sprint = await createSprint('Sprint A', '2026-11-08');

      expect(sprint.startDate).toBe('2026-11-08');
      expect(sprint.endDate).toBe('2026-11-21');
      expect(sprint.status).toBe('PLANNED');
      expect(sprint.committedPoints).toBeNull();
      expect(sprint.issueCount).toBe(0);
    });

    it('refuses to let a team member create a sprint', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectKey}/sprints`)
        .set(auth(member))
        .send({ name: 'Not allowed', startDate: '2026-11-08' })
        .expect(403);
    });
  });

  describe('plan content', () => {
    it('totals the planned points', async () => {
      const sprint = await createSprint('Plan points', '2026-12-06');
      const five = await createIssue({ title: 'Five points', storyPoints: 5 });
      const three = await createIssue({ title: 'Three points', storyPoints: 3 });
      const eight = await createIssue({ title: 'Eight points', storyPoints: 8 });

      for (const issue of [five, three, eight]) {
        await request(app.getHttpServer())
          .post(`/api/v1/sprints/${sprint.id}/issues`)
          .set(auth(manager))
          .send({ issueKey: issue.key })
          .expect(201);
      }

      const res = await request(app.getHttpServer()).get(`/api/v1/sprints/${sprint.id}`).set(auth(member)).expect(200);
      expect(res.body.issueCount).toBe(3);
      expect(res.body.issues.reduce((t: number, i: { storyPoints: number }) => t + i.storyPoints, 0)).toBe(16);
      expect(res.body.unestimatedCount).toBe(0);
    });

    it('counts unestimated issues separately', async () => {
      const sprint = await createSprint('Plan unestimated', '2026-12-20');
      const unestimated = await createIssue({ title: 'No estimate' });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: unestimated.key })
        .expect(201);

      expect(res.body.issueCount).toBe(1);
      expect(res.body.unestimatedCount).toBe(1);
    });

    it('refuses an issue that is already in another open sprint', async () => {
      const first = await createSprint('Hold A', '2027-01-03');
      const second = await createSprint('Hold B', '2027-01-17');
      const issue = await createIssue({ title: 'Already planned' });

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${first.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: issue.key })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${second.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: issue.key })
        .expect(422);

      expect(res.body.code).toBe('ISSUE_ALREADY_IN_SPRINT');
    });

    it('is idempotent when the same issue is added twice', async () => {
      const sprint = await createSprint('Idempotent', '2027-01-31');
      const issue = await createIssue({ title: 'Twice' });

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: issue.key })
        .expect(201);

      const again = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: issue.key })
        .expect(201);

      expect(again.body.issueCount).toBe(1);
    });

    it('removes an issue back to the backlog', async () => {
      const sprint = await createSprint('Remove from sprint', '2027-02-14');
      const issue = await createIssue({ title: 'Removable' });

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: issue.key })
        .expect(201);

      const removed = await request(app.getHttpServer())
        .delete(`/api/v1/sprints/${sprint.id}/issues/${issue.key}`)
        .set(auth(manager))
        .expect(200);

      expect(removed.body.issueCount).toBe(0);

      const backlog = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/backlog?size=200`)
        .set(auth(member))
        .expect(200);
      expect(backlog.body.items.some((i: { key: string }) => i.key === issue.key)).toBe(true);
    });
  });

  describe('start', () => {
    it('freezes committed points and shows the issues on the board', async () => {
      const sprint = await createSprint('Start me', '2026-11-08');
      const five = await createIssue({ title: 'S five', storyPoints: 5 });
      const three = await createIssue({ title: 'S three', storyPoints: 3 });
      const eight = await createIssue({ title: 'S eight', storyPoints: 8 });

      for (const issue of [five, three, eight]) {
        await request(app.getHttpServer())
          .post(`/api/v1/sprints/${sprint.id}/issues`)
          .set(auth(manager))
          .send({ issueKey: issue.key })
          .expect(201);
      }

      const started = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/start`)
        .set(auth(manager))
        .expect(200);

      expect(started.body.status).toBe('ACTIVE');
      expect(started.body.committedPoints).toBe(16);

      const board = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/board`)
        .set(auth(member))
        .expect(200);
      expect(board.body.sprint.id).toBe(sprint.id);
      expect(board.body.columns).toHaveLength(4);
      expect(board.body.columns[0].cards).toHaveLength(3);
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
      createdKeys.push(key);

      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key, name: 'Race project', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      const sprints = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/projects/${key}/sprints`)
          .set(auth(manager))
          .send({ name: 'S1', startDate: '2026-11-08' })
          .expect(201),
        request(app.getHttpServer())
          .post(`/api/v1/projects/${key}/sprints`)
          .set(auth(manager))
          .send({ name: 'S2', startDate: '2026-11-22' })
          .expect(201),
      ]);

      for (const sprint of sprints) {
        const issue = await request(app.getHttpServer())
          .post(`/api/v1/projects/${key}/issues`)
          .set(auth(manager))
          .send({ type: 'TASK', title: `Content ${sprint.body.id}` })
          .expect(201);

        await request(app.getHttpServer())
          .post(`/api/v1/sprints/${sprint.body.id}/issues`)
          .set(auth(manager))
          .send({ issueKey: issue.body.key })
          .expect(201);
      }

      const results = await Promise.all(
        sprints.map((sprint) =>
          request(app.getHttpServer())
            .post(`/api/v1/sprints/${sprint.body.id}/start`)
            .set(auth(manager))
            .then((res) => ({ status: res.status, body: res.body })),
        ),
      );

      const winners = results.filter((r) => r.status === 200);
      const losers = results.filter((r) => r.status === 409);

      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      expect(losers[0].body.code).toBe('ACTIVE_SPRINT_EXISTS');

      const active = await owner.sprint.count({ where: { project: { key }, status: 'ACTIVE' } });
      expect(active).toBe(1);
    });

    it('refuses a second active sprint', async () => {
      const active = await owner.sprint.findFirstOrThrow({
        where: { project: { key: projectKey }, status: 'ACTIVE' },
      });
      expect(active).toBeDefined();

      const another = await createSprint('Second active', '2027-03-28');
      const issue = await createIssue({ title: 'For the second sprint' });
      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${another.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: issue.key })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${another.id}/start`)
        .set(auth(manager))
        .expect(409);

      expect(res.body.code).toBe('ACTIVE_SPRINT_EXISTS');
    });
  });

  describe('board', () => {
    it('has four columns in workflow order', async () => {
      const board = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/board`)
        .set(auth(member))
        .expect(200);

      expect(board.body.columns.map((c: { status: string }) => c.status)).toEqual([
        'TO_DO',
        'IN_PROGRESS',
        'IN_REVIEW',
        'DONE',
      ]);
      expect(board.body.columns.map((c: { label: string }) => c.label)).toEqual([
        'To Do',
        'In Progress',
        'In Review',
        'Done',
      ]);
    });

    it('exposes key, title, type, priority, points and assignee on each card', async () => {
      const board = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/board`)
        .set(auth(member))
        .expect(200);

      const card = board.body.columns.flatMap((c: { cards: unknown[] }) => c.cards)[0] as Record<string, unknown>;
      expect(card).toMatchObject({
        key: expect.any(String),
        title: expect.any(String),
        type: expect.any(String),
        priority: expect.any(String),
        version: expect.any(Number),
      });
      expect('storyPoints' in card).toBe(true);
      expect('assignee' in card).toBe(true);
    });

    it('filters to the caller own cards with assignee=me', async () => {
      const sprint = await owner.sprint.findFirstOrThrow({
        where: { project: { key: projectKey }, status: 'ACTIVE' },
      });
      const mine = await createIssue({ title: 'Mine on board', assigneeId: member.id });
      const theirs = await createIssue({ title: 'Theirs on board', assigneeId: manager.id });

      for (const issue of [mine, theirs]) {
        await request(app.getHttpServer())
          .post(`/api/v1/sprints/${sprint.id}/issues`)
          .set(auth(manager))
          .send({ issueKey: issue.key })
          .expect(201);
      }

      const board = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/board?assignee=me`)
        .set(auth(member))
        .expect(200);

      const keys = board.body.columns.flatMap((c: { cards: { key: string }[] }) => c.cards.map((x) => x.key));
      expect(keys).toContain(mine.key);
      expect(keys).not.toContain(theirs.key);
    });

    it('filters by type', async () => {
      const sprint = await owner.sprint.findFirstOrThrow({
        where: { project: { key: projectKey }, status: 'ACTIVE' },
      });
      const task = await createIssue({ type: 'TASK', title: 'Board task' });
      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: task.key })
        .expect(201);

      const board = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/board?type=TASK`)
        .set(auth(member))
        .expect(200);

      const cards = board.body.columns.flatMap((c: { cards: { type: string }[] }) => c.cards);
      expect(cards.length).toBeGreaterThan(0);
      expect(cards.every((card: { type: string }) => card.type === 'TASK')).toBe(true);
    });

    it('reports no active sprint rather than failing', async () => {
      const key = uniqueKey();
      createdKeys.push(key);
      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key, name: 'No sprint project', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      const board = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}/board`)
        .set(auth(manager))
        .expect(200);

      expect(board.body.sprint).toBeNull();
      expect(board.body.columns).toEqual([]);
    });

    it('hides the board from a non-member', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectKey}/board`)
        .set(auth(outsider))
        .expect(404);
    });
  });

  describe('close', () => {
    it('keeps Done issues, returns unfinished work to the top of the backlog', async () => {
      const key = uniqueKey();
      createdKeys.push(key);

      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key, name: 'Close project', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      const sprint = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/sprints`)
        .set(auth(manager))
        .send({ name: 'Closing sprint', startDate: '2026-11-08' })
        .expect(201);

      const done = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'Finished', storyPoints: 5 })
        .expect(201);
      const inProgress = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'TASK', title: 'Unfinished', storyPoints: 13 })
        .expect(201);
      const backlog = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'TASK', title: 'Already backlog' })
        .expect(201);

      for (const issue of [done, inProgress]) {
        await request(app.getHttpServer())
          .post(`/api/v1/sprints/${sprint.body.id}/issues`)
          .set(auth(manager))
          .send({ issueKey: issue.body.key })
          .expect(201);
      }

      await driveToDone(done.body.key, done.body.version, manager);

      const started = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/start`)
        .set(auth(manager))
        .expect(200);
      expect(started.body.committedPoints).toBe(18);

      const closed = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/close`)
        .set(auth(manager))
        .expect(200);

      expect(closed.body.status).toBe('CLOSED');
      expect(closed.body.committedPoints).toBe(18);
      expect(closed.body.completedPoints).toBe(5);
      expect(closed.body.issueCount).toBe(1);
      expect(closed.body.issues[0].key).toBe(done.body.key);

      const after = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}/backlog?size=200`)
        .set(auth(manager))
        .expect(200);

      const keys = after.body.items.map((i: { key: string }) => i.key);
      expect(keys).toContain(inProgress.body.key);
      expect(keys).not.toContain(done.body.key);
      expect(keys.indexOf(inProgress.body.key)).toBeLessThan(keys.indexOf(backlog.body.key));

      const returned = after.body.items.find((i: { key: string }) => i.key === inProgress.body.key);
      expect(returned.status).toBe('TO_DO');
    });

    it('rejects closing a sprint that was never started', async () => {
      const sprint = await createSprint('Never started', '2027-04-11');

      const res = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.id}/close`)
        .set(auth(manager))
        .expect(422);

      expect(res.body.code).toBe('SPRINT_NOT_ACTIVE');
    });
  });

  describe('scope change', () => {
    it('records an issue added after start as scope change', async () => {
      const key = uniqueKey();
      createdKeys.push(key);

      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key, name: 'Scope project', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      const sprint = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/sprints`)
        .set(auth(manager))
        .send({ name: 'Scope sprint', startDate: '2026-11-08' })
        .expect(201);

      const first = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'At start', storyPoints: 5 })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: first.body.key })
        .expect(201);

      const started = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/start`)
        .set(auth(manager))
        .expect(200);
      expect(started.body.committedPoints).toBe(5);

      const late = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'TASK', title: 'Added mid-sprint', storyPoints: 3 })
        .expect(201);

      const afterAdd = await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: late.body.key })
        .expect(201);

      expect(afterAdd.body.committedPoints).toBe(5);
      expect(afterAdd.body.scopeAddedPoints).toBe(3);
      expect(afterAdd.body.issues.find((i: { key: string }) => i.key === late.body.key).addedAfterStart).toBe(true);

      const activity = await owner.activity.findFirst({
        where: { entityType: 'SPRINT', entityId: BigInt(sprint.body.id), action: 'SCOPE_ADDED' },
      });
      expect(activity?.newValue).toBe(late.body.key);
    });
  });

  describe('history', () => {
    it('lists closed sprints with their figures', async () => {
      const key = uniqueKey();
      createdKeys.push(key);

      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key, name: 'History project', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(201);

      const sprint = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/sprints`)
        .set(auth(manager))
        .send({ name: 'Historic sprint', startDate: '2026-11-08', goal: 'Record the figures' })
        .expect(201);

      const issue = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'Historic work', storyPoints: 8 })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/issues`)
        .set(auth(manager))
        .send({ issueKey: issue.body.key })
        .expect(201);

      await driveToDone(issue.body.key, issue.body.version, manager);

      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/start`)
        .set(auth(manager))
        .expect(200);
      await request(app.getHttpServer())
        .post(`/api/v1/sprints/${sprint.body.id}/close`)
        .set(auth(manager))
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}/sprints?status=CLOSED`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.items.length).toBe(1);
      for (const closed of res.body.items) {
        expect(closed.status).toBe('CLOSED');
        expect(closed.committedPoints).toBe(8);
        expect(closed.completedPoints).toBe(8);
        expect(closed.closedAt).not.toBeNull();
        expect(closed.goal).toBe('Record the figures');
        expect(closed.issues.map((i: { key: string }) => i.key)).toContain(issue.body.key);
      }
    });
  });
});
