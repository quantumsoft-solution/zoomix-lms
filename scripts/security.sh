#!/usr/bin/env bash
# Security verification (docs/12 §8). Runs each tool via Docker; skips with a notice if unavailable.
# Usage: pnpm security            (gitleaks + semgrep + pnpm audit)
#        pnpm security --zap URL  (also ZAP baseline against a running build)
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p reports/security
FAIL=0
have_docker() { docker info >/dev/null 2>&1; }

echo "▶ gitleaks (secrets)"
if have_docker; then
  docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:latest dir /repo --no-banner \
    --config /repo/.gitleaks.toml --report-path /repo/reports/security/gitleaks.json --report-format json --redact \
    && echo "  ✓ no secrets" || { echo "  ✗ gitleaks findings → reports/security/gitleaks.json"; FAIL=1; }
else echo "  ⚠ docker unavailable — skipped"; fi

echo "▶ semgrep (SAST: OWASP Top 10, TypeScript, Next.js, secrets)"
if have_docker; then
  docker run --rm -v "$PWD:/src" semgrep/semgrep:latest semgrep scan --metrics=off --quiet \
    --config p/owasp-top-ten --config p/typescript --config p/nextjs --config p/secrets --config /src/.semgrep.yml \
    --exclude node_modules --exclude .next --exclude 'reports' --exclude 'tests' --exclude 'e2e' --exclude 'design' \
    --severity ERROR --error --json --output /src/reports/security/semgrep.json /src \
    && echo "  ✓ no ERROR findings" || { echo "  ✗ semgrep findings → reports/security/semgrep.json"; FAIL=1; }
else echo "  ⚠ docker unavailable — skipped"; fi

echo "▶ pnpm audit (SCA, high/critical)"
pnpm audit --audit-level high --prod >reports/security/audit.txt 2>&1 \
  && echo "  ✓ no high/critical" || { echo "  ✗ see reports/security/audit.txt"; FAIL=1; }

if [[ "${1:-}" == "--zap" && -n "${2:-}" ]]; then
  echo "▶ OWASP ZAP baseline → $2"
  cp ops/zap-baseline.conf reports/security/zap-baseline.conf
  docker run --rm --add-host zoomix.localhost:host-gateway -v "$PWD/reports/security:/zap/wrk:rw" zaproxy/zap-stable:latest \
    zap-baseline.py -t "$2" -c zap-baseline.conf -r zap-baseline.html -J zap-baseline.json -I >/dev/null 2>&1
  # Gate (docs/12 §10.5): no medium+ alert unless explicitly accepted in ops/zap-baseline.conf
  python3 - <<'PY' && echo "  ✓ no unaccepted medium+ alerts → reports/security/zap-baseline.html" || { echo "  ✗ unaccepted medium+ ZAP alerts"; FAIL=1; }
import json, re, sys
accepted = {l.split('\t')[0] for l in open('ops/zap-baseline.conf') if re.match(r'^\d+\t', l)}
d = json.load(open('reports/security/zap-baseline.json'))
bad = [(a['pluginid'], a['alert']) for s in d['site'] for a in s['alerts']
       if a['riskdesc'].split(' ')[0] in ('Medium', 'High') and a['pluginid'] not in accepted]
for b in bad: print('   ', *b)
sys.exit(1 if bad else 0)
PY
fi
exit $FAIL
