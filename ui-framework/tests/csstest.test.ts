// CSS guardrails. See docs/design_system.md.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../app', import.meta.url));
const files = (readdirSync(root, { recursive: true }) as string[]).map((f) => join(root, f));
const read = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const css = files.filter((f) => f.endsWith('.css'));
const tsx = files.filter((f) => f.endsWith('.tsx'));

/** "file:line  text" for every line that matches, so a failure says where to look. */
const offenders = (list: string[], pattern: RegExp) =>
  list.flatMap((f) =>
    read(f).split('\n').flatMap((line, i) => (pattern.test(line) ? [`${relative(root, f)}:${i + 1}  ${line.trim()}`] : [])),
  );

describe('css guardrails', () => {
  it('finds files to check', () => {
    expect(css.length).toBeGreaterThan(0);
    expect(tsx.length).toBeGreaterThan(0);
  });
  it('uses no px units (use rem or a token)', () => {
    expect(offenders(css, /(?<![\w-])-?\d*\.?\d+px\b/i)).toEqual([]);
  });
  it('keeps raw colours inside tokens.css', () => {
    expect(offenders(css.filter((f) => !f.endsWith('tokens.css')), /#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\(/i)).toEqual([]);
  });
  it('does not use !important', () => {
    expect(offenders(css, /!important/)).toEqual([]);
  });
  it('does not use inline styles in components', () => {
    expect(offenders(tsx, /\bstyle=\{/)).toEqual([]);
  });
  it('only references variables that exist', () => {
    const all = css.map(read).join('\n');
    const defined = new Set([...all.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    const missing = [...all.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]).filter((v) => !defined.has(v));
    expect(missing).toEqual([]);
  });
  it('keeps the brand palette', () => {
    const tokens = read(join(root, 'styles', 'tokens.css'));
    for (const pair of ['--color-primary: #14532D', '--color-accent: #D4A373', '--bg-canvas: #F5F7F6', '--text-primary: #292524']) {
      expect(tokens).toContain(pair);
    }
  });
});
