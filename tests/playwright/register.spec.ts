import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';

const owner = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_DATABASE_URL } },
});

const createdEmails: string[] = [];

test.afterAll(async () => {
  if (createdEmails.length > 0) {
    await owner.refreshToken.deleteMany({ where: { user: { email: { in: createdEmails } } } });
    await owner.user.deleteMany({ where: { email: { in: createdEmails } } });
  }
  await owner.$disconnect();
});

function freshEmail(tag: string): string {
  const email = `signup-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@stacklist.local`;
  createdEmails.push(email);
  return email;
}

test('the landing page offers sign in and sign up to a visitor', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Plan sprints, track issues/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get started' }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Get started' }).first().click();
  await expect(page).toHaveURL(/\/register$/);
});

test('a visitor can register and lands inside the app as a team member', async ({ page }) => {
  const email = freshEmail('flow');
  const fullName = 'Sign Up Flow';

  await page.goto('/register');

  await page.getByLabel('Full name').fill(fullName);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Stacklist2026');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole('heading', { name: 'Your organizations' })).toBeVisible();
  await expect(page.getByText(fullName)).toBeVisible();

  const row = await owner.user.findUniqueOrThrow({ where: { email } });
  expect(row.role).toBe('MEMBER');
  expect(row.mustResetPw).toBe(false);
});

test('registering the same email twice is refused', async ({ page }) => {
  const email = freshEmail('dupe');

  await page.goto('/register');
  await page.getByLabel('Full name').fill('First One');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Stacklist2026');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/projects$/);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto('/register');
  await page.getByLabel('Full name').fill('Second One');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Stacklist2026');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('alert')).toContainText(/already registered/i);
  await expect(page).toHaveURL(/\/register$/);
});

test('a password that fails the policy is rejected before the request is sent', async ({ page }) => {
  const email = freshEmail('weak');

  await page.goto('/register');
  await page.getByLabel('Full name').fill('Weak Password');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('short1');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('alert')).toContainText(/8-64 characters/i);
  await expect(page).toHaveURL(/\/register$/);

  const row = await owner.user.findUnique({ where: { email } });
  expect(row).toBeNull();
});

test('the register page links back to sign in', async ({ page }) => {
  await page.goto('/register');

  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel('Email')).toBeVisible();
});
