/** Rules for the files of this folder. Two apps are built from it, and one of them has no Next.js. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { vertexShaderSource as ours } from '../logo-shader-vertex';

const UI = join(process.cwd(), 'src/ui');
const text = (...at: string[]) => readFileSync(join(...at), 'utf8');
const files = [...readdirSync(UI), ...readdirSync(join(UI, 'lib')).map((f) => `lib/${f}`)].filter((f) => /\.tsx?$/.test(f));

const strange = (source: string) => [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]).filter((to) => !/^(\.\.?\/|react(-dom)?(\/|$)|@paper-design\/shaders(-react)?$)/.test(to) || to.includes('../../'));
it('files here import only each other, React and the shader', () => {
  expect(files.length).toBeGreaterThan(30);
  expect(files.flatMap((f) => strange(text(UI, f)).map((to) => `${f}: ${to}`))).toEqual([]);
  expect(files.filter((f) => !f.startsWith('lib/')).filter((f) => /from '\.\.\//.test(text(UI, f)))).toEqual([]);
  expect(strange("import { x } from '@/lib/plans'; import Link from 'next/link'; import('../../lib/plans')")).toEqual(['@/lib/plans', 'next/link', '../../lib/plans']);
});

it.each(['star-open.png', 'star.png', 'star-home.webp', 'star-tall.webp', 'grain.png'])('%s is the same picture as in the panel', (name) => {
  expect(readFileSync(join(process.cwd(), 'public', name)).equals(readFileSync(join(process.cwd(), '../panel/public', name)))).toBe(true);
});

it("the logo's vertex shader is the package's own, to the letter", async () => {
  const at = join(process.cwd(), 'node_modules/@paper-design/shaders/dist/vertex-shader.js');
  const { vertexShaderSource } = await import(/* @vite-ignore */ `file:///${at.replaceAll('\\', '/')}`);
  expect(ours).toBe(vertexShaderSource);
});

const css = (name: string) => text(UI, name).replace(/\/\*[\s\S]*?\*\//g, '');
it('ui.css takes every colour from tokens.css, and reaches nothing outside .pp', () => {
  const sheet = css('ui.css');
  expect(sheet.match(/#[0-9a-f]{3,8}\b|rgba?\(\s*\d+/gi) ?? []).toEqual([]);
  expect(sheet).not.toMatch(/@tailwind|@layer|@apply|:root/);
  // A rule outside .pp would reach the public pages: they load this file too once someone has seen the dashboard
  const outside = sheet.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').replace(/@property[^{]*\{[^{}]*\}/g, '');
  const top: string[] = [];
  let depth = 0;
  for (const piece of outside.split(/(?<=[{}])/)) {
    if (piece.endsWith('{')) { const s = piece.slice(0, -1).trim(); if (!depth || (depth === 1 && top.at(-1)?.startsWith('@media'))) top.push(s); depth++; } else if (piece.endsWith('}')) depth--;
  }
  expect(depth).toBe(0);
  expect(top.filter((s) => !s.startsWith('@media') && s.split(/,(?![^(]*\))/).some((one) => !/^(\[data-keys\] )?(:where\()?\.pp\b/.test(one.trim())))).toEqual([]);
});
it('every variable in use has a value', () => {
  const sheet = css('ui.css'); const tokens = css('tokens.css');
  const set = new Set([...(sheet + tokens).matchAll(/(--[a-z0-9-]+)\s*:/gi), ...(sheet).matchAll(/@property (--[a-z0-9-]+)/g)].map((m) => m[1]));
  /** These are set by the parts themselves */
  const own = files.map((f) => text(UI, f)).join('');
  expect([...new Set([...sheet.matchAll(/var\((--[a-z0-9-]+)\)/gi)].map((m) => m[1]))].filter((v) => !set.has(v) && !own.includes(v))).toEqual([]);
});
