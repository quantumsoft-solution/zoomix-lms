// k6 peak scenario (docs/13 §6): 6–9 PM mix — 60% student home, 25% instructor session/attendance page,
// 15% reception payments. Pass session cookies via env (log in once in a browser and copy the cookie value):
//   k6 run -e BASE=http://zoomix.localhost:3100 -e STUDENT=… -e INSTRUCTOR=… -e RECEPTION=… -e SESSION_ID=… ops/k6/peak.js
// (Docker: docker run --rm -i --add-host zoomix.localhost:host-gateway -e … grafana/k6 run - < ops/k6/peak.js)
import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.BASE || 'http://zoomix.localhost:3100';
const COOKIE = __ENV.COOKIE_NAME || 'zmx_session';
const VUS = Number(__ENV.VUS || 50);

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

function get(path, cookie) {
  const r = http.get(`${BASE}${path}`, { headers: { Cookie: `${COOKIE}=${cookie}` }, tags: { kind: 'page' }, redirects: 0 });
  check(r, { 'status 200': (x) => x.status === 200 });
}

export default function peakIteration() {
  const x = Math.random();
  if (x < 0.6) get('/ar/app/student', __ENV.STUDENT);
  else if (x < 0.85) get(`/ar/app/instructor/sessions/${__ENV.SESSION_ID}`, __ENV.INSTRUCTOR);
  else get('/ar/app/reception/payments', __ENV.RECEPTION);
}
