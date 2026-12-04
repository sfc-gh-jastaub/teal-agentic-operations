// Builds the static sample for GitHub Pages: the app on the data in public/sample/, no Snowflake needed.
//
//   npm run build:try                                  → docs/try/  (served at /teal-agentic-operations/try/)
//   PAGES_BASE_PATH=/my-repo/try npm run build:try     → for a repository with another name
//
// next.config.mjs switches to a static export when NEXT_PUBLIC_SAMPLE=true: route handlers (route.ts) are
// left out, and the export is written to .next-try/, so a dev server or the live build is not disturbed.
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const basePath = (process.env.PAGES_BASE_PATH ?? '/teal-agentic-operations/try').replace(/\/$/, '');
const meta = JSON.parse(readFileSync('public/sample/meta.json', 'utf8'));
const built = '.next-try';

rmSync(built, { recursive: true, force: true });
execSync('next build', {
  stdio: 'inherit',
  env: {
    ...process.env,
    NEXT_PUBLIC_SAMPLE: 'true',
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_DEMO_DATE: meta.demoDate,
    NEXT_TELEMETRY_DISABLED: '1',
  },
});
if (!existsSync(`${built}/index.html`)) throw new Error(`next build did not write ${built}/index.html`);

rmSync('docs/try', { recursive: true, force: true });
cpSync(built, 'docs/try', { recursive: true });
rmSync(built, { recursive: true, force: true });
// Pages runs Jekyll on the published folder (docs/) unless its root has .nojekyll; Jekyll drops _next/.
writeFileSync('docs/.nojekyll', '');
console.log(`Static sample written to docs/try/ (base path ${basePath}, data captured ${meta.capturedAt})`);
