import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.K6_TARGET_URL || 'http://localhost:3000/api/v1';
const EMAIL = __ENV.K6_EMAIL || 'karim@stacklist.local';
const PASSWORD = __ENV.K6_PASSWORD || 'Stacklist2026';

export const options = {
  scenarios: {
    steady: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 100 },
        { duration: '10m', target: 100 },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_failed: [
      {
        threshold: 'rate<0.01',
        abortOnFail: false,
      },
    ],
    'http_req_duration{endpoint:issues}': ['p(95)<500'],
    'http_req_duration{endpoint:search}': ['p(95)<300'],
  },
};

export function setup() {
  const response = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } },
  );

  check(response, { 'login succeeded': (r) => r.status === 200 });
  return { token: response.json('accessToken') };
}

export default function (data) {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${data.token}`,
  };

  const me = http.get(`${BASE_URL}/auth/me`, { headers, tags: { endpoint: 'profile' } });
  check(me, { 'profile returned': (r) => r.status === 200 });

  const issues = http.get(`${BASE_URL}/projects/ECOM/issues?page=1&size=25`, {
    headers,
    tags: { endpoint: 'issues' },
  });
  check(issues, { 'issue list reachable': (r) => [200, 404].includes(r.status) });

  const search = http.get(`${BASE_URL}/projects/ECOM/issues?search=registration`, {
    headers,
    tags: { endpoint: 'search' },
  });
  check(search, { 'search reachable': (r) => [200, 404].includes(r.status) });

  sleep(1);
}
