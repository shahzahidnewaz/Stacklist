import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.K6_TARGET_URL || 'http://localhost:3000/api/v1';
const EMAIL = __ENV.K6_EMAIL || 'scale0@stacklist.local';
const PASSWORD = __ENV.K6_PASSWORD || 'Stacklist2026';
const PROJECT = __ENV.K6_PROJECT || 'SCAA';
const SPRINT_ID = __ENV.K6_SPRINT_ID || '1';

const auth = { 'Content-Type': 'application/json' };
const ONLY = __ENV.K6_ONLY;

const scenarios = {
  board: {
    executor: 'constant-vus',
    vus: 20,
    duration: '2m',
    exec: 'board',
  },
  transition: {
    executor: 'constant-arrival-rate',
    rate: 50,
    timeUnit: '1s',
    duration: '10m',
    preAllocatedVUs: 20,
    maxVUs: 150,
    exec: 'transition',
  },
  search: {
    executor: 'constant-vus',
    vus: 20,
    duration: '2m',
    exec: 'search',
  },
  concurrency: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '2m', target: 100 },
      { duration: '10m', target: 100 },
      { duration: '1m', target: 0 },
    ],
    gracefulRampDown: '30s',
    exec: 'mixed',
  },
  reports: {
    executor: 'constant-vus',
    vus: 10,
    duration: '2m',
    exec: 'reports',
  },
  sprintRace: {
    executor: 'shared-iterations',
    vus: 50,
    iterations: 50,
    maxDuration: '1m',
    exec: 'sprintRace',
  },
};

export const options = {
  scenarios: ONLY ? { [ONLY]: scenarios[ONLY] } : scenarios,
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.01', abortOnFail: false }],
    'http_req_duration{endpoint:board}': ['p(95)<400'],
    'http_req_duration{endpoint:transition}': ['p(95)<250'],
    'http_req_duration{endpoint:search}': ['p(95)<300'],
    'http_req_duration{endpoint:burndown}': ['p(95)<1000'],
    'http_req_duration{endpoint:report}': ['p(95)<1000'],
    'http_req_duration{endpoint:dashboard}': ['p(95)<2000'],
  },
};

export function setup() {
  const response = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: auth },
  );

  check(response, { 'login succeeded': (r) => r.status === 200 });

  const sprints = http.get(`${BASE_URL}/projects/${PROJECT}/sprints?status=PLANNED`, {
    headers: { ...auth, Authorization: `Bearer ${response.json('accessToken')}` },
  });

  return {
    token: response.json('accessToken'),
    plannedSprints: sprints.status === 200 ? (sprints.json('items') ?? []) : [],
  };
}

function headersFor(data) {
  return { ...auth, Authorization: `Bearer ${data.token}` };
}

export function board(data) {
  const response = http.get(`${BASE_URL}/projects/${PROJECT}/board`, {
    headers: headersFor(data),
    tags: { endpoint: 'board' },
  });
  check(response, { 'board returned': (r) => r.status === 200 });
}

const NEXT_STATUS = {
  TO_DO: 'IN_PROGRESS',
  IN_PROGRESS: 'TO_DO',
};

export function transition(data) {
  const statuses = Object.keys(NEXT_STATUS);
  const status = statuses[Math.floor(Math.random() * statuses.length)];

  const list = http.get(`${BASE_URL}/issues?project=${PROJECT}&size=50&status=${status}`, {
    headers: headersFor(data),
    tags: { endpoint: 'list' },
  });

  if (list.status !== 200) return;

  const items = list.json('items');
  if (!items || items.length === 0) return;

  const issue = items[Math.floor(Math.random() * items.length)];

  const response = http.post(
    `${BASE_URL}/issues/${issue.key}/transitions`,
    JSON.stringify({ to: NEXT_STATUS[status] }),
    {
      headers: { ...headersFor(data), 'If-Match': `"${issue.version}"` },
      tags: { endpoint: 'transition' },
      responseCallback: http.expectedStatuses(200, 409, 422),
    },
  );

  check(response, {
    'transition accepted or refused cleanly': (r) => [200, 409, 422].includes(r.status),
  });
}

export function search(data) {
  const terms = ['checkout', 'payment', 'cart', 'search', 'inventory'];
  const term = terms[Math.floor(Math.random() * terms.length)];

  const response = http.get(
    `${BASE_URL}/issues?project=${PROJECT}&q=${term}&status=TO_DO&priority=HIGH`,
    { headers: headersFor(data), tags: { endpoint: 'search' } },
  );
  check(response, { 'search returned': (r) => r.status === 200 });
}

export function mixed(data) {
  const headers = headersFor(data);

  const board = http.get(`${BASE_URL}/projects/${PROJECT}/board`, {
    headers,
    tags: { endpoint: 'board' },
  });
  check(board, { 'board returned': (r) => r.status === 200 });

  const issues = http.get(`${BASE_URL}/issues?project=${PROJECT}&page=1&size=25`, {
    headers,
    tags: { endpoint: 'search' },
  });
  check(issues, { 'issue list returned': (r) => r.status === 200 });
}

export function reports(data) {
  const headers = headersFor(data);

  const burndown = http.get(`${BASE_URL}/sprints/${SPRINT_ID}/burndown`, {
    headers,
    tags: { endpoint: 'burndown' },
  });
  check(burndown, { 'burndown returned': (r) => [200, 404].includes(r.status) });

  const report = http.get(`${BASE_URL}/sprints/${SPRINT_ID}/report`, {
    headers,
    tags: { endpoint: 'report' },
  });
  check(report, { 'report returned': (r) => [200, 404].includes(r.status) });

  const dashboard = http.get(`${BASE_URL}/dashboard`, {
    headers,
    tags: { endpoint: 'dashboard' },
  });
  check(dashboard, { 'dashboard returned': (r) => [200, 403].includes(r.status) });
}

export function sprintRace(data) {
  const planned = data.plannedSprints ?? [];
  if (planned.length === 0) return;

  const sprint = planned[Math.floor(Math.random() * planned.length)];

  const response = http.post(`${BASE_URL}/sprints/${sprint.id}/start`, null, {
    headers: headersFor(data),
    tags: { endpoint: 'start' },
    responseCallback: http.expectedStatuses(200, 409, 422),
  });

  check(response, {
    'start accepted or refused as a race': (r) => [200, 409, 422].includes(r.status),
  });
}