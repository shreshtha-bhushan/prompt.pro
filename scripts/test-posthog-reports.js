/**
 * The dashboard in PostHog only asks for events that the code sends. Nothing is sent or read.
 *   node scripts/test-posthog-reports.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PLACES = ['background', 'content', 'panel/src', 'web/src'];
/** Counted by the landing page, which has its own repository */
const LANDING = ['get_clicked', 'plan_clicked', 'section_viewed'];
const code = PLACES.flatMap((p) => fs.readdirSync(path.join(ROOT, p), { recursive: true }).map((f) => path.join(ROOT, p, f)))
  .filter((f) => /\.(js|tsx?)$/.test(f) && !/__tests__|\.test\./.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');

(async () => {
  const { PARTS } = await import('./posthog-setup.ts');
  const reports = PARTS.flatMap((p) => p.reports);
  const asked = new Set();
  JSON.stringify(reports, (key, value) => { if (key === 'event' || (key === 'id' && typeof value === 'string')) asked.add(value); return value; });
  const own = [...asked].filter((e) => !e.startsWith('$') && !LANDING.includes(e));
  assert.ok(own.length > 15, 'the reports were read');
  assert.deepStrictEqual(own.filter((e) => !new RegExp(`['"]${e}['"]`).test(code)), [], 'events that nothing sends');
  const guide = fs.readFileSync(path.join(ROOT, 'docs/development.md'), 'utf8');
  assert.deepStrictEqual([...own, ...LANDING].filter((e) => !guide.includes(`\`${e}\``)), [], 'events that docs/development.md does not explain');
  const names = reports.map((r) => r.name);
  assert.strictEqual(new Set(names).size, names.length, 'two reports with one name');
  for (const r of reports) assert.ok(r.w >= 1 && r.w <= 12 && r.h >= 3, r.name);
  console.log(`PASS  ${reports.length} reports, ${asked.size} events`);
})().catch((err) => { console.error('FAIL ', err.message); process.exit(1); });
