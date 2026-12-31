// Puts the prototype into one file that opens anywhere: node build.mjs
import { readFileSync as read, writeFileSync } from 'node:fs';
const here = new URL('./', import.meta.url), panel = new URL('../2026-12-27-side-panel/', here), text = (f, base = here) => read(new URL(f, base), 'utf8');
const data = (f) => `data:${f.endsWith('png') ? 'image/png' : 'font/woff2'};base64,${read(new URL(f, panel)).toString('base64')}`;
const css = (f) => text(f).replace(/url\(\.\.\/2026-12-27-side-panel\/([^)]+)\)/g, (_, x) => `url(${data(x)})`), js = (s) => `<script>\n${s.replace(/<\/script/g, '<\\/script')}\n</script>`;
let html = text('prototype.html');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${css(f)}\n</style>`).replace(/<script src="([^"]+)"><\/script>/g, (_, f) => js(text(f)));
writeFileSync(new URL('dashboard-prototype.html', here), html);
console.log(`dashboard-prototype.html, ${Math.round(html.length / 1024)} KB`);
