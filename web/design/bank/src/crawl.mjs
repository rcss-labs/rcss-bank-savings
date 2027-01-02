// Follows every link on every reachable screen, for both roles, and fails on a not-found page.
import { chromium } from 'playwright-core';
const url = new URL('../index.html', import.meta.url).href;
const b = await chromium.launch(), p = await b.newPage(), bad = [], errs = [];
p.on('pageerror', e => errs.push(String(e)));
for (const [user, start] of [['tamar', '#/parent'], ['yoav', '#/kid']]) {
  await p.goto(url + '#/sign-in'); await p.fill('#user', user); await p.fill('#pass', 'x'); await p.click('form button');
  const seen = new Set(), queue = [start];
  while (queue.length) {
    const h = queue.shift(); if (seen.has(h) || h === '#/sign-in') continue; seen.add(h);
    await p.goto(url + h); await p.waitForTimeout(30);
    const t = await p.textContent('h1');
    if (/not found/i.test(t)) bad.push(user + ' ' + h);
    for (const l of await p.$$eval('#app a[href^="#/"]', as => as.map(a => a.getAttribute('href')))) queue.push(l);
  }
  console.log(user, seen.size, 'pages');
}
console.log(bad.length ? 'NOT FOUND: ' + bad.join(', ') : 'no link leads to a not-found page', errs.length ? errs : 'no page errors');
await b.close();
