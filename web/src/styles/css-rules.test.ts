import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emblemVars } from '../art/emblems';
import { EMBLEMS } from '../art/names';

// Read from disk: vitest blanks CSS (even with ?raw) unless css processing is switched on, which would
// change how every other test sees styles.
const webRoot = `${import.meta.dirname}/../../`;

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

const entries = globSync('src/**/*.css', { cwd: webRoot })
  .sort()
  .map((relative) => ({
    path: `/${relative}`,
    css: stripComments(readFileSync(`${webRoot}${relative}`, 'utf8')),
  }));

describe('stylesheets', () => {
  it('finds the design tokens and the shared stylesheets', () => {
    const paths = entries.map((entry) => entry.path);
    expect(paths).toContain('/src/styles/tokens.css');
    expect(paths).toContain('/src/styles/base.css');
    expect(paths).toContain('/src/styles/fonts.css');
  });

  it('tokens.css carries every token of the approved design', () => {
    const direction = readFileSync(`${webRoot}design/bank/DIRECTION.md`, 'utf8');
    const table = direction.split('## Tokens')[1]?.split('Plan colour families')[0] ?? '';
    const tokens = readFileSync(`${webRoot}src/styles/tokens.css`, 'utf8').replace(/\s*\/\s*/g, '/');
    const quoted = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '');
    const pairs = table.split('\n').flatMap((line) => {
      const [, name = '', value = ''] = line.split('|');
      return quoted(name).map((token, index) => `${token}: ${quoted(value)[index]};`);
    });
    expect(pairs.length).toBeGreaterThan(15);
    expect(pairs.filter((pair) => !tokens.includes(pair.replace(/\/\./g, '/0.')))).toEqual([]);
  });

  it('declares no Hebrew letters for the Latin families, so Hebrew always comes from Rubik', () => {
    const fonts = entries.find((entry) => entry.path === '/src/styles/fonts.css')?.css ?? '';
    const faces = [...fonts.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => match[1] ?? '');
    const withHebrew = faces.filter((face) => /U\+05[9A-F]/i.test(face));
    expect(withHebrew).toHaveLength(1);
    expect(withHebrew[0]).toContain('Rubik Variable');
    const tokens = entries.find((entry) => entry.path === '/src/styles/tokens.css')?.css ?? '';
    const hebrew = tokens.match(/:root:lang\(he\)\s*\{([^}]*)\}/)?.[1] ?? '';
    for (const name of ['--disp', '--text']) {
      expect(hebrew).toMatch(new RegExp(`${name}:\\s*"Rubik Variable"`));
    }
  });

  it('tokens.css carries no legacy alias', () => {
    const raw = readFileSync(`${webRoot}src/styles/tokens.css`, 'utf8');
    expect(raw).not.toMatch(/legacy-aliases/);
    expect(raw).not.toMatch(
      /--(color-surface-raised|color-surface-sunken|color-border|weight-bold|radius-full|elev-2|text-display|font-features-figures):/,
    );
  });

  // Rubik's tabular set also widens the brackets, so Hebrew text keeps proportional figures.
  it('turns tabular figures off for Hebrew text and keeps them on amounts', () => {
    const base = entries.find((entry) => entry.path === '/src/styles/base.css')?.css ?? '';
    const hebrew = base.match(/:root:lang\(he\) body,[^{]*\{([^}]*)\}/)?.[1] ?? '';
    expect(hebrew).toMatch(/font-variant-numeric:\s*lining-nums\s*;/);
    const money = entries.find((entry) => entry.path === '/src/ui/Money/Money.module.css')?.css ?? '';
    expect(money.match(/\.amount\s*\{([^}]*)\}/)?.[1]).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });

  it('pads both inline sides of the money input so the currency sign never overlaps', () => {
    const css = entries.find((entry) => entry.path === '/src/ui/MoneyInput/MoneyInput.module.css')?.css ?? '';
    expect(css).toMatch(/padding-inline:\s*var\(--space-8\)\s*;/);
  });

  it('Money forces an amount left to right so direction marks cannot reorder it', () => {
    const css = entries.find((entry) => entry.path === '/src/ui/Money/Money.module.css')?.css ?? '';
    const amountBody = css.match(/\.amount\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(amountBody).toMatch(/unicode-bidi:\s*isolate-override/);
    expect(amountBody).toMatch(/direction:\s*ltr/);
  });

  it('no stylesheet uses left or right', () => {
    const offenders: string[] = [];
    for (const { path, css } of entries) {
      if (path.startsWith('/src/charts/')) continue;
      for (const match of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)/gi)) {
        const property = match[1] ?? '';
        const value = (match[2] ?? '').replace(/url\([^)]*\)/g, '');
        const physicalProperty = /(^|-)(left|right)(-|$)/.test(property);
        const physicalValue = /(^|[\s,(])(left|right)([\s,)]|$)/.test(value);
        if (physicalProperty || physicalValue) offenders.push(`${path}: ${property}: ${value.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('every :hover rule is inside @media (hover: hover)', () => {
    const offenders: string[] = [];
    for (const { path, css } of entries) {
      const open: string[] = [];
      let prelude = '';
      for (const char of css) {
        if (char === '{') {
          const text = prelude.trim();
          open.push(text.startsWith('@') ? text : '');
          if (
            !text.startsWith('@') &&
            text.includes(':hover') &&
            !open.some((rule) => /\(hover:\s*hover\)/.test(rule))
          ) {
            offenders.push(`${path}: ${text}`);
          }
          prelude = '';
        } else if (char === '}') {
          open.pop();
          prelude = '';
        } else if (char === ';') {
          prelude = '';
        } else {
          prelude += char;
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no stylesheet loads a remote URL', () => {
    const offenders = entries
      .filter(({ css }) => /(https?:)?\/\/[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(css))
      .map((entry) => entry.path);
    expect(offenders).toEqual([]);
  });

  it('interactive controls declare a minimum block size of 44px', () => {
    const tokens = entries.find((entry) => entry.path === '/src/styles/tokens.css');
    expect(tokens?.css).toMatch(/--target-min:\s*44px/);
    const interactive = entries.filter(({ path }) =>
      /\/(Button|TextInput|TextArea|Select|DateInput|MoneyInput|PercentInput|PasswordInput|Checkbox|RadioGroup)\.module\.css$|nav/i.test(
        path,
      ),
    );
    expect(interactive.length).toBeGreaterThanOrEqual(5);
    const missing = interactive.filter(({ css }) => !/min-block-size:\s*var\(--target-min\)/.test(css));
    expect(missing.map((entry) => entry.path)).toEqual([]);
  });

  it('gives every savings stamp in tokens.css the colours its drawing uses', () => {
    const tokens = entries.find((entry) => entry.path === '/src/styles/tokens.css')?.css ?? '';
    const offenders = EMBLEMS.flatMap((emblem) => {
      const rule = tokens.match(
        new RegExp(`(?:^|\\})[^{}]*\\[data-emblem="${emblem}"\\][^{}]*\\{([^}]*)\\}`),
      )?.[1];
      if (rule === undefined) return [`${emblem}: no rule`];
      const expected = emblemVars(emblem) as Record<string, string>;
      return ['deep', 'mid', 'pale'].flatMap((part) => {
        const ref = rule.match(new RegExp(`--plan-${part}:\\s*var\\((--[a-z]+-${part})\\)`))?.[1];
        const value = ref ? tokens.match(new RegExp(`${ref}:\\s*([^;]+);`))?.[1]?.trim() : undefined;
        return value === expected[`--plan-${part}`] ? [] : [`${emblem} ${part}: ${value}`];
      });
    });
    expect(offenders).toEqual([]);
  });

  it('every custom property a stylesheet uses is defined in tokens.css', () => {
    const tokens = entries.find((entry) => entry.path === '/src/styles/tokens.css')?.css ?? '';
    const defined = (css: string) =>
      new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((match) => match[1]));
    const fromTokens = defined(tokens);
    const offenders: string[] = [];
    for (const { path, css } of entries) {
      const own = defined(css);
      const used = new Set([...css.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)].map((match) => match[1]));
      for (const name of used) {
        if (!fromTokens.has(name) && !own.has(name)) offenders.push(`${path}: ${name}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
