/**
 * What pack-extension.js puts together: the folder that people install.
 *   node scripts/test-pack-extension.js        (needs panel/dist: cd panel && npm run build)
 */
const fs = require('fs'); const os = require('os'); const path = require('path'); const assert = require('assert');
const { pack } = require('./pack-extension');

const root = path.join(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'promptpro-pack-'));
const files = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(dir, path.join(f.parentPath, f.name)).replaceAll('\\', '/'));
/** A copy of the extension, to take something away from */
const copyOf = () => { const dir = fs.mkdtempSync(path.join(temp, 'from-')); pack({ from: root, to: dir }); return dir; };

const tests = {
  'holds everything the manifest, the worker and the panel ask for, and nothing else'() {
    const out = path.join(temp, 'out');
    fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'left-over.js'), 'old');
    pack({ from: root, to: out });
    const all = files(out);
    assert.deepStrictEqual([...new Set(all.map((f) => f.split('/')[0]))].sort(), ['assets', 'background', 'content', 'manifest.json', 'panel', 'shared', 'styles']);
    for (const f of ['background/service-worker.js', 'background/upgrades.js', 'content/panel-bridge.js', 'panel/dist/index.html', 'panel/dist/licenses.txt', 'panel/dist/star.png', 'assets/icons/icon-128.png']) assert(all.includes(f), f);
    assert.deepStrictEqual(all.filter((f) => /node_modules|\.map$|\.tsx?$|\.test\.|popup|^assets\/(?!icons)|\.env/.test(f)), []);
  },
  'asks for no permission to read the address of every tab'() {
    const out = path.join(temp, 'tabs');
    pack({ from: root, to: out });
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8')).permissions, ['storage', 'activeTab', 'cookies', 'sidePanel', 'contextMenus']);
  },
  'ships no address on the computer of whoever installs it, and leaves the one in the repository alone'() {
    const source = fs.readFileSync(path.join(root, 'manifest.json'), 'utf8');
    const out = path.join(temp, 'local');
    pack({ from: root, to: out });
    assert(!/localhost|127\.0\.0\.1/.test(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8')));
    assert(JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8')).content_scripts.some((c) => c.matches.includes('https://app.promptpro.one/*')));
    assert(source.includes('http://localhost/*'));
    assert.strictEqual(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'), source);
  },
  'fails when a file that the manifest names is missing'() {
    const from = copyOf(); fs.rmSync(path.join(from, 'content/panel-bridge.js'));
    assert.throws(() => pack({ from, to: path.join(temp, 'a') }), /content\/panel-bridge\.js/);
  },
  'fails when a file that the worker loads is missing'() {
    const from = copyOf(); fs.rmSync(path.join(from, 'background/upgrades.js'));
    assert.throws(() => pack({ from, to: path.join(temp, 'b') }), /background\/upgrades\.js/);
  },
  'fails when a file that the panel page loads is missing'() {
    const from = copyOf(); const script = files(from).find((f) => /^panel\/dist\/assets\/index-.*\.js$/.test(f)); fs.rmSync(path.join(from, script));
    assert.throws(() => pack({ from, to: path.join(temp, 'c') }), /panel\/dist\/assets\/index-/);
  }
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
}
fs.rmSync(temp, { recursive: true, force: true });
console.log(`\n${Object.keys(tests).length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
