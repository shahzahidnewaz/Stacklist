import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.K6_TARGET_URL || 'http://localhost:3000/api/v1';
const EMAIL = __ENV.K6_EMAIL || 'scale0@stacklist.local';
const PASSWORD = __ENV.K6_PASSWORD || 'Stacklist2026';
const PROJECT = __ENV.K6_PROJECT || 'SCAA';
const SPRINT_ID = __ENV.K6_SPRINT_ID || '1';

const auth = { 'Content-Type': 'application/json' };

export const options = {
  scenarios: {
    browse: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 100 },
        { duration: '10m', target: 100 },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
      exec: 'browse',
    },
    transitions: {
      executor: 'constant-arrival-rate',
      rate: 50,
      timeUnit: '1s',
      duration: '10m',
      preAllocatedVUs: 20,
      maxVUs: 120,
      startTime: '2m',
      exec: 'transition',
    },
  },
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.01', abortOnFail: false }],
    'http_req_duration{endpoint:search}': ['p(95)<300'],
    'http_req_duration{endpoint:transition}': ['p(95)<250'],
    'http_req_duration{endpoint:board}': ['p(95)<400'],
    'http_req_duration{endpoint:burndown}': ['p(95)<1000'],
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
  return { token: response.json('accessToken') };
}

export function browse(data) {
  const headers = { ...auth, Authorization: `Bearer ${data.token}` };

  const search = http.get(`${BASE_URL}/issues?project=${PROJECT}&q=checkout`, {
    headers,
    tags: { endpoint: 'search' },
  });
  check(search, { 'search returned': (r) => r.status === 200 });

  const board = http.get(`${BASE_URL}/projects/${PROJECT}/board`, {
    headers,
    tags: { endpoint: 'board' },
  });
  check(board, { 'board returned': (r) => [200, 404].includes(r.status) });

  const burndown = http.get(`${BASE_URL}/sprints/${SPRINT_ID}/burndown`, {
    headers,
    tags: { endpoint: 'burndown' },
  });
  check(burndown, { 'burndown returned': (r) => [200, 404].includes(r.status) });

  const dashboard = http.get(`${BASE_URL}/dashboard`, {
    headers,
    tags: { endpoint: 'dashboard' },
  });
  check(dashboard, { 'dashboard returned': (r) => [200, 403].includes(r.status) });

  sleep(1);
}

export default function (data) {
  browse(data);
}

export function transition(data) {
  const headers = { ...auth, Authorization: `Bearer ${data.token}` };

  const list = http.get(`${BASE_URL}/issues?project=${PROJECT}&size=50&status=TO_DO`, {
    headers,
    tags: { endpoint: 'search' },
  });

  if (list.status !== 200) return;

  const items = list.json('items');
  if (!items || items.length === 0) return;

  const issue = items[Math.floor(Math.random() * items.length)];

  const response = http.post(
    `${BASE_URL}/issues/${issue.key}/transitions`,
    JSON.stringify({ to: 'IN_PROGRESS' }),
    { headers: { ...headers, 'If-Match': `"${issue.version}"` }, tags: { endpoint: 'transition' } },
  );

  check(response, {
    'transition accepted or refused cleanly': (r) => [200, 409, 422].includes(r.status),
  });
}
