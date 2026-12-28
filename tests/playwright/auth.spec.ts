import { expect, test } from '@playwright/test';

test.describe('Sign in', () => {
  test('rejects a wrong password without revealing which field was wrong', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel('Email').fill('karim@stacklist.local');
    await page.getByLabel('Password').fill('DefinitelyWrong1');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByRole('alert')).toContainText(/email or password is incorrect/i);
  });

  test('signs in a seeded user and lands on their projects', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel('Email').fill('karim@stacklist.local');
    await page.getByLabel('Password').fill('Stacklist2026');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/projects$/);
    await expect(page.getByRole('heading', { name: /projects/i })).toBeVisible();
  });
});
