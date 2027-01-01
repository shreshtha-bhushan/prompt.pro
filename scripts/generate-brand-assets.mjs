// Draws our logo once and writes it everywhere it is used: assets/, the web app and, if its folder is given, the landing page.
// Run from the repo root (needs `npm install` in web/):  node scripts/generate-brand-assets.mjs [folder of PromptProLanding]
import { createRequire } from 'node:module';
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(path.join(root, 'web', 'package.json'))('sharp');
const font = path.join(root, 'web/node_modules/geist/dist/fonts/geist-sans');

// Our star, on a 32-unit grid. Every other drawing of it, in code or in a picture, has this shape.
const STAR = 'M16 4C16 13 21 16 28 16C21 16 16 19 16 28C16 19 11 16 4 16C11 16 16 13 16 4Z';

// Continuous-curvature corner (superellipse), the shape iOS icons use.
function squircle(size, n = 5) {
  const r = size / 2;
  const pts = [];
  for (let i = 0; i < 360; i++) {
    const t = (i / 360) * 2 * Math.PI;
    const c = Math.cos(t), s = Math.sin(t);
    const x = r + r * Math.sign(c) * Math.abs(c) ** (2 / n);
    const y = r + r * Math.sign(s) * Math.abs(s) ** (2 / n);
    pts.push(`${x.toFixed(3)} ${y.toFixed(3)}`);
  }
  return `M${pts.join('L')}Z`;
}

const DEFS = `
  <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#2c2c2f"/><stop offset=".5" stop-color="#121214"/><stop offset="1" stop-color="#050505"/>
  </linearGradient>
  <radialGradient id="sheen" cx=".5" cy="0" r=".75">
    <stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity=".05"/>
  </linearGradient>
  <linearGradient id="silver" gradientUnits="userSpaceOnUse" x1="16" y1="4" x2="16" y2="28">
    <stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#fdfdfe"/><stop offset=".65" stop-color="#ececf0"/><stop offset="1" stop-color="#bdbdc7"/>
  </linearGradient>
  <filter id="bloom" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.1"/></filter>`;

// shape: 'squircle' (transparent corners) or 'square' (full bleed, for platforms that mask it themselves).
// star: scale of the mark. detail: drop glow and rim at sizes where they turn to mush.
function icon({ shape = 'squircle', star = 1, detail = true } = {}) {
  const p = shape === 'square' ? 'M0 0H32V32H0Z' : squircle(32);
  const t = `translate(16 16) scale(${star}) translate(-16 -16)`;
  return `
  <path d="${p}" fill="url(#tile)"/><path d="${p}" fill="url(#sheen)"/>
  ${detail ? `<g transform="${t}"><path d="${STAR}" fill="#fff" opacity=".42" filter="url(#bloom)"/></g>` : ''}
  <path d="${STAR}" transform="${t}" fill="${detail ? 'url(#silver)' : '#fff'}"/>
  ${detail && shape === 'squircle' ? `<g transform="translate(16 16) scale(.994) translate(-16 -16)"><path d="${p}" fill="none" stroke="url(#rim)" stroke-width=".19"/></g>` : ''}`;
}

const svg = (w, h, vb, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="${vb}"><defs>${DEFS}</defs>${body}</svg>`;

// Draw at 4x and scale down, for clean edges at every size.
async function iconPng(size, opts = {}, pad = 0) {
  const art = size - pad * 2;
  const s = Math.max(4, Math.ceil(512 / art));
  let img = sharp(Buffer.from(svg(art * s, art * s, '0 0 32 32', icon(opts)))).resize(art, art, { kernel: 'lanczos3' });
  if (pad) img = img.extend({ top: pad, bottom: pad, left: pad, right: pad, background: '#0000' });
  if (opts.shape === 'square') img = img.flatten({ background: '#050505' });
  return img.png({ compressionLevel: 9 }).toBuffer();
}

// Geist text as a white-on-transparent PNG, trimmed to its ink.
async function text(str, px, weight = 'SemiBold', tracking = -0.035) {
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="white" letter_spacing="${Math.round(tracking * px * 1024)}">${str}</span>`,
      font: `Geist ${weight} ${px}`, fontfile: path.join(font, `Geist-${weight}.ttf`), dpi: 72, rgba: true,
    },
  }).png().toBuffer({ resolveWithObject: true });
  return { uri: `data:image/png;base64,${data.toString('base64')}`, w: info.width, h: info.height };
}

let maskId = 0;
function paintText(t, x, y, stops) {
  const id = `m${maskId++}`;
  return `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${t.w}" height="${t.h}"><image xlink:href="${t.uri}" x="${x}" y="${y}" width="${t.w}" height="${t.h}"/></mask>
  <linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient></defs>
  <rect x="${x}" y="${y}" width="${t.w}" height="${t.h}" fill="url(#g${id})" mask="url(#${id})"/>`;
}
const ON_DARK = [[0, '#ffffff'], [0.45, '#f4f4f6'], [1, '#a9a9b4']];
const ON_LIGHT = [[0, '#3a3a3d'], [1, '#0a0a0a']];

async function wordmark(tone) {
  const t = await text('PromptPro', 300);
  const mark = 340, gap = 84, pad = 40;
  const w = pad * 2 + mark + gap + t.w, h = pad * 2 + mark;
  // Centre on cap height rather than on the full ink box, which includes the descender of "p".
  const capH = 300 * 0.71;
  const y = Math.round(h / 2 - capH / 2);
  const body = `<svg x="${pad}" y="${pad}" width="${mark}" height="${mark}" viewBox="0 0 32 32">${icon()}</svg>
    ${paintText(t, pad + mark + gap, y, tone === 'dark' ? ON_DARK : ON_LIGHT)}`;
  return sharp(Buffer.from(svg(w, h, `0 0 ${w} ${h}`, body))).png({ compressionLevel: 9 }).toBuffer();
}

// Wide art: the glowing horizon from the landing hero, with the mark above it.
async function scene(w, h, { headline, name = 'PromptPro', iconSize, nameSize, headSize, top, horizon }) {
  const rx = w * 0.86, ry = h * 0.95, cy = h * horizon + ry;
  const arc = `<ellipse cx="${w / 2}" cy="${cy}" rx="${rx}" ry="${ry}"`;
  const n = await text(name, nameSize);
  let y = h * top;
  let body = `<defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050505"/><stop offset="1" stop-color="#121214"/></linearGradient>
      <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <filter id="b1" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="${h * 0.09}"/></filter>
      <filter id="b2" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="${h * 0.02}"/></filter>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#bg)"/>
    ${arc} fill="none" stroke="url(#fade)" stroke-width="${h * 0.12}" opacity=".55" filter="url(#b1)"/>
    ${arc} fill="none" stroke="url(#fade)" stroke-width="${h * 0.03}" opacity=".8" filter="url(#b2)"/>
    ${arc} fill="#050505"/>
    ${arc} fill="none" stroke="url(#fade)" stroke-width="${Math.max(1.5, h * 0.004)}"/>`;
  if (headline) {
    const l = await text(headline, headSize);
    const gap = nameSize * 0.42;
    const lockup = iconSize + gap + n.w, x = (w - lockup) / 2;
    body += `<svg x="${x}" y="${y}" width="${iconSize}" height="${iconSize}" viewBox="0 0 32 32">${icon()}</svg>`;
    body += paintText(n, Math.round(x + iconSize + gap), Math.round(y + iconSize / 2 - (nameSize * 0.71) / 2), ON_DARK);
    y += iconSize + headSize * 0.62;
    body += paintText(l, Math.round((w - l.w) / 2), Math.round(y), ON_DARK);
  } else {
    body += `<svg x="${(w - iconSize) / 2}" y="${y}" width="${iconSize}" height="${iconSize}" viewBox="0 0 32 32">${icon()}</svg>`;
    body += paintText(n, Math.round((w - n.w) / 2), Math.round(y + iconSize + nameSize * 0.55), ON_DARK);
  }
  // Blur needs pixels beyond the frame, so render with a margin and crop it off.
  const m = Math.ceil(h * 0.35);
  const canvas = svg(w + m * 2, h + m * 2, `${-m} ${-m} ${w + m * 2} ${h + m * 2}`, body);
  return sharp(await sharp(Buffer.from(canvas)).extract({ left: m, top: m, width: w, height: h }).toBuffer()).flatten({ background: '#050505' }).png({ compressionLevel: 9 }).toBuffer();
}

// An .ico is a small directory followed by PNG payloads.
function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    head.writeUInt8(size, e);
    head.writeUInt8(size, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

const flatMark = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${c}" d="${STAR}"/></svg>\n`;
// Small sizes have a larger star, without glow and rim.
const small = (size) => iconPng(size, { detail: false, star: size === 16 ? 1.22 : 1.1 });
const [x16, x32, x48] = await Promise.all([16, 32, 48].map(small));
const favicon = ico([{ size: 16, data: x16 }, { size: 32, data: x32 }, { size: 48, data: x48 }]);
const faviconSvg = svg(32, 32, '0 0 32 32', icon({ detail: false, star: 1.1 })) + '\n';
const [x192, x512, maskable, apple, store] = await Promise.all([
  iconPng(192), iconPng(512), iconPng(512, { shape: 'square', star: 0.8 }), iconPng(180, { shape: 'square', star: 0.92 }), iconPng(128, {}, 16),
]);

const files = {
  'assets/brand/icon.svg': svg(1024, 1024, '0 0 32 32', icon()) + '\n',
  'assets/brand/icon-1024.png': iconPng(1024),
  'assets/brand/icon-512.png': x512,
  'assets/brand/icon-192.png': x192,
  'assets/brand/icon-maskable-512.png': maskable,
  'assets/brand/apple-touch-icon-180.png': apple,
  'assets/brand/favicon.svg': faviconSvg,
  'assets/brand/favicon.ico': favicon,
  'assets/brand/mark-white.svg': flatMark('#FFFFFF'),
  'assets/brand/mark-black.svg': flatMark('#0A0A0A'),
  'assets/brand/wordmark-on-dark.png': wordmark('dark'),
  'assets/brand/wordmark-on-light.png': wordmark('light'),
  'assets/brand/google-oauth-logo-120.png': iconPng(120),
  'assets/brand/social-share-1200x630.png': scene(1200, 630, { headline: 'Write better prompts. Instantly.', iconSize: 72, nameSize: 46, headSize: 74, top: 0.24, horizon: 0.76 }),
  'assets/icons/icon-16.png': x16,
  'assets/icons/icon-32.png': x32,
  'assets/icons/icon-48.png': x48,
  'assets/icons/icon-128.png': store,
  'assets/store/icon-128.png': store,
  'assets/store/promo-440x280.png': scene(440, 280, { iconSize: 84, nameSize: 38, top: 0.17, horizon: 0.79 }),
  'assets/store/marquee-1400x560.png': scene(1400, 560, { headline: 'Write better prompts. Instantly.', iconSize: 68, nameSize: 44, headSize: 84, top: 0.2, horizon: 0.76 }),
};

// Both websites have the same files under the same names. Next.js makes the <link> tags from those in app/.
const site = (app) => ({
  [`${app}/favicon.ico`]: favicon,
  [`${app}/icon.svg`]: faviconSvg,
  [`${app}/apple-icon.png`]: apple,
  'public/icon-192.png': x192,
  'public/icon-512.png': x512,
  'public/icon-maskable-512.png': maskable,
});

async function write(folder, list) {
  for (const [name, data] of Object.entries(list)) {
    const buf = Buffer.from(await data);
    await mkdir(path.dirname(path.join(folder, name)), { recursive: true });
    await writeFile(path.join(folder, name), buf);
    console.log(`${path.relative(root, path.join(folder, name)).padEnd(60)} ${(buf.length / 1024).toFixed(1)} KB`);
  }
}

const landing = process.argv[2] && path.resolve(process.argv[2]);
if (landing) await access(path.join(landing, 'app', 'layout.tsx')); // stops here if it is another folder
await write(root, files);
await write(path.join(root, 'web'), site('src/app'));
if (landing) await write(landing, site('app'));
