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

async function createProjectWithBacklog(page: Page, suffix: string) {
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
    name: `Backlog ${suffix}`,
    startDate: '2026-11-02',
    endDate: '2027-01-22',
  });

  for (const title of ['First', 'Second', 'Third']) {
    await post(`/projects/${key}/issues`, { type: 'STORY', title, storyPoints: 3 });
  }

  return { key };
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

async function dragCard(page: Page, cardKey: string, columnLabel: string) {
  const card = page.locator(`li.card[data-key="${cardKey}"]`);
  const target = page.getByRole('region', { name: columnLabel });

  const from = await card.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error('The card or the target column is not on screen.');

  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  const endX = to.x + to.width / 2;
  const endY = to.y + to.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 12, startY + 12, { steps: 4 });
  await page.mouse.move(endX, endY, { steps: 12 });
  await page.mouse.up();
}

test('dragging a card to an allowed column moves it', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  const { key, issueKey } = await createActiveSprint(page, 'MOVE');

  await page.goto(`/projects/${key}/board`);

  const todo = page.getByRole('region', { name: 'To Do' });
  const inProgress = page.getByRole('region', { name: 'In Progress' });

  await dragCard(page, issueKey, 'In Progress');

  await expect(inProgress.locator(`li.card[data-key="${issueKey}"]`)).toBeVisible({ timeout: 10_000 });
  await expect(todo.locator(`li.card[data-key="${issueKey}"]`)).toHaveCount(0);
});

test('dragging a card to a disallowed column is rejected and reverts', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  const { key, issueKey } = await createActiveSprint(page, 'REJECT');

  await page.goto(`/projects/${key}/board`);

  const todo = page.getByRole('region', { name: 'To Do' });
  const done = page.getByRole('region', { name: 'Done' });

  await dragCard(page, issueKey, 'Done');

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

test('a manager can re-rank the backlog with the keyboard', async ({ page }) => {
  await signIn(page, 'rahim@stacklist.local');
  const { key } = await createProjectWithBacklog(page, 'RANK');

  await page.goto(`/projects/${key}`);
  await expect(page.locator('table.backlog tbody tr')).toHaveCount(3);

  const order = () =>
    page.locator('table.backlog tbody tr').evaluateAll((trs) => trs.map((tr) => tr.dataset.key));

  const before = await order();

  await page.getByRole('button', { name: `Move ${before[1]} above ${before[0]}` }).click();

  await expect.poll(async () => (await order())[0], { timeout: 10_000 }).toBe(before[1]);
  expect(await order()).toEqual([before[1], before[0], before[2]]);
});

test('a team member sees no ranking controls on the backlog', async ({ page }) => {
  await signIn(page, 'hasan@stacklist.local');

  await page.goto('/projects/ECOM');
  await expect(page.locator('table.backlog tbody tr').first()).toBeVisible();
  await expect(page.getByRole('group', { name: /^Rank / })).toHaveCount(0);
});
