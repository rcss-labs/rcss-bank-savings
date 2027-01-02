import { chromium } from 'playwright-core';
const url = new URL('../index.html', import.meta.url).href;
const out = '/tmp/bank-mockup/';
const only = process.argv[2];
const b = await chromium.launch();
const problems = [];
// In-page audit: horizontal overflow and WCAG contrast of every visible text node.
const audit = () => {
  const lum = c => { const [r, g, bl] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * bl; };
  const parse = s => (s.match(/[\d.]+/g) || []).map(Number);
  const bgOf = el => { for (; el; el = el.parentElement) { const c = parse(getComputedStyle(el).backgroundColor); if (c.length === 3 || c[3] === 1) return c; } return [255, 255, 255]; };
  const bad = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let nd; (nd = w.nextNode());) {
    const el = nd.parentElement; if (!nd.textContent.trim() || !el.getClientRects().length || el.closest('svg,script,style,option')) continue;
    const cs = getComputedStyle(el), fg = parse(cs.color), bg = bgOf(el), a = lum(fg), c = lum(bg), ratio = (Math.max(a, c) + .05) / (Math.min(a, c) + .05);
    const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (big ? 3 : 4.5)) bad.add(`${ratio.toFixed(2)} ${cs.color} on rgb(${bg}) "${nd.textContent.trim().slice(0, 30)}"`);
  }
  const de = document.documentElement;
  const wide = [...document.querySelectorAll('#app *, #dlg *')].filter(e => e.getBoundingClientRect().right > de.clientWidth + 1 || e.getBoundingClientRect().left < -1).slice(0, 3).map(e => e.className || e.tagName);
  return { overflow: de.scrollWidth > de.clientWidth, wide, contrast: [...bad] };
};
async function shot(name, lang, w, hash, steps) {
  if (only && !name.includes(only)) return;
  const p = await b.newPage({ viewport: { width: w, height: w < 500 ? 844 : 900 }, reducedMotion: 'reduce' });
  p.on('console', m => m.type() === 'error' && problems.push(`${name}: console ${m.text()}`));
  p.on('pageerror', e => problems.push(`${name}: pageerror ${e.message}`));
  p.on('request', r => /^(file|data):/.test(r.url()) || problems.push(`${name}: external request ${r.url()}`));
  await p.goto(`${url}?lang=${lang}#${hash}`);
  if (steps) await steps(p);
  await p.waitForTimeout(150);
  const a = await p.evaluate(audit);
  if (a.overflow || a.wide.length) problems.push(`${name}: horizontal overflow ${a.wide}`);
  a.contrast.forEach(c => problems.push(`${name}: contrast ${c}`));
  await p.setViewportSize({ width: w, height: await p.evaluate(() => document.documentElement.scrollHeight) });
  await p.screenshot({ path: `${out}${name}-${lang}-${w}.png` });
  await p.close();
}
const fill = async (p, amt, src) => { await p.fill('#amt', amt); if (src) await p.check(`input[value=${src}]`); await p.fill('#note', 'Chores this week'); await p.click('form button'); };
const J = v => p => p.selectOption('#jump', v);
const screens = [
  ['01-sign-in', '/sign-in'],
  ['02-sign-in-error', '/sign-in', async p => { await p.fill('#user', 'tamar'); await p.fill('#pass', 'wrong'); await p.click('form button'); }],
  ['03-parent-overview', '/parent'],
  ['04-parent-plan', '/parent/plan/2'],
  ['05-deposit-1-empty', '/parent/plan/2/deposit'],
  ['06-deposit-1-errors', '/parent/plan/2/deposit', async p => { await p.fill('#amt', '120'); await p.click('form button'); }],
  ['07-deposit-2-review', '/parent/plan/2/deposit', p => fill(p, '40', 'pocket')],
  ['08-deposit-2-save-failed', '/parent/plan/2/deposit', async p => { await fill(p, '40', 'pocket'); await p.check('#fail'); await p.click('[data-act=save]'); }],
  ['09-deposit-3-done', '/parent/plan/2/deposit', async p => { await fill(p, '40', 'pocket'); await p.click('[data-act=save]'); }],
  ['10-plan-after-deposit', '/parent/plan/2/deposit', async p => { await fill(p, '40', 'pocket'); await p.click('[data-act=save]'); await p.click('.acts a.btn'); }],
  ['11-request', '/parent/request/1'],
  ['12-request-decline-dialog', '/parent/request/1~decline:1'],
  ['13-request-approved', '/parent/request/1', p => p.click('[data-act=approve]')],
  ['14-kid-home', '/kid'],
  ['15-kid-plan', '/kid/plan/2'],
  ['16-kid-rewards', '/kid/rewards'],
  ['17-parent-plan-matured', '/parent/plan/4'],
  ['20-withdraw-1', '/parent/plan/1/withdraw'],
  ['21-withdraw-2-review', '/parent/plan/1/withdraw/review'],
  ['22-withdraw-3-done', '/parent', J('@parent:1:withdraw')],
  ['23-withdraw-locked', '/parent/plan/2/withdraw'],
  ['24-payout-1', '/parent/plan/4/payout'],
  ['25-payout-2-review', '/parent/plan/4/payout/review'],
  ['26-payout-3-done', '/parent', J('@parent:4:payout')],
  ['27-plan-closed', '/parent', async p => { await p.selectOption('#jump', '@parent:4:payout'); await p.click('.acts a.btn'); }],
  ['28-rollover-1', '/parent/plan/4/rollover'],
  ['29-rollover-1-errors', '/parent/plan/4/rollover', async p => { await p.check('input[name=to][value="2"]'); await p.click('form button'); }],
  ['30-rollover-2-review', '/parent/plan/4/rollover/review'],
  ['31-rollover-3-done', '/parent', J('@parent:4:rollover')],
  ['32-bonus-1', '/parent/plan/2/bonus'],
  ['33-bonus-2-review', '/parent/plan/2/bonus/review'],
  ['34-bonus-3-done', '/parent', J('@parent:2:bonus')],
  ['35-reverse-1', '/parent/plan/2/reverse/201'],
  ['36-reverse-2-review', '/parent/plan/2/reverse/201/review'],
  ['37-reverse-3-done', '/parent', J('@parent:2:reverse:201')],
  ['40-ask-1', '/kid/plan/2/ask'],
  ['41-ask-1-errors', '/kid/plan/2/ask', async p => { await p.fill('#amt', '80'); await p.click('form button'); }],
  ['42-ask-2-review', '/kid/plan/2/ask/review'],
  ['43-ask-3-sent', '/kid', J('@kid:2:ask')],
  ['50-not-drawn', '/parent/people'],
  ['51-not-found', '/nowhere'],
  ['52-loading', '/parent!loading'],
  ['53-load-error', '/parent!error'],
  ['54-sign-in-expired', '/sign-in!expired'],
  ['55-sign-in-locked', '/sign-in!locked'],
  ['56-review-save-failed', '/parent/plan/1/withdraw/review', async p => { await p.check('#fail'); await p.click('[data-act=save]'); }],
];
for (const [name, hash, steps] of screens) for (const w of [390, 1440]) for (const lang of ['en', 'he']) await shot(name, lang, w, hash, steps);
await b.close();
console.log(problems.length ? problems.join('\n') : 'NO PROBLEMS: no console errors, no external requests, no horizontal overflow, contrast AA on every text node');
