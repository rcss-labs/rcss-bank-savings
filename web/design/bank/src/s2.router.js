/* Router and actions */
// Screens that exist in the app and are not drawn in this mockup yet.
const SOON = [['/account', ['Account', 'החשבון שלי']], ['/parent/types', ['Plan types', 'סוגי תוכניות']], ['/parent/liability', ['Liability', 'התחייבויות']], ['/parent/people', ['People', 'אנשים']], ['/parent/rewards', ['Rewards', 'פרסים']],
  ['/parent/security', ['Security', 'אבטחה']], ['/parent/open', ['Open a plan', 'פתיחת תוכנית']], ['/parent/kid', ["A kid's page", 'עמוד של ילד']], ['/soon', ['This part', 'החלק הזה']]];
const notDrawn = name => ({ hero: slim(x('Not drawn yet', 'עוד לא צויר')),
  body: `<p class="lead muted" style="margin-block-end:24px">${x(`${name} exists in the app and keeps what it does today. Its new design is not part of this mockup yet.`, `${name}: המסך קיים באפליקציה וממשיך לעשות את מה שהוא עושה היום. העיצוב החדש שלו עוד לא חלק מהדגם הזה.`)}</p><div class="acts">${backHome()}<a href="#" data-act="back">${x('Go back', 'חזרה')}</a></div>` });
const more = () => ({ hero: slim(x('More', 'עוד')), body: `<ul class="plain narrow">${[['/parent/types', x('Plan types', 'סוגי תוכניות')], ['/parent/people', x('People', 'אנשים')], ['/parent/security', x('Security', 'אבטחה')], ['/account', x('Account', 'החשבון שלי')]].map(([h, t]) => `<li><a href="#${h}">${t}</a></li>`).join('')}</ul>` });
const ROUTES = [
  ['/sign-in', signIn], ['/parent', overview], ['/parent/more', more],
  ['/parent/plan/:p', id => plan(id) ? parentPlan(plan(id)) : notFound()], ['/parent/plan/:p/:f', flowPage], ['/parent/plan/:p/:f/:a', flowPage], ['/parent/plan/:p/:f/:a/:b', flowPage],
  ['/parent/request/:r', request], ['/parent/request/:r/:s', request],
  ['/kid', kidHome], ['/kid/rewards', kidRewards], ['/kid/plan/:p', id => plan(id)?.kid === 'yoav' ? kidPlan(plan(id)) : notFound()], ['/kid/plan/:p/:f', flowPage], ['/kid/plan/:p/:f/:a', flowPage],
];
const match = (pat, route) => { const a = pat.split('/'), b = route.split('/'), out = []; if (a.length !== b.length) return null;
  for (let i = 0; i < a.length; i++) { if (a[i][0] === ':') out.push(b[i]); else if (a[i] !== b[i]) return null; } return out; };
const VIEW = [
  ['General', [['/sign-in', 'Sign in'], ['/sign-in!expired', 'Sign in: signed out notice'], ['/sign-in!locked', 'Sign in: account locked'], ['/nowhere', 'Not found'], ['/parent!loading', 'Loading'], ['/parent!error', 'Could not load']]],
  ['Parent', [['/parent', 'Overview'], ['/parent/plan/2', 'Plan: active, with a goal'], ['/parent/plan/4', 'Plan: ended, ready to collect'], ['/parent/request/1', 'Approve a request'], ['/parent/request/1~decline:1', 'Dialog: decline a request']]],
  ['Parent: money actions', [['/parent/plan/2/deposit', 'Deposit: details'], ['/parent/plan/2/deposit/review', 'Deposit: review'], ['@parent:2:deposit', 'Deposit: done'],
    ['/parent/plan/1/withdraw', 'Early withdrawal: details'], ['/parent/plan/1/withdraw/review', 'Early withdrawal: review'], ['@parent:1:withdraw', 'Early withdrawal: done'], ['/parent/plan/2/withdraw', 'Early withdrawal: locked plan'],
    ['/parent/plan/4/payout', 'Payout: details'], ['/parent/plan/4/payout/review', 'Payout: review'], ['@parent:4:payout', 'Payout: done'],
    ['/parent/plan/4/rollover', 'Move to another plan: details'], ['/parent/plan/4/rollover/review', 'Move to another plan: review'], ['@parent:4:rollover', 'Move to another plan: done'],
    ['/parent/plan/2/bonus', 'Bonus: details'], ['/parent/plan/2/bonus/review', 'Bonus: review'], ['@parent:2:bonus', 'Bonus: done'],
    ['/parent/plan/2/reverse/201', 'Reverse an entry: details'], ['/parent/plan/2/reverse/201/review', 'Reverse an entry: review'], ['@parent:2:reverse:201', 'Reverse an entry: done']]],
  ['Kid', [['/kid', 'My savings'], ['/kid/plan/2', 'Plan'], ['/kid/plan/4', 'Plan: ended'], ['/kid/rewards', 'Rewards'], ['/kid/plan/2/ask', 'Ask to deposit: details'], ['/kid/plan/2/ask/review', 'Ask to deposit: review'], ['@kid:2:ask', 'Ask to deposit: sent']]],
];
const jump = document.getElementById('jump');
jump.innerHTML = VIEW.map(([g, items]) => `<optgroup label="${g}">${items.map(([h, t]) => `<option value="${h}">${t}</option>`).join('')}</optgroup>`).join('');
const jumpValues = VIEW.flatMap(g => g[1].map(i => i[0]));
function syncJump() { const raw = location.hash.slice(1) || '/sign-in';
  jump.value = jumpValues.includes(raw) ? raw : jumpValues.filter(h => h[0] === '/' && !/[~!]/.test(h) && S.route.startsWith(h)).sort((a, b) => b.length - a.length)[0] || '/sign-in'; }

function render(focus) {
  const raw = location.hash.slice(1) || '/sign-in', [rs, dl] = raw.split('~'), [route, st] = rs.split('!'), seg = route.split('/');
  if (route !== S.route) { S.err = {}; S.vals = {}; }
  S.st = st || '';
  if (seg[1] === 'parent' || seg[1] === 'kid') S.role = seg[1];
  let view;
  for (const [pat, fn] of ROUTES) { const m = match(pat, route); if (m) { view = fn(...m); break; } }
  if (typeof view === 'string') return void (location.hash = view);
  const soon = SOON.find(([h]) => route === h || route.startsWith(h + '/'));
  view ||= soon ? notDrawn(x(...soon[1])) : notFound();
  if (st === 'loading') view = loadingView();
  if (st === 'error') view = errorView();
  const changed = route !== S.route; S.route = route;
  document.documentElement.lang = S.lang; document.documentElement.dir = x('ltr', 'rtl');
  document.getElementById('app').innerHTML = shell(route, view);
  syncJump(); drawCharts();
  if (focus) { (document.querySelector('[role=alert][tabindex]') || document.querySelector('.flash') || document.querySelector('h1'))?.focus(); if (changed) scrollTo(0, 0); }
  if (dl) { const [k, ...a] = dl.split(':'); openDlg(k, a.join(':'), !!S.dlg); if (!dlgEl.open) history.replaceState(null, '', '#' + rs); } else if (dlgEl.open) dlgEl.close();
}
const go = h => { if (location.hash.slice(1) === h) render(true); else location.hash = h; };
const failNext = () => { const f = document.getElementById('fail'); if (!f.checked) return false; f.checked = false; S.err = { save: 1 }; render(true); return true; };

addEventListener('hashchange', () => render(true));
addEventListener('resize', drawCharts);
document.getElementById('reset').onclick = () => { history.replaceState(null, '', location.pathname + location.search + '#/sign-in'); location.reload(); };
// "@role:plan:flow[:entry]" fills the form with a sample and records it, to show the receipt.
jump.onchange = e => { const v = e.target.value; if (v[0] !== '@') return go(v);
  const [role, pid, key, arg = ''] = v.slice(1).split(':'), p = plan(pid), Fl = FLOWS[key], base = `/${role}/plan/${pid}/${key}${arg ? '/' + arg : ''}`;
  S.role = role;
  if ((Fl.arg && !Fl.ctx(p, arg)) || Fl.can(p, arg)) return go(base);
  S.flow = { key, plan: p.id, arg, f: Fl.sample(p, arg) }; saveFlow(); };
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, v = el.dataset.v;
  if (el.tagName === 'A') ev.preventDefault();
  if (act === 'lang') { S.lang = v; render(false); document.querySelector(`.lang [data-v=${v}]`).focus(); }
  if (act === 'back') history.back();
  if (act === 'retry') go(S.route);
  if (act === 'goto') document.getElementById(v).focus();
  if (act === 'whole') { const i = document.getElementById('amt'); i.value = v; i.focus(); }
  if (act === 'dlg') { const [k, ...a] = v.split(':'); if (!DLG[k]) return go('/soon'); openDlg(k, a.join(':')); history.replaceState(null, '', `#${S.route}~${v}`); syncJump(); }
  if (act === 'dlg-close') dlgEl.close();
  if (act === 'cancel') { requests = requests.filter(r => r.id !== +v); render(true); }
  if (act === 'save' && !failNext()) saveFlow();
  if (act === 'approve' && !failNext()) { const r = requests.find(q => q.id === +v), p = plan(r.plan), from = bal(p), e = dep(TODAY, r.amt, r.src, TAMAR, r.note);
    e.uid = ++UID; p.ev.push(e); ledger(p); requests = requests.filter(q => q !== r);
    S.receipt = { req: r.id, r, from, id: p.entries.find(q => q.uid === e.uid).id }; go(`/parent/request/${r.id}/done`); }
});
document.addEventListener('submit', ev => {
  ev.preventDefault();
  const form = ev.target.dataset.form, d = Object.fromEntries(new FormData(ev.target)), e = {};
  if (form === 'signin') {
    if (!d.user.trim()) e.user = x('Enter your username', 'צריך להקליד שם משתמש');
    if (!d.pass) e.pass = x('Enter your password', 'צריך להקליד סיסמה');
    else if (d.pass === 'wrong') e.form = x('The username or password is not right. Check both and try again.', 'שם המשתמש או הסיסמה לא נכונים. כדאי לבדוק את שניהם ולנסות שוב.');
    S.err = e; S.user = d.user;
    if (Object.keys(e).length) { render(false); (document.querySelector('[aria-invalid]') || document.getElementById('user')).focus(); }
    else go(d.user.trim().toLowerCase() === 'yoav' ? '/kid' : '/parent');
  }
  if (form === 'flow') { const { key, plan: pid, arg } = S.flow, [err, f] = FLOWS[key].check(plan(pid), d, arg);
    S.flow.f = f; S.err = err;
    if (Object.keys(err).length) render(true); else go(`${S.route.replace(/\/edit$/, '')}/review`); }
  if (form === 'decline') { requests = requests.filter(r => r.id !== +ev.target.dataset.v); S.flash = x('The request is declined. Nothing was recorded.', 'הבקשה נדחתה. דבר לא נרשם.'); dlgEl.close(); go('/parent'); }
});
render(false);
