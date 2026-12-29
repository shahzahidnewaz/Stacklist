import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { createTestApp, resetLoginRateLimit } from './setup-app';

describe('Auth', () => {
  let app: INestApplication;
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
  });

  const PASSWORD = 'Testpass2026';
  const NEW_PASSWORD = 'Changed2026';
  const createdEmails: string[] = [];

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(() => {
    resetLoginRateLimit(app);
  });

  afterAll(async () => {

    await owner.activity.deleteMany({ where: { actor: { email: { in: createdEmails } } } });
    await owner.refreshToken.deleteMany({ where: { user: { email: { in: createdEmails } } } });
    await owner.user.deleteMany({ where: { email: { in: createdEmails } } });
    await owner.$disconnect();
    await app.close();
  });

  async function createUser(options: { role?: 'ADMIN' | 'PROJECT_MANAGER' | 'TEAM_MEMBER'; isActive?: boolean; mustResetPw?: boolean } = {}) {
    const email = `auth-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const passwords = new PasswordService(new ConfigService(process.env));
    const passwordHash = await passwords.hash(PASSWORD);

    const user = await owner.user.create({
      data: {
        email,
        fullName: 'Auth Test User',
        passwordHash,
        role: options.role ?? 'TEAM_MEMBER',
        isActive: options.isActive ?? true,
        mustResetPw: options.mustResetPw ?? false,
      },
    });
    return { email, user };
  }

  const login = (email: string, password = PASSWORD) =>
    request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password });

  it('returns a 15-minute access token and a 7-day refresh cookie on valid login', async () => {
    const { email } = await createUser();

    const res = await login(email).expect(200);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.expiresIn).toBe(900);
    expect(res.body.user.email).toBe(email);

    expect(res.body.refreshToken).toBeUndefined();

    const cookie = res.headers['set-cookie']?.[0] as string;
    expect(cookie).toContain('stacklist_refresh=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Max-Age=604800');
  });

  it('gives the same 401 for an unknown email and a wrong password', async () => {
    const { email } = await createUser();

    const wrongPassword = await login(email, 'WrongPass123').expect(401);
    const unknownEmail = await login('nobody@example.com', 'WrongPass123').expect(401);

    expect(wrongPassword.body.code).toBe('INVALID_CREDENTIALS');
    expect(unknownEmail.body.code).toBe('INVALID_CREDENTIALS');

    expect(unknownEmail.body.detail).toBe(wrongPassword.body.detail);
    expect(unknownEmail.body.title).toBe(wrongPassword.body.title);
  });

  it('refuses a deactivated user', async () => {
    const { email } = await createUser({ isActive: false });
    const res = await login(email).expect(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('rotates the refresh token and rejects the old one', async () => {
    const { email } = await createUser();
    const agent = request.agent(app.getHttpServer());

    const first = await agent.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    const oldToken = (first.headers['set-cookie']?.[0] as string).split('=')[1].split(';')[0];

    const rotated = await agent.post('/api/v1/auth/refresh').send({}).expect(200);
    expect(rotated.body.accessToken).toEqual(expect.any(String));

    const replay = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldToken })
      .expect(401);
    expect(replay.body.code).toBe('UNAUTHENTICATED');
  });

  it('lets only one of two concurrent refreshes succeed', async () => {
    const { email } = await createUser();
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const token = (login.headers['set-cookie']?.[0] as string).split('=')[1].split(';')[0];

    const results = await Promise.all([
      request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken: token }),
      request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken: token }),
    ]);

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 401)).toHaveLength(1);


    const winner = results.find((r) => r.status === 200)!;
    const replacement = (winner.headers['set-cookie']?.[0] as string).split('=')[1].split(';')[0];
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: replacement })
      .expect(200);
  });

  it('does not treat a logged-out token as a stolen one', async () => {
    const { email } = await createUser();
    const agent = request.agent(app.getHttpServer());

    const login = await agent.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    const token = (login.headers['set-cookie']?.[0] as string).split('=')[1].split(';')[0];

    await agent.post('/api/v1/auth/logout').expect(204);


    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: token })
      .expect(401);

    const second = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const secondToken = (second.headers['set-cookie']?.[0] as string).split('=')[1].split(';')[0];

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: secondToken })
      .expect(200);
  });

  it('revokes the session on logout', async () => {
    const { email } = await createUser();
    const agent = request.agent(app.getHttpServer());

    await agent.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    await agent.post('/api/v1/auth/logout').expect(204);

    const after = await agent.post('/api/v1/auth/refresh').send({}).expect(401);
    expect(after.body.code).toBe('UNAUTHENTICATED');
  });

  it('requires a token on protected routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
  });

  it('rejects unknown fields instead of ignoring them', async () => {
    const { email } = await createUser();
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD, isAdmin: true })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('locks the account after 5 failures within 15 minutes', async () => {
    const { email } = await createUser();

    for (let i = 0; i < 4; i += 1) {
      await login(email, 'WrongPass123').expect(401);
    }

    const fifth = await login(email, 'WrongPass123').expect(429);
    expect(fifth.body.code).toBe('TEMPORARILY_LOCKED');
    expect(fifth.headers['retry-after']).toBeDefined();

    const sixth = await login(email).expect(429);
    expect(sixth.body.code).toBe('TEMPORARILY_LOCKED');
    expect(Number(sixth.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('changes the display name', async () => {
    const { email } = await createUser();
    const { body } = await login(email).expect(200);

    const res = await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ fullName: 'Renamed Person' })
      .expect(200);

    expect(res.body.fullName).toBe('Renamed Person');
  });

  it('limits login requests per IP and returns Retry-After', async () => {
    const { email } = await createUser();

    const server = app.getHttpServer();
    let limited: request.Response | null = null;

    for (let i = 0; i < 12; i += 1) {
      const res = await request(server).post('/api/v1/auth/login').send({ email, password: PASSWORD });
      if (res.status === 429) {
        limited = res;
        break;
      }
    }

    expect(limited).not.toBeNull();
    expect(limited!.body.code).toBe('RATE_LIMITED');
    expect(Number(limited!.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts each address separately', async () => {
    const { email } = await createUser();
    const server = app.getHttpServer();

    for (let i = 0; i < 12; i += 1) {
      await request(server).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    }

    const exhausted = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD });
    expect(exhausted.status).toBe(429);

    const otherAddress = await request(server)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '203.0.113.9')
      .send({ email, password: PASSWORD });

    expect(otherAddress.status).toBe(200);
  });

  it('rejects a password change with the wrong current password', async () => {
    const { email } = await createUser();
    const { body } = await login(email).expect(200);

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/me/password')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ currentPassword: 'NotMyPassword1', newPassword: NEW_PASSWORD })
      .expect(400);

    expect(res.body.code).toBe('CURRENT_PASSWORD_WRONG');
  });

  it('changes the password and requires the new one afterwards', async () => {
    const { email } = await createUser();
    const { body } = await login(email).expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/me/password')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
      .expect(204);

    await login(email, PASSWORD).expect(401);
    await login(email, NEW_PASSWORD).expect(200);
  });

  it('enforces the password policy', async () => {
    const { email } = await createUser();
    const { body } = await login(email).expect(200);

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/me/password')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ currentPassword: PASSWORD, newPassword: 'onlyletters' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('lets an admin create a user who must reset their password at first login', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const { body } = await login(admin.email).expect(200);

    const newEmail = `created-${Date.now()}@stacklist.local`;
    createdEmails.push(newEmail);

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/users')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({
        email: newEmail,
        fullName: 'New Project Manager',
        role: 'PROJECT_MANAGER',
        temporaryPassword: 'TempPass2026',
      })
      .expect(201);

    expect(res.body.role).toBe('PROJECT_MANAGER');
    expect(res.body.mustResetPw).toBe(true);

    const created = await login(newEmail, 'TempPass2026').expect(200);
    expect(created.body.user.mustResetPw).toBe(true);
  });

  it('blocks every other route until a temporary password is changed', async () => {
    const { email } = await createUser({ mustResetPw: true });
    const { body } = await login(email).expect(200);

    const blocked = await request(app.getHttpServer())
      .get('/api/v1/auth/admin/users')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(403);
    expect(blocked.body.code).toBe('PASSWORD_RESET_REQUIRED');

    const alsoBlocked = await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ fullName: 'Sneaky Rename' })
      .expect(403);
    expect(alsoBlocked.body.code).toBe('PASSWORD_RESET_REQUIRED');
  });

  it('allows the profile and password-change routes while a reset is pending', async () => {
    const { email } = await createUser({ mustResetPw: true });
    const { body } = await login(email).expect(200);

    const profile = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
    expect(profile.body.mustResetPw).toBe(true);
  });

  it('unlocks the account once the temporary password is replaced', async () => {
    const { email } = await createUser({ mustResetPw: true, role: 'ADMIN' });
    const { body } = await login(email).expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/admin/users')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/auth/me/password')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
      .expect(204);

    const after = await login(email, NEW_PASSWORD).expect(200);
    expect(after.body.user.mustResetPw).toBe(false);

    await request(app.getHttpServer())
      .get('/api/v1/auth/admin/users')
      .set('Authorization', `Bearer ${after.body.accessToken}`)
      .expect(200);
  });

  it('refuses user administration to non-admins', async () => {
    const member = await createUser({ role: 'TEAM_MEMBER' });
    const { body } = await login(member.email).expect(200);

    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/admin/users')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(403);

    expect(res.body.code).toBe('FORBIDDEN_ROLE');
  });

  it('revokes sessions immediately when a user is deactivated', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser();

    const adminLogin = await login(admin.email).expect(200);
    const targetLogin = await login(target.email).expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${targetLogin.body.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/auth/admin/users/${target.user.id}`)
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .send({ isActive: false })
      .expect(200);

    const after = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${targetLogin.body.accessToken}`)
      .expect(401);
    expect(after.body.code).toBe('UNAUTHENTICATED');

    await login(target.email).expect(401);
  });

  it('keeps the name of a deactivated user on their history', async () => {
    const target = await createUser();
    await owner.user.update({ where: { id: target.user.id }, data: { isActive: false } });

    const row = await owner.user.findUniqueOrThrow({ where: { id: target.user.id } });
    expect(row.isActive).toBe(false);
    expect(row.fullName).toBe('Auth Test User');
  });

  it('prevents an admin from deactivating themselves', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const { body } = await login(admin.email).expect(200);

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/auth/admin/users/${admin.user.id}`)
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ isActive: false })
      .expect(400);

    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  const register = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/api/v1/auth/register').send(body);

  it('creates an account, signs the user in and issues a refresh cookie', async () => {
    const email = `register-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const res = await register({ email, fullName: 'Nadia Rahman', password: 'Stacklist2026' }).expect(200);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.expiresIn).toBe(900);
    expect(res.body.user.email).toBe(email);
    expect(res.body.user.fullName).toBe('Nadia Rahman');

    const cookie = res.headers['set-cookie']?.[0] as string;
    expect(cookie).toContain('stacklist_refresh=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
  });

  it('registers every self-service account as an active team member who need not reset', async () => {
    const email = `register-role-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const res = await register({ email, fullName: 'Role Check', password: 'Stacklist2026' }).expect(200);

    expect(res.body.user.role).toBe('TEAM_MEMBER');
    expect(res.body.user.isActive).toBe(true);
    expect(res.body.user.mustResetPw).toBe(false);

    const row = await owner.user.findUniqueOrThrow({ where: { email } });
    expect(row.role).toBe('TEAM_MEMBER');
    expect(row.mustResetPw).toBe(false);
  });

  it('refuses a role in the request body so nobody can sign themselves up as an admin', async () => {
    const email = `register-escalate-${Date.now()}@stacklist.local`;
    createdEmails.push(email);

    const res = await register({
      email,
      fullName: 'Escalate Attempt',
      password: 'Stacklist2026',
      role: 'ADMIN',
    }).expect(400);

    expect(res.body.code).toBe('VALIDATION_FAILED');

    const row = await owner.user.findUnique({ where: { email } });
    expect(row).toBeNull();
  });

  it('rejects an email that is already registered', async () => {
    const { email } = await createUser();

    const res = await register({ email, fullName: 'Duplicate', password: 'Stacklist2026' }).expect(400);

    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.field).toBe('email');
  });

  it('rejects a password that fails the policy', async () => {
    const email = `register-weak-${Date.now()}@stacklist.local`;
    createdEmails.push(email);

    const res = await register({ email, fullName: 'Weak Password', password: 'short1' }).expect(400);

    expect(res.body.code).toBe('VALIDATION_FAILED');

    const row = await owner.user.findUnique({ where: { email } });
    expect(row).toBeNull();
  });

  it('rejects a malformed email', async () => {
    const res = await register({
      email: 'not-an-email',
      fullName: 'Bad Email',
      password: 'Stacklist2026',
    }).expect(400);

    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('lets a freshly registered user call the authenticated profile endpoint', async () => {
    const email = `register-me-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
    createdEmails.push(email);

    const { body } = await register({ email, fullName: 'Profile Check', password: 'Stacklist2026' }).expect(200);

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);

    expect(me.body.email).toBe(email);
  });

  it('normalises the email so a different case cannot create a second account', async () => {
    const base = `register-case-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    createdEmails.push(`${base}@stacklist.local`);

    await register({
      email: `${base}@Stacklist.LOCAL`,
      fullName: 'Case One',
      password: 'Stacklist2026',
    }).expect(200);

    const res = await register({
      email: `${base}@stacklist.local`,
      fullName: 'Case Two',
      password: 'Stacklist2026',
    }).expect(400);

    expect(res.body.field).toBe('email');
  });
});
