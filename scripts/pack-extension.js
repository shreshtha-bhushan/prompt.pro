/**
 * Builds the side panel and puts the extension together in build/extension/: what goes to the Chrome Web Store,
 * and what "Load unpacked" should be given. It needs `npm install` in panel/ once. The addresses on the
 * developer's own computer are left out: to work against a server there, load the repository's folder instead.
 *   node scripts/pack-extension.js
 */
const fs = require('fs'); const path = require('path'); const { execSync } = require('child_process');

// The rest of assets/ is for the store, the README and the websites
const PARTS = ['manifest.json', 'background', 'content', 'shared', 'styles', 'assets/icons', 'panel/dist'];

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)\//;

/** The manifest that people install: it asks for nothing on their own computer */
function shipped(manifest) {
  const others = (list) => list.filter((address) => !LOCAL.test(address));
  manifest.host_permissions = others(manifest.host_permissions);
  for (const script of manifest.content_scripts) script.matches = others(script.matches);
  return manifest;
}

/** Every file that Chrome is told to load, from the extension's folder */
function named(dir) {
  const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8');
  const manifest = JSON.parse(read('manifest.json'));
  const worker = manifest.background.service_worker; const page = manifest.side_panel.default_path;
  const files = [
    worker, page, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
    ...manifest.content_scripts.flatMap((c) => [...(c.js || []), ...(c.css || [])]),
    ...manifest.web_accessible_resources.flatMap((r) => r.resources)
  ];
  const beside = (file, list) => list.map((f) => path.posix.join(path.posix.dirname(file), f));
  if (fs.existsSync(path.join(dir, worker))) files.push(...beside(worker, [...read(worker).matchAll(/^importScripts\((.+)\);/gm)].flatMap(([, list]) => [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]))));
  if (fs.existsSync(path.join(dir, page))) files.push(...beside(page, [...read(page).matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1])));
  return files;
}

/** Copies what is shipped, and throws when a file is missing. `to` is emptied first. */
function pack({ from, to }) {
  fs.rmSync(to, { recursive: true, force: true });
  for (const part of PARTS) fs.cpSync(path.join(from, part), path.join(to, part), { recursive: true });
  const manifest = path.join(to, 'manifest.json');
  fs.writeFileSync(manifest, `${JSON.stringify(shipped(JSON.parse(fs.readFileSync(manifest, 'utf8'))), null, 2)}\n`);
  const missing = named(to).filter((file) => !fs.existsSync(path.join(to, file)));
  if (missing.length) throw new Error(`Missing: ${missing.join(', ')}`);
}

module.exports = { pack };
if (require.main === module) {
  const from = path.join(__dirname, '..'); const to = path.join(from, 'build', 'extension');
  execSync('npm run build', { cwd: path.join(from, 'panel'), stdio: 'inherit' });
  pack({ from, to });
  console.log(`Packed: ${to}`);
}
