import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { createTestApp, resetLoginRateLimit } from './setup-app';

describe('Projects', () => {
  let app: INestApplication;
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
  });

  const PASSWORD = 'Testpass2026';
  const createdEmails: string[] = [];
  const createdKeys: string[] = [];
  let manager: { id: string; email: string; token: string };
  let member: { id: string; email: string; token: string };
  let outsider: { id: string; email: string; token: string };
  let admin: { id: string; email: string; token: string };

  const uniqueKey = () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let key = '';
    for (const byte of randomBytes(8)) key += alphabet[byte % alphabet.length];
    return key.slice(0, 10);
  };

  async function createUser(role: 'ADMIN' | 'PROJECT_MANAGER' | 'TEAM_MEMBER') {
    const email = `prj-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const { PasswordService } = await import('../src/auth/password.service');
    const { ConfigService } = await import('@nestjs/config');
    const passwords = new PasswordService(new ConfigService(process.env));

    const user = await owner.user.create({
      data: {
        email,
        fullName: 'Projects Test User',
        passwordHash: await passwords.hash(PASSWORD),
        role,
        mustResetPw: false,
      },
    });

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);

    return { id: user.id.toString(), email, token: login.body.accessToken as string };
  }

  beforeAll(async () => {
    app = await createTestApp();

    manager = await createUser('PROJECT_MANAGER');
    member = await createUser('TEAM_MEMBER');
    outsider = await createUser('TEAM_MEMBER');
    admin = await createUser('ADMIN');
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

  async function createProject(key: string, user = manager) {
    createdKeys.push(key);
    const res = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set(auth(user))
      .send({
        key,
        name: 'E-Commerce Platform',
        description: 'Storefront',
        objectives: 'Launch',
        startDate: '2026-11-02',
        endDate: '2027-01-22',
      })
      .expect(201);
    return res.body;
  }

  describe('create', () => {
    it('makes the creator both manager and member, with the first issue key at 1', async () => {
      const key = uniqueKey();
      const project = await createProject(key);

      expect(project.key).toBe(key);
      expect(project.nextIssueNumber).toBe(1);
      expect(project.manager.id).toBe(manager.id);
      expect(project.members.map((m: { id: string }) => m.id)).toContain(manager.id);
    });

    it('stores the key uppercase, so a lowercase duplicate is detected', async () => {
      const key = uniqueKey();
      await createProject(key);

      const duplicate = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key: key.toLowerCase(), name: 'Copy', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(409);

      expect(duplicate.body.code).toBe('PROJECT_KEY_TAKEN');
    });

    it.each([['E'], ['ECOM-1'], ['ECOMMERCE123'], ['EC OM'], ['1234']])(
      'rejects the key %p with 422 naming the field',
      async (key) => {
        const res = await request(app.getHttpServer())
          .post('/api/v1/projects')
          .set(auth(manager))
          .send({ key, name: 'Bad key', startDate: '2026-11-02', endDate: '2027-01-22' })
          .expect(422);

        expect(res.body.code).toBe('VALIDATION_FAILED');
        expect(res.body.field ?? res.body.errors?.key).toBeDefined();
      },
    );

    it('rejects an end date before the start date', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key: uniqueKey(), name: 'Backwards', startDate: '2027-01-22', endDate: '2026-11-02' })
        .expect(422);

      expect(res.body.field).toBe('endDate');
    });

    it('refuses to let a team member create a project', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(member))
        .send({ key: uniqueKey(), name: 'Not allowed', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });
  });

  describe('access', () => {
    it('shows a member only their own projects', async () => {
      const key = uniqueKey();
      await createProject(key);

      const mine = await request(app.getHttpServer()).get('/api/v1/projects').set(auth(manager)).expect(200);
      expect(mine.body.items.map((p: { key: string }) => p.key)).toContain(key);

      const theirs = await request(app.getHttpServer()).get('/api/v1/projects').set(auth(outsider)).expect(200);
      expect(theirs.body.items.map((p: { key: string }) => p.key)).not.toContain(key);
    });

    it('hides an existing project from a non-member behind 404, not 403', async () => {
      const key = uniqueKey();
      await createProject(key);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}`)
        .set(auth(outsider))
        .expect(404);

      expect(res.body.code).toBe('NOT_FOUND');
      expect(JSON.stringify(res.body)).not.toContain('E-Commerce Platform');
    });

    it('returns 404 for a key that does not exist at all', async () => {
      await request(app.getHttpServer()).get('/api/v1/projects/ZZZZZZZZ').set(auth(manager)).expect(404);
    });

    it('does not let an admin see projects they are not a member of', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer()).get(`/api/v1/projects/${key}`).set(auth(admin)).expect(404);
    });
  });

  describe('update', () => {
    it('edits the name and archives the project', async () => {
      const key = uniqueKey();
      await createProject(key);

      const renamed = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}`)
        .set(auth(manager))
        .send({ name: 'Renamed Platform' })
        .expect(200);
      expect(renamed.body.name).toBe('Renamed Platform');

      const archived = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}`)
        .set(auth(manager))
        .send({ isArchived: true })
        .expect(200);
      expect(archived.body.isArchived).toBe(true);
    });

    it('refuses to change the key', async () => {
      const key = uniqueKey();
      await createProject(key);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}`)
        .set(auth(manager))
        .send({ key: uniqueKey() })
        .expect(422);

      expect(res.body.code).toBe('FIELD_IMMUTABLE');
      expect(res.body.field).toBe('key');
    });

    it('accepts a PATCH that resends the same key unchanged', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}`)
        .set(auth(manager))
        .send({ key, name: 'Same key' })
        .expect(200);
    });

    it('refuses to let a team member edit a project', async () => {
      const key = uniqueKey();
      await createProject(key);
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: member.id })
        .expect(201);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}`)
        .set(auth(member))
        .send({ name: 'Not allowed' })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });
  });

  describe('membership', () => {
    it('adds a member, who then sees the project', async () => {
      const key = uniqueKey();
      await createProject(key);

      const added = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: member.id })
        .expect(201);
      expect(added.body.email).toBe(member.email);

      const list = await request(app.getHttpServer()).get('/api/v1/projects').set(auth(member)).expect(200);
      expect(list.body.items.map((p: { key: string }) => p.key)).toContain(key);
    });

    it('is idempotent when the same member is added twice', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: member.id })
        .expect(201);

      const again = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: member.id })
        .expect(201);

      expect(again.body.id).toBe(member.id);
    });

    it('rejects an unknown user id', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: '99999999' })
        .expect(404);
    });

    it('removes a member and revokes their access', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: member.id })
        .expect(201);

      await request(app.getHttpServer())
        .delete(`/api/v1/projects/${key}/members/${member.id}`)
        .set(auth(manager))
        .expect(204);

      await request(app.getHttpServer()).get(`/api/v1/projects/${key}`).set(auth(member)).expect(404);
    });

    it('refuses to remove the project manager', async () => {
      const key = uniqueKey();
      await createProject(key);

      const res = await request(app.getHttpServer())
        .delete(`/api/v1/projects/${key}/members/${manager.id}`)
        .set(auth(manager))
        .expect(422);

      expect(res.body.field).toBe('userId');
    });

    it('unassigns the removed member issues but keeps their history', async () => {
      const key = uniqueKey();
      const project = await createProject(key);

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: member.id })
        .expect(201);

      const issue = await owner.issue.create({
        data: {
          projectId: BigInt(project.id),
          number: 1,
          type: 'STORY',
          title: 'Assigned to the member',
          backlogRank: 1000,
          reporterId: BigInt(manager.id),
          assigneeId: BigInt(member.id),
        },
      });

      await request(app.getHttpServer())
        .delete(`/api/v1/projects/${key}/members/${member.id}`)
        .set(auth(manager))
        .expect(204);

      const after = await owner.issue.findUniqueOrThrow({ where: { id: issue.id } });
      expect(after.assigneeId).toBeNull();
      expect(after.reporterId.toString()).toBe(manager.id);
      expect(after.title).toBe('Assigned to the member');
    });

    it('refuses to let a team member manage membership', async () => {
      const key = uniqueKey();
      await createProject(key);
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: member.id })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(member))
        .send({ userId: outsider.id })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });
  });

  describe('archived projects', () => {
    it('are hidden from the list unless explicitly requested', async () => {
      const key = uniqueKey();
      await createProject(key);
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}`)
        .set(auth(manager))
        .send({ isArchived: true })
        .expect(200);

      const hidden = await request(app.getHttpServer()).get('/api/v1/projects').set(auth(manager)).expect(200);
      expect(hidden.body.items.map((p: { key: string }) => p.key)).not.toContain(key);

      const shown = await request(app.getHttpServer())
        .get('/api/v1/projects?includeArchived=true')
        .set(auth(manager))
        .expect(200);
      expect(shown.body.items.map((p: { key: string }) => p.key)).toContain(key);
    });
  });
});
