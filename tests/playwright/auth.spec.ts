import { expect, test } from '@playwright/test';

test.describe('Sign in', () => {
  test('rejects a wrong password without revealing which field was wrong', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel('Email').fill('karim@stacklist.local');
    await page.getByLabel('Password').fill('DefinitelyWrong1');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByRole('alert')).toContainText(/email or password is incorrect/i);
  });

  test('signs in a seeded user and lists their projects', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel('Email').fill('karim@stacklist.local');
    await page.getByLabel('Password').fill('Stacklist2026');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/projects$/);
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
    await expect(page.getByRole('link', { name: /ECOM/ })).toBeVisible();
  });
});

test.describe('Project and issue navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('karim@stacklist.local');
    await page.getByLabel('Password').fill('Stacklist2026');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/projects$/);
  });

  test('opens a project and shows its backlog', async ({ page }) => {
    await page.getByRole('link', { name: /ECOM/ }).click();

    await expect(page).toHaveURL(/\/projects\/ECOM$/);
    await expect(page.getByRole('heading', { name: /E-Commerce Platform/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Backlog/ })).toBeVisible();
  });

  test('opens an issue from the backlog', async ({ page }) => {
    await page.goto('/projects/ECOM');
    await expect(page.getByRole('table')).toBeVisible();

    await page.getByRole('link', { name: 'ECOM-2', exact: true }).click();

    await expect(page).toHaveURL(/\/issues\/ECOM-2$/);
    await expect(page.getByRole('heading', { name: /Set up email templates/ })).toBeVisible();
    await expect(page.getByLabel('Status')).toHaveValue('In Progress');
  });

  test('reaches a sprint issue by URL even though it is not in the backlog', async ({ page }) => {
    await page.goto('/issues/ECOM-101');

    await expect(page.getByRole('heading', { name: /Customer registration/ })).toBeVisible();
    await expect(page.getByLabel('Sprint')).toHaveValue('ECOM Sprint 4');
  });
});
