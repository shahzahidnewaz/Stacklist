import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    __stacklistToken?: () => string | null;
  }
}

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Stacklist2026');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

async function createActiveSprint(page: Page, suffix: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const random = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  const key = `B${suffix.slice(0, 3)}${random}`.slice(0, 10).toUpperCase();
  const post = (path: string, body: unknown) =>
    page.evaluate(
      async ({ path: p, body: b }) => {
        const token = window.__stacklistToken?.() ?? null;
        const response = await fetch(`/api/v1${p}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          credentials: 'include',
          body: JSON.stringify(b),
        });
        if (!response.ok) throw new Error(`${p} failed: ${response.status} ${await response.text()}`);
        return response.json();
      },
      { path, body },
    );

  await post('/projects', {
    key,
    name: `Board ${suffix}`,
    startDate: '2026-11-02',
    endDate: '2027-01-22',
  });

  const sprint = await post(`/projects/${key}/sprints`, {
    name: `Sprint ${suffix}`,
    startDate: '2026-11-08',
  });

  const issue = await post(`/projects/${key}/issues`, {
    type: 'STORY',
    title: `Card ${suffix}`,
    storyPoints: 5,
  });

  await post(`/sprints/${sprint.id}/issues`, { issueKey: issue.key });
  await post(`/sprints/${sprint.id}/start`, {});

  return { key, issueKey: issue.key as string };
}

test('board renders four columns and filters to my cards', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  const { key } = await createActiveSprint(page, 'FILTER');

  await page.goto(`/projects/${key}/board`);
  for (const label of ['To Do', 'In Progress', 'In Review', 'Done']) {
    await expect(page.getByRole('region', { name: label })).toBeVisible();
  }

  await expect(page.getByRole('region', { name: 'To Do' }).locator('li.card')).toHaveCount(1);
  await page.getByLabel('Assignee').selectOption('me');
  await expect(page.getByRole('region', { name: 'To Do' }).locator('li.card')).toHaveCount(0);
});

test('dragging a card to an allowed column moves it', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  const { key, issueKey } = await createActiveSprint(page, 'MOVE');

  await page.goto(`/projects/${key}/board`);

  const todo = page.getByRole('region', { name: 'To Do' });
  const inProgress = page.getByRole('region', { name: 'In Progress' });

  await todo.locator(`li.card[data-key="${issueKey}"]`).dragTo(inProgress);

  await expect(inProgress.locator(`li.card[data-key="${issueKey}"]`)).toBeVisible({ timeout: 10_000 });
  await expect(todo.locator(`li.card[data-key="${issueKey}"]`)).toHaveCount(0);
});

test('dragging a card to a disallowed column is rejected and reverts', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  const { key, issueKey } = await createActiveSprint(page, 'REJECT');

  await page.goto(`/projects/${key}/board`);

  const todo = page.getByRole('region', { name: 'To Do' });
  const done = page.getByRole('region', { name: 'Done' });

  await todo.locator(`li.card[data-key="${issueKey}"]`).dragTo(done);

  await expect(page.getByRole('alert')).toContainText(/cannot move/i, { timeout: 10_000 });
  await expect(todo.locator(`li.card[data-key="${issueKey}"]`)).toBeVisible();
  await expect(done.locator(`li.card[data-key="${issueKey}"]`)).toHaveCount(0);
});

test('sprint planning page shows the active sprint and backlog', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');

  await page.goto('/projects/ECOM/sprints');
  await expect(page.getByRole('heading', { name: 'Sprint planning' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Active: ECOM Sprint 4/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Backlog' })).toBeVisible();
});
