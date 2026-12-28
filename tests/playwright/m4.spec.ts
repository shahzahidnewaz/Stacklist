import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Stacklist2026');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

test('issue page shows comments and activity', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-125');

  await expect(page.getByRole('heading', { name: /Comments/ })).toBeVisible();
  await expect(page.getByText('Repro steps updated')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
  await expect(page.locator('ol.activity-list li').first()).toBeVisible();
});

test('an edited comment is marked as edited', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-101');

  await expect(page.getByText('(edited)').first()).toBeVisible();
});

test('posting a comment appends it to the thread', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-125');

  const body = `Browser comment ${Date.now()}`;
  await page.getByLabel('Add a comment').fill(body);
  await page.getByRole('button', { name: 'Comment', exact: true }).click();

  await expect(page.getByText(body)).toBeVisible({ timeout: 10_000 });
});

test('bug issue shows its linked stories', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-125');

  await expect(page.getByRole('heading', { name: 'Linked stories' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'ECOM-101' }).first()).toBeVisible();
});

test('dashboard renders widgets and applies a filter', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  await page.goto('/dashboard');

  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Issues by project' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Workload per member' })).toBeVisible();

  const before = await page.locator('section.widget').first().locator('li').count();
  await page.getByLabel('Type').selectOption('BUG');
  await page.waitForTimeout(600);
  const after = await page.locator('section.widget').first().locator('li').count();
  expect(after).toBeLessThanOrEqual(before);
});

test('sprint report shows figures and a burndown chart', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  await page.goto('/projects/ECOM/sprints');

  await page.getByRole('link', { name: 'Report' }).first().click();

  await expect(page).toHaveURL(/\/sprints\/\d+\/report$/);
  await expect(page.getByRole('heading', { name: 'Burndown' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Burndown for/ })).toBeVisible();
  await expect(page.getByText('Committed')).toBeVisible();
});
