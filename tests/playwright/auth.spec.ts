import { expect, test } from '@playwright/test';

async function signIn(page: import('@playwright/test').Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Stacklist2026');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

test.describe('Sign in', () => {
  test('rejects a wrong password without revealing which field was wrong', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel('Email').fill('karim@stacklist.local');
    await page.getByLabel('Password').fill('DefinitelyWrong1');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByRole('alert')).toContainText(/email or password is incorrect/i);
  });

  test('signs in a seeded user and lists their organizations', async ({ page }) => {
    await signIn(page, 'karim@stacklist.local');

    await expect(page.getByRole('heading', { name: 'Your organizations' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Acme Digital' })).toBeVisible();
  });
});

test.describe('Project and issue navigation', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'karim@stacklist.local');
  });

  test('opens an organization, then a project summary', async ({ page }) => {
    await page.getByRole('link', { name: 'Acme Digital' }).click();
    await expect(page).toHaveURL(/\/organizations\/\d+$/);

    await page.getByRole('link', { name: 'E-Commerce Platform' }).click();
    await expect(page).toHaveURL(/\/projects\/ECOM\/summary$/);
    await expect(page.getByRole('heading', { name: /E-Commerce Platform/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  });

  test('the project root redirects to the summary', async ({ page }) => {
    await page.goto('/projects/ECOM');
    await expect(page).toHaveURL(/\/projects\/ECOM\/summary$/);
  });

  test('opens an issue from the backlog', async ({ page }) => {
    await page.goto('/projects/ECOM/backlog');
    await expect(page.getByRole('table')).toBeVisible();

    await page.getByRole('link', { name: 'ECOM-110', exact: true }).click();

    await expect(page).toHaveURL(/\/issues\/ECOM-110$/);
    await expect(page.getByRole('heading', { name: 'Description' })).toBeVisible();
    await expect(page.getByLabel('Status')).toBeVisible();
  });

  test('reaches a sprint issue by URL even though it is not in the backlog', async ({ page }) => {
    await page.goto('/issues/ECOM-101');

    await expect(page.getByRole('heading', { name: /Customer registration/ })).toBeVisible();

    await expect(page.locator('#issue-sprint')).not.toHaveValue('');
    await expect(page.locator('#issue-sprint option:checked')).toHaveText(/Sprint/);
  });
});
