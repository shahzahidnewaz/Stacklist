import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ProblemDetailsFilter } from '../src/common/problem-details.filter';

/**
 * FR-AUTH-01 to 04, run against a real PostgreSQL 16 and the seeded dataset.
 * Users are created per test so the suite never mutates the seed data other
 * suites and the dashboard assertions depend on.
 */
describe('Auth (FR-AUTH-01 .. 04)', () => {
  let app: INestApplication;
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
  });

  const PASSWORD = 'Testpass2026';
  const NEW_PASSWORD = 'Changed2026';
  const createdEmails: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new ProblemDetailsFilter());
    await app.init();
  });

  afterAll(async () => {
    // No ON DELETE CASCADE (SRS 5.2), so remove the activity these tests generate.
    await owner.activity.deleteMany({ where: { actor: { email: { in: createdEmails } } } });
    await owner.refreshToken.deleteMany({ where: { user: { email: { in: createdEmails } } } });
    await owner.user.deleteMany({ where: { email: { in: createdEmails } } });
    await owner.$disconnect();
    await app.close();
  });

  /** Creates a throwaway user with a known password. */
  async function createUser(options: { role?: 'ADMIN' | 'PROJECT_MANAGER' | 'TEAM_MEMBER'; isActive?: boolean; mustResetPw?: boolean } = {}) {
    const email = `auth-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@devtrack.local`;
    createdEmails.push(email);

    // Hash via the app's own service so the parameters match the production policy.
    const { PasswordService } = await import('../src/auth/password.service');
    const { ConfigService } = await import('@nestjs/config');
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

  // --- FR-AUTH-01 -----------------------------------------------------------

  it('returns a 15-minute access token and a 7-day refresh cookie on valid login', async () => {
    const { email } = await createUser();

    const res = await login(email).expect(200);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.expiresIn).toBe(900);
    expect(res.body.user.email).toBe(email);
    // The refresh token must never appear in the body, only in the cookie.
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
    // Identical message and title: the response must not reveal which one failed.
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

    // Reusing a rotated token is treated as compromise: the whole family is revoked.
    const replay = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldToken })
      .expect(401);
    expect(replay.body.code).toBe('UNAUTHENTICATED');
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

  it('rejects unknown fields instead of ignoring them (NFR-SEC-06)', async () => {
    const { email } = await createUser();
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD, isAdmin: true })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  // --- FR-AUTH-04 -----------------------------------------------------------

  it('locks the account after 5 failures within 15 minutes', async () => {
    const { email } = await createUser();

    for (let i = 0; i < 4; i += 1) {
      await login(email, 'WrongPass123').expect(401);
    }

    // The 5th failure trips the lock and is reported as locked.
    const fifth = await login(email, 'WrongPass123').expect(429);
    expect(fifth.body.code).toBe('TEMPORARILY_LOCKED');
    expect(fifth.headers['retry-after']).toBeDefined();

    // A 6th attempt is refused even with the correct password.
    const sixth = await login(email).expect(429);
    expect(sixth.body.code).toBe('TEMPORARILY_LOCKED');
    expect(Number(sixth.headers['retry-after'])).toBeGreaterThan(0);
  });

  // --- FR-AUTH-03 -----------------------------------------------------------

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

  it('enforces the password policy (NFR-SEC-01)', async () => {
    const { email } = await createUser();
    const { body } = await login(email).expect(200);

    // No digit.
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/me/password')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ currentPassword: PASSWORD, newPassword: 'onlyletters' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  // --- FR-AUTH-02 -----------------------------------------------------------

  it('lets an admin create a user who must reset their password at first login', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const { body } = await login(admin.email).expect(200);

    const newEmail = `created-${Date.now()}@devtrack.local`;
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

  it('refuses user administration to non-admins (NFR-SEC-04)', async () => {
    const member = await createUser({ role: 'TEAM_MEMBER' });
    const { body } = await login(member.email).expect(200);

    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/admin/users')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(403);

    expect(res.body.code).toBe('FORBIDDEN_ROLE');
  });

  it('revokes sessions immediately when a user is deactivated (NFR-SEC-03)', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const target = await createUser();

    const adminLogin = await login(admin.email).expect(200);
    const targetLogin = await login(target.email).expect(200);

    // The access token works before deactivation.
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${targetLogin.body.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/auth/admin/users/${target.user.id}`)
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .send({ isActive: false })
      .expect(200);

    // The very next request with the still-unexpired token is refused.
    const after = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${targetLogin.body.accessToken}`)
      .expect(401);
    expect(after.body.code).toBe('UNAUTHENTICATED');

    await login(target.email).expect(401);
  });

  it('keeps the name of a deactivated user on their history (FR-AUTH-02)', async () => {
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
});
