import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createTestApp } from './setup-app';

describe('Epics (e2e)', () => {
  let app: INestApplication;
  let owner: PrismaClient;
  let token: string;
  let projectKey: string;
  let projectId: bigint;
  let managerId: bigint;

  beforeAll(async () => {
    app = await createTestApp();
    owner = new PrismaClient({
      datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
    });

    const manager = await owner.user.findUniqueOrThrow({
      where: { email: 'rahim@stacklist.local' },
    });
    managerId = manager.id;

    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const suffix = Array.from({ length: 4 }, () =>
      alphabet[Math.floor(Math.random() * alphabet.length)],
    ).join('');

    const org = await owner.organization.create({ data: { name: 'Epics test org' } });

    const project = await owner.project.create({
      data: {
        key: `EP${suffix}`,
        name: 'Epics test project',
        startDate: new Date('2026-11-01'),
        endDate: new Date('2027-01-31'),
        organizationId: org.id,
        managerId,
      },
    });
    projectId = project.id;
    projectKey = project.key;

    await owner.projectMember.create({
      data: { projectId, userId: managerId, role: 'PM' },
    });

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'rahim@stacklist.local', password: 'Stacklist2026' })
      .expect(200);
    token = login.body.accessToken;
  });

  afterAll(async () => {
    await owner.activity.deleteMany({ where: { projectId } });
    await owner.comment.deleteMany({ where: { issue: { projectId } } });
    await owner.sprintIssue.deleteMany({ where: { issue: { projectId } } });
    await owner.issue.deleteMany({ where: { projectId } });
    await owner.sprint.deleteMany({ where: { projectId } });
    await owner.epic.deleteMany({ where: { projectId } });
    await owner.projectMember.deleteMany({ where: { projectId } });
    await owner.project.delete({ where: { id: projectId } });
    await owner.$disconnect();
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  async function createIssue(title: string, storyPoints: number | null = 3) {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/issues`)
      .set(auth())
      .send({ type: 'STORY', title, storyPoints })
      .expect(201);
    return res.body.key as string;
  }

  it('lists no epics on a fresh project', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectKey}/epics`)
      .set(auth())
      .expect(200);

    expect(res.body).toEqual([]);
  });

  it('creates an epic numbered 1 with a zeroed rollup', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epics`)
      .set(auth())
      .send({ name: 'Checkout', description: 'One page checkout' })
      .expect(201);

    expect(res.body.number).toBe(1);
    expect(res.body.label).toBe('Epic 1');
    expect(res.body.name).toBe('Checkout');
    expect(res.body.issueCount).toBe(0);
    expect(res.body.doneCount).toBe(0);
    expect(res.body.completionPercent).toBe(0);
    expect(res.body.byStatus).toEqual({ TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 });
  });

  it('numbers a second epic 2', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epics`)
      .set(auth())
      .send({ name: 'Search' })
      .expect(201);

    expect(res.body.number).toBe(2);
  });

  it('rejects a blank epic name', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epics`)
      .set(auth())
      .send({ name: '   ' })
      .expect(400);

    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('assigns issues in bulk and rolls the progress up', async () => {
    const one = await createIssue('Cart page', 5);
    const two = await createIssue('Payment form', 8);

    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epic-assign`)
      .set(auth())
      .send({ issueKeys: [one, two], epicNumber: 1 })
      .expect(200);

    expect(res.body.updated).toBe(2);
    expect(res.body.epicNumber).toBe(1);

    const list = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectKey}/epics`)
      .set(auth())
      .expect(200);

    const checkout = list.body.find((e: { number: number }) => e.number === 1);
    expect(checkout.issueCount).toBe(2);
    expect(checkout.totalPoints).toBe(13);
    expect(checkout.doneCount).toBe(0);
    expect(checkout.completionPercent).toBe(0);
  });

  it('counts a Done issue in the rollup', async () => {
    const issueKey = await createIssue('Receipt email', 2);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epic-assign`)
      .set(auth())
      .send({ issueKeys: [issueKey], epicNumber: 1 })
      .expect(200);

    await owner.issue.update({
      where: { key: issueKey },
      data: { status: 'DONE', doneAt: new Date() },
    });

    const list = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectKey}/epics`)
      .set(auth())
      .expect(200);

    const checkout = list.body.find((e: { number: number }) => e.number === 1);
    expect(checkout.issueCount).toBe(3);
    expect(checkout.doneCount).toBe(1);
    expect(checkout.donePoints).toBe(2);
    expect(checkout.totalPoints).toBe(15);
    expect(checkout.completionPercent).toBe(33);
  });

  it('returns the issues of an epic in its detail', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectKey}/epics/1`)
      .set(auth())
      .expect(200);

    expect(res.body.label).toBe('Epic 1');
    expect(res.body.issues).toHaveLength(3);
    expect(res.body.issues[0].key).toContain(`${projectKey}-`);
    expect(res.body.issues[0]).toHaveProperty('status');
    expect(res.body.issues[0]).toHaveProperty('sprint');
  });

  it('refuses an issue key from another project', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epic-assign`)
      .set(auth())
      .send({ issueKeys: ['ECOM-1'], epicNumber: 1 })
      .expect(404);

    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('refuses an epic number that does not exist', async () => {
    const issueKey = await createIssue('Orphan');

    const res = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epic-assign`)
      .set(auth())
      .send({ issueKeys: [issueKey], epicNumber: 99 })
      .expect(404);

    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('takes an issue out of an epic when epicNumber is null', async () => {
    const issueKey = await createIssue('Leaving', 5);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epic-assign`)
      .set(auth())
      .send({ issueKeys: [issueKey], epicNumber: 1 })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epic-assign`)
      .set(auth())
      .send({ issueKeys: [issueKey], epicNumber: null })
      .expect(200);

    const row = await owner.issue.findUniqueOrThrow({ where: { key: issueKey } });
    expect(row.epicId).toBeNull();
  });

  it('renames an epic by its number', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectKey}/epics/2`)
      .set(auth())
      .send({ name: 'Search and discovery' })
      .expect(200);

    expect(res.body.name).toBe('Search and discovery');
  });

  it('puts a single issue in an epic and takes it out again', async () => {
    const issueKey = await createIssue('Single assign', 3);

    const assigned = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectKey}/epics/2/issues`)
      .set(auth())
      .send({ issueKey })
      .expect(201);

    expect(assigned.body.issues.map((i: { key: string }) => i.key)).toContain(issueKey);

    const removed = await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectKey}/epics/2/issues/${issueKey}`)
      .set(auth())
      .expect(200);

    expect(removed.body.issues.map((i: { key: string }) => i.key)).not.toContain(issueKey);
  });

  it('returns the issues to no epic when the epic is deleted', async () => {
    const list = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectKey}/epics`)
      .set(auth())
      .expect(200);
    const before = list.body.find((e: { number: number }) => e.number === 1);
    expect(before.issueCount).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectKey}/epics/1`)
      .set(auth())
      .expect(204);

    const after = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectKey}/epics`)
      .set(auth())
      .expect(200);

    expect(after.body.find((e: { number: number }) => e.number === 1)).toBeUndefined();

    const orphans = await owner.issue.count({ where: { projectId, epicId: { not: null } } });
    expect(orphans).toBe(0);
  });

  it('refuses epics to a user who is not a member', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'hasan@stacklist.local', password: 'Stacklist2026' })
      .expect(200);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectKey}/epics`)
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(403);

    expect(res.body.code).toBe('NOT_A_MEMBER');
  });
});
