// Perf / ops helpers (@perf specs only) against an already running server: E2E_PORT=… npx playwright test -c e2e/perf/playwright.perf.config.ts
import base from '../../playwright.config';

const config = { ...base, testDir: '..', timeout: 900_000, projects: [{ name: 'perf', use: { viewport: { width: 1440, height: 900 } }, grep: /@perf/ }], webServer: undefined };
export default config;
