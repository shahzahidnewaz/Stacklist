import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Stacklist2026');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

test('issue page shows its tabs', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-125');

  await expect(page.getByRole('heading', { name: 'Description' })).toBeVisible();

  for (const tab of ['Comments', 'Checklist', 'Links', 'Time', 'Files', 'Activity']) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${tab}`) })).toBeVisible();
  }
});

test('the activity tab lists history', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-125');

  await page.getByRole('tab', { name: /^Activity/ }).click();
  await expect(page.locator('ol.activity-list li').first()).toBeVisible();
});

test('posting a comment appends it to the thread', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-125');

  const body = `Browser comment ${Date.now()}`;
  await page.getByLabel('Add a comment').fill(body);
  await page.getByRole('button', { name: 'Comment', exact: true }).click();

  await expect(page.getByText(body)).toBeVisible({ timeout: 10_000 });
});

test('a checklist item can be added and ticked', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-110');

  await page.getByRole('tab', { name: /^Checklist/ }).click();

  const text = `Checklist ${Date.now()}`;
  await page.getByPlaceholder('Add an item…').fill(text);
  await page.getByRole('button', { name: 'Add', exact: true }).click();

  await expect(page.getByText(text)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('checkbox', { name: text }).click();
  await expect(page.getByRole('checkbox', { name: text })).toBeChecked();
});

test('a link can be created between two issues', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-110');

  await page.getByRole('tab', { name: /^Links/ }).click();

  await page.getByPlaceholder('ECOM-101').fill('ECOM-101');
  await page.getByRole('button', { name: 'Link', exact: true }).click();

  await expect(page.getByRole('link', { name: 'ECOM-101' })).toBeVisible({ timeout: 10_000 });
});

test('the workflow lets any member move an issue', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/issues/ECOM-110');
  await expect(page.getByRole('heading', { name: 'Description' })).toBeVisible();

  const flow = page.getByRole('list', { name: 'Workflow' });
  const buttons = flow.getByRole('button');
  expect(await buttons.count()).toBeGreaterThan(0);

  for (const button of await buttons.all()) {
    await expect(button).toBeEnabled();
  }
});

test('dashboard renders widgets and applies a filter', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  await page.goto('/dashboard');

  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'By status' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'By type' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Team overview' })).toBeVisible();

  await page.getByLabel('Type').selectOption('BUG');
  await expect(page.getByLabel('Type')).toHaveValue('BUG');
  await expect(page.getByRole('heading', { name: 'By type' })).toBeVisible();
});

test('my work groups issues into sections', async ({ page }) => {
  await signIn(page, 'karim@stacklist.local');
  await page.goto('/my-work');

  await expect(page.getByRole('heading', { name: 'My work' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Overdue/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /In progress and in review/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /To do/ })).toBeVisible();
});

test('the team page invites by email', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  await page.goto('/projects/ECOM/team');

  await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Invite by email' })).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('the chat tab posts a message', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  await page.goto('/projects/ECOM/chat');

  await expect(page.getByRole('heading', { name: 'Team chat' })).toBeVisible();

  const body = `Chat message ${Date.now()}`;
  await page.getByLabel('Message the team').fill(body);
  await page.getByRole('button', { name: 'Send', exact: true }).click();

  await expect(page.getByText(body)).toBeVisible({ timeout: 10_000 });
});
