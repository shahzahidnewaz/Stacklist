import { expect, test } from '@playwright/test';

async function signIn(page: import('@playwright/test').Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Stacklist2026');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

test('landing page renders for a signed-out visitor', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /get started/i })).toBeVisible();
  expect(errors).toEqual([]);
});

test('flow: organizations, project tabs, issue, chat', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await signIn(page, 'rahim@stacklist.local');
  await expect(page.getByRole('heading', { name: 'Your organizations' })).toBeVisible();

  await page.getByRole('link', { name: 'Acme Digital' }).click();
  await expect(page.getByRole('heading', { name: 'Acme Digital' })).toBeVisible();

  await page.getByRole('link', { name: 'E-Commerce Platform' }).click();
  await expect(page).toHaveURL(/\/projects\/ECOM\/summary$/);
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();

  for (const tab of ['Backlog', 'Sprints', 'Board', 'Epics', 'Team', 'Chat', 'Settings']) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    await expect(page.getByRole('heading', { name: tab })).toBeVisible();
  }

  await page.getByRole('link', { name: 'Backlog', exact: true }).click();
  await page.getByRole('link', { name: 'ECOM-110', exact: true }).click();
  await expect(page).toHaveURL(/\/issues\/ECOM-110$/);
  await expect(page.getByRole('heading', { name: 'Description' })).toBeVisible();

  for (const tab of ['Comments', 'Checklist', 'Links', 'Time', 'Files', 'Activity']) {
    await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
  }

  expect(errors).toEqual([]);
});

test('my work, dashboard, notifications, profile, help', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await signIn(page, 'karim@stacklist.local');

  await page.goto('/my-work');
  await expect(page.getByRole('heading', { name: 'My work' })).toBeVisible();

  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  await page.goto('/notifications');
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();

  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();

  await page.goto('/help');
  await expect(page.getByRole('heading', { name: 'How Stacklist works' })).toBeVisible();

  expect(errors).toEqual([]);
});
