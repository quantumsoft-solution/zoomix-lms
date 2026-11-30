// k6 peak scenario (docs/13 §6): 6–9 PM mix — 60% student home, 25% instructor session/attendance page,
// 15% reception payments. Session cookies: `npx playwright test e2e/perf/k6-cookies.spec.ts` (perf config) writes
// reports/k6.env (gitignored), then:
//   k6 run $(sed 's/^/-e /' reports/k6.env) -e BASE=http://zoomix.localhost:3300 -e VUS=200 ops/k6/peak.js
// (Docker: docker run --rm -i --add-host zoomix.localhost:host-gateway -e … grafana/k6 run - < ops/k6/peak.js)
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE || 'http://zoomix.localhost:3100';
const COOKIE = __ENV.COOKIE_NAME || 'zmx_session';
const VUS = Number(__ENV.VUS || 50);
// Think time per iteration in seconds (real users read the page); THINK=0 = closed-loop stress test.
const THINK = Number(__ENV.THINK ?? 3);

export const options = {
  scenarios: {
    peak: {
      executor: 'ramping-vus',
      stages: [
        { duration: __ENV.RAMP || '30s', target: VUS },
        { duration: __ENV.HOLD || '1m', target: VUS },
        { duration: '15s', target: 0 },
      ],
    },
  },
  thresholds: {
    'http_req_duration{kind:page}': ['p(95)<300'], // docs/13 budget: pages p95 < 300 ms
    http_req_failed: ['rate<0.01'],
  },
};

const HOST = __ENV.HOST; // when BASE is an IP (Docker → host), send the tenant host explicitly

function get(path, cookie) {
  const headers = { Cookie: `${COOKIE}=${cookie}` };
  if (HOST) headers.Host = HOST;
  if (__ENV.BYPASS) headers['x-vercel-protection-bypass'] = __ENV.BYPASS; // protected staging previews
  const r = http.get(`${BASE}${path}`, { headers, tags: { kind: 'page' }, redirects: 0 });
  check(r, { 'status 200': (x) => x.status === 200 });
}

export default function peakIteration() {
  const x = __ENV.ONLY === 'student' ? 0 : __ENV.ONLY === 'instructor' ? 0.7 : __ENV.ONLY === 'reception' ? 0.9 : Math.random();
  if (x < 0.6) get('/ar/app/student', __ENV.STUDENT);
  else if (x < 0.85) get(`/ar/app/instructor/sessions/${__ENV.SESSION_ID}`, __ENV.INSTRUCTOR);
  else get('/ar/app/reception/payments', __ENV.RECEPTION);
  if (THINK > 0) sleep(THINK * (0.5 + Math.random()));
}
