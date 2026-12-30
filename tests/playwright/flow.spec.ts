import { expect, test } from '@playwright/test';

async function signIn(page: import('@playwright/test').Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Stacklist2026');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

test('my work lists assigned issues grouped by status', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await signIn(page, 'karim@stacklist.local');
  await page.goto('/my-work');

  await expect(page.getByRole('heading', { name: 'My work' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /To do/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /ECOM-/ }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('issue page keeps the required headings and fields', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-125');

  await expect(page.getByRole('heading', { name: /Comments/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Linked stories' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Description' })).toBeVisible();
  await expect(page.getByLabel('Status')).toHaveValue('In Review');
  await expect(page.locator('ol.activity-list li').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Comment', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('issue page status flow only offers allowed transitions', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-101');

  await expect(page.getByLabel('Status')).toHaveValue('In Progress');

  const flow = page.getByRole('list', { name: 'Workflow' });
  await expect(flow.getByRole('button', { name: 'To Do' })).toBeEnabled();
  await expect(flow.getByRole('button', { name: 'In Review' })).toBeEnabled();
  await expect(flow.getByRole('button', { name: 'Done' })).toBeDisabled();
});
