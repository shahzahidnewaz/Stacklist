import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { createTestApp, resetLoginRateLimit } from './setup-app';

describe('Projects', () => {
  let app: INestApplication;
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
  });

  const PASSWORD = 'Testpass2026';
  const createdEmails: string[] = [];
  const createdKeys: string[] = [];
  const createdOrgIds: string[] = [];
  let manager: { id: string; email: string; token: string };
  let member: { id: string; email: string; token: string };
  let outsider: { id: string; email: string; token: string };
  let admin: { id: string; email: string; token: string };
  let orgId: string;
  let memberOrgId: string;

  const uniqueKey = () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let key = '';
    for (const byte of randomBytes(8)) key += alphabet[byte % alphabet.length];
    return key.slice(0, 10);
  };

  async function createUser(role: 'ADMIN' | 'PM' | 'MEMBER') {
    const email = `prj-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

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

  async function createOrg(user: { token: string }) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set(auth(user))
      .send({ name: `Org ${Date.now()}-${Math.floor(Math.random() * 1e6)}` })
      .expect(201);
    createdOrgIds.push(res.body.id as string);
    return res.body.id as string;
  }

  beforeAll(async () => {
    app = await createTestApp();

    manager = await createUser('PM');
    member = await createUser('MEMBER');
    outsider = await createUser('MEMBER');
    admin = await createUser('ADMIN');

    orgId = await createOrg(manager);
    memberOrgId = await createOrg(member);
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

  async function createProject(key: string, user = manager, organizationId = orgId) {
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
        organizationId,
      })
      .expect(201);
    return res.body;
  }

  async function addMember(key: string, userId: string, as = manager) {
    return request(app.getHttpServer())
      .post(`/api/v1/projects/${key}/members`)
      .set(auth(as))
      .send({ userId, role: 'MEMBER' })
      .expect(201);
  }

  describe('create', () => {
    it('makes the creator both manager and member, with the first issue key at 101', async () => {
      const key = uniqueKey();
      const project = await createProject(key);

      expect(project.key).toBe(key);
      expect(project.nextIssueNumber).toBe(101);
      expect(project.manager.id).toBe(manager.id);
      expect(project.members.map((m: { id: string }) => m.id)).toContain(manager.id);
      expect(project.myRole).toBe('PM');
      expect(project.organization.id).toBe(orgId);
    });

    it('stores the key uppercase, so a lowercase duplicate is detected', async () => {
      const key = uniqueKey();
      await createProject(key);

      const duplicate = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({
          key: key.toLowerCase(),
          name: 'Copy',
          startDate: '2026-11-02',
          endDate: '2027-01-22',
          organizationId: orgId,
        })
        .expect(409);

      expect(duplicate.body.code).toBe('PROJECT_KEY_TAKEN');
    });

    it.each([['E'], ['ECOM-1'], ['ECOMMERCE123'], ['EC OM'], ['1234']])(
      'rejects the key %p with 422 naming the field',
      async (key) => {
        const res = await request(app.getHttpServer())
          .post('/api/v1/projects')
          .set(auth(manager))
          .send({
            key,
            name: 'Bad key',
            startDate: '2026-11-02',
            endDate: '2027-01-22',
            organizationId: orgId,
          })
          .expect(422);

        expect(res.body.code).toBe('VALIDATION_FAILED');
        expect(res.body.field ?? res.body.errors?.key).toBeDefined();
      },
    );

    it('rejects an end date before the start date', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({
          key: uniqueKey(),
          name: 'Backwards',
          startDate: '2027-01-22',
          endDate: '2026-11-02',
          organizationId: orgId,
        })
        .expect(422);

      expect(res.body.field).toBe('endDate');
    });

    it('requires an organization', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({ key: uniqueKey(), name: 'No org', startDate: '2026-11-02', endDate: '2027-01-22' })
        .expect(422);

      expect(res.body.field).toBe('organizationId');
    });

    it('refuses an organization the caller does not own', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({
          key: uniqueKey(),
          name: 'Not my org',
          startDate: '2026-11-02',
          endDate: '2027-01-22',
          organizationId: memberOrgId,
        })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('refuses an organization that does not exist, without revealing which ids are real', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set(auth(manager))
        .send({
          key: uniqueKey(),
          name: 'Ghost org',
          startDate: '2026-11-02',
          endDate: '2027-01-22',
          organizationId: '999999999',
        })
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

    it('refuses an existing project to a non-member with 403', async () => {
      const key = uniqueKey();
      await createProject(key);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}`)
        .set(auth(outsider))
        .expect(403);

      expect(res.body.code).toBe('NOT_A_MEMBER');
      expect(JSON.stringify(res.body)).not.toContain('E-Commerce Platform');
    });

    it('returns 404 for a key that does not exist at all', async () => {
      await request(app.getHttpServer()).get('/api/v1/projects/ZZZZZZZZ').set(auth(manager)).expect(404);
    });

    it('does not let an admin see projects they are not a member of', async () => {
      const key = uniqueKey();
      await createProject(key);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}`)
        .set(auth(admin))
        .expect(403);

      expect(res.body.code).toBe('NOT_A_MEMBER');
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
    });

    it('refuses a plain member', async () => {
      const key = uniqueKey();
      await createProject(key);
      await addMember(key, member.id);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}`)
        .set(auth(member))
        .send({ name: 'Hijacked' })
        .expect(403);

      expect(res.body.code).toBe('FORBIDDEN_ROLE');
    });

    it('refuses a non-member with 403', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}`)
        .set(auth(outsider))
        .send({ name: 'Hijacked' })
        .expect(403);
    });
  });

  describe('membership', () => {
    it('adds a member and shows them in the list', async () => {
      const key = uniqueKey();
      await createProject(key);

      const added = await addMember(key, member.id);
      expect(added.body.id).toBe(member.id);
      expect(added.body.projectRole).toBe('MEMBER');

      const list = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .expect(200);

      expect(list.body.map((m: { id: string }) => m.id)).toContain(member.id);
    });

    it('refuses to add the same member twice', async () => {
      const key = uniqueKey();
      await createProject(key);
      await addMember(key, member.id);

      const again = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(manager))
        .send({ userId: member.id, role: 'MEMBER' })
        .expect(422);

      expect(again.body.field).toBe('userId');
    });

    it('refuses a plain member adding someone', async () => {
      const key = uniqueKey();
      await createProject(key);
      await addMember(key, member.id);

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/members`)
        .set(auth(member))
        .send({ userId: outsider.id, role: 'MEMBER' })
        .expect(403);
    });

    it('changes a member to project manager', async () => {
      const key = uniqueKey();
      await createProject(key);
      await addMember(key, member.id);

      const promoted = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${key}/members/${member.id}`)
        .set(auth(manager))
        .send({ role: 'PM' })
        .expect(200);

      expect(promoted.body.projectRole).toBe('PM');
    });

    it('removes a member and revokes their access', async () => {
      const key = uniqueKey();
      await createProject(key);
      await addMember(key, member.id);

      await request(app.getHttpServer())
        .delete(`/api/v1/projects/${key}/members/${member.id}`)
        .set(auth(manager))
        .expect(204);

      const res = await request(app.getHttpServer()).get(`/api/v1/projects/${key}`).set(auth(member));
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NOT_A_MEMBER');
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

    it('unassigns the removed member issues', async () => {
      const key = uniqueKey();
      await createProject(key);
      await addMember(key, member.id);

      const issue = await request(app.getHttpServer())
        .post(`/api/v1/projects/${key}/issues`)
        .set(auth(manager))
        .send({ type: 'STORY', title: 'Assigned to the member', assigneeId: member.id })
        .expect(201);

      await request(app.getHttpServer())
        .delete(`/api/v1/projects/${key}/members/${member.id}`)
        .set(auth(manager))
        .expect(204);

      const after = await owner.issue.findUniqueOrThrow({ where: { key: issue.body.key } });
      expect(after.assigneeId).toBeNull();
    });
  });

  describe('delete', () => {
    it('lets the project manager archive the project, hiding it behind 404', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer())
        .delete(`/api/v1/projects/${key}`)
        .set(auth(manager))
        .expect(204);

      await request(app.getHttpServer()).get(`/api/v1/projects/${key}`).set(auth(manager)).expect(404);

      const row = await owner.project.findFirstOrThrow({ where: { key } });
      expect(row.isArchived).toBe(true);
      expect(row.archivedAt).not.toBeNull();
    });

    it('refuses a plain member', async () => {
      const key = uniqueKey();
      await createProject(key);
      await addMember(key, member.id);

      await request(app.getHttpServer())
        .delete(`/api/v1/projects/${key}`)
        .set(auth(member))
        .expect(403);
    });
  });

  describe('board layout', () => {
    it('saves and reads back the board configuration', async () => {
      const key = uniqueKey();
      await createProject(key);

      await request(app.getHttpServer())
        .put(`/api/v1/projects/${key}/board-config`)
        .set(auth(manager))
        .send({ config: { swimlane: 'assignee' } })
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${key}/board-config`)
        .set(auth(manager))
        .expect(200);

      expect(res.body.config).toEqual({ swimlane: 'assignee' });
      expect(res.body.myRole).toBe('PM');
    });
  });
});
