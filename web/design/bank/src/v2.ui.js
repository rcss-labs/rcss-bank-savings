const P = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', chart: '<path d="M4 20h16M7 20v-6M12 20V6M17 20v-9"/>',
  star: '<path d="M12 4l2.5 5.2 5.5.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.5-.8z"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>', alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.1"/>',
  sprout: '<path d="M12 20v-9M12 13c-4 0-6-2-6-6 4 0 6 2 6 6zM12 11c0-3 2-5 6-5 0 3-2 5-6 5z"/>',
  coins: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  flag: '<path d="M6 21V4M6 5h11l-2 4 2 4H6"/>',
};
const icon = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[k]}</svg>`;

/* Plan identity: a colour family and a drawn emblem, shown as a perforated savings stamp.
   The four mid tones pass the dataviz validator against each other on white. */
const FAM = {
  sprout: { deep: '#0b5a63', mid: '#0a9aa6', pale: '#dcf2f3' },
  bike: { deep: '#1f3a8a', mid: '#3b5fc4', pale: '#e0e7fa' },
  pocket: { deep: '#8c2a3d', mid: '#d4546a', pale: '#fbe3e7' },
  camp: { deep: '#6f4a00', mid: '#b47a00', pale: '#fbeecb' },
};
// Each emblem is drawn on a 48 x 48 field in paper white, the family's pale tone and its deep tone.
const EMBLEM = {
  bike: f => `<g fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 31l7-14h12l5 14M19 17l8 14H12M31 17l-4 14" stroke="${f.pale}"/><g stroke="#fff"><circle cx="12" cy="31" r="8.5"/><circle cx="36" cy="31" r="8.5"/><path d="M15 17h7M29 11h5l2 6"/></g></g><circle cx="27" cy="31" r="2.6" fill="${f.deep}"/>`,
  camp: f => `<circle cx="35" cy="13" r="7" fill="${f.pale}"/><path d="M5 40L24 9l19 31z" fill="#fff"/><path d="M24 9l-7 31h14z" fill="${f.deep}"/><path d="M24 23l-4.5 17h9z" fill="${f.pale}"/><path d="M3 40h42" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
  pocket: f => `<g stroke="${f.deep}" stroke-width="1.5"><ellipse cx="18" cy="37" rx="12" ry="4.5" fill="${f.pale}"/><ellipse cx="18" cy="32" rx="12" ry="4.5" fill="#fff"/><ellipse cx="18" cy="27" rx="12" ry="4.5" fill="${f.pale}"/><ellipse cx="18" cy="22" rx="12" ry="4.5" fill="#fff"/><circle cx="34" cy="17" r="10" fill="#fff"/><circle cx="34" cy="17" r="6" fill="${f.pale}"/></g>`,
  sprout: f => `<path d="M24 41V20" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M24 26C13 26 9 19 9 11c10 0 15 6 15 15z" fill="#fff"/><path d="M24 21c0-8 5-13 14-13 0 9-5 13-14 13z" fill="${f.pale}"/><path d="M9 41c2-5 8-7 15-7s13 2 15 7z" fill="${f.deep}"/>`,
};
let stampSeq = 0;
function stamp(kind, size = 44, style = '') {
  const f = FAM[kind], id = 'stamp' + stampSeq++, W = 60, H = 72, holes = [];
  for (let px = 6; px <= W - 6; px += 8) holes.push([px, 0], [px, H]);
  for (let py = 4; py <= H - 4; py += 8) holes.push([0, py], [W, py]);
  return `<svg class="stamp" width="${size}" height="${size * H / W}" viewBox="0 0 ${W} ${H}" aria-hidden="true"${style ? ` style="${style}"` : ''}><mask id="${id}"><rect width="${W}" height="${H}" fill="#fff"/>${holes.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.6"/>`).join('')}</mask>
    <g mask="url(#${id})"><rect width="${W}" height="${H}" fill="#fff"/><rect x="5" y="5" width="${W - 10}" height="${H - 10}" fill="${f.mid}"/><rect x="7.5" y="7.5" width="${W - 15}" height="${H - 15}" fill="none" stroke="#fff" stroke-opacity=".5"/><g transform="translate(6 12)">${EMBLEM[kind](f)}</g></g></svg>`;
}
const mono = (k, size = 40) => `<span class="mono" style="width:${size}px;height:${size}px;font-size:${Math.round(size * .5)}px" aria-hidden="true">${n(kids[k].name)[0]}</span>`;
function spark(p, w = 96, h = 30) {
  const v = p.entries.map(e => e.bal), max = Math.max(...v), min = Math.min(0, ...v), X = i => 3 + i / (v.length - 1) * (w - 6), Y = q => h - 4 - (q - min) / (max - min || 1) * (h - 8);
  return `<svg class="hide-s" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="direction:ltr" role="img" aria-label="${x('Balance trend', 'מגמת היתרה')}"><path d="${v.map((q, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(q).toFixed(1)}`).join('')}" fill="none" stroke="${FAM[p.kind].mid}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(v.length - 1)}" cy="${Y(v.at(-1))}" r="3" fill="${FAM[p.kind].mid}"/></svg>`;
}
// A goal or a monthly target as ten steps; the step in progress fills part of the way.
const track = (f, label) => `<div class="track" role="img" aria-label="${label}">${Array.from({ length: 10 }, (_, i) => `<i><b style="width:${Math.round(Math.max(0, Math.min(1, f * 10 - i)) * 100)}%"></b></i>`).join('')}</div>`;
const tone = p => `--pale:${FAM[p.kind].pale};--deep:${FAM[p.kind].deep}`;

const kv = rows => `<dl class="kv">${rows.filter(Boolean).map(([k, v, tot]) => `<div${tot ? ' class="tot"' : ''}><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const panel = (title, body, { extra = '' } = {}) => `<section class="sec"><div class="sec-h"><h2>${title}</h2>${extra}</div>${body}</section>`;
const crumbs = items => `<nav class="crumbs soft" aria-label="${x('Breadcrumb', 'נתיב')}">${items.map(([href, label]) => `<a href="#${href}">${label}</a>`).join('<span aria-hidden="true">/</span>')}</nav>`;
const hero = (inner, cls = '', style = '') => `<div class="hero ${cls}"${style ? ` style="${style}"` : ''}><div class="hero-in">${inner}</div></div>`;
const statusTag = p => p.status === 'matured' ? `<span class="tag warn">${x('Ready to collect', 'מוכנה לפדיון')}</span>` : '';
const rateText = p => p.rate2 ? x(`${pct(p.rate)} a year until ${date(p.rateUntil)}, then ${pct(p.rate2)}`, `${pct(p.rate)} בשנה עד ${date(p.rateUntil)}, ואחר כך ${pct(p.rate2)}`) : x(`${pct(p.rate)} a year`, `${pct(p.rate)} בשנה`);
const goalBlock = p => { const done = Math.min(100, Math.round(bal(p) / p.goal * 100)); return `${track(bal(p) / p.goal, x(`${done}% of the goal`, `${done}% מהיעד`))}<p class="small soft">${x(`${pct(done)} of the ${money(p.goal)} goal, ${money(p.goal - bal(p))} to go`, `${pct(done)} מהיעד של ${money(p.goal)}, נותרו ${money(p.goal - bal(p))}`)}</p>`; };
const home = () => S.role === 'kid' ? '/kid' : '/parent';

/* Shell */
function shell(route, view) {
  const kid = S.role === 'kid', signedIn = route !== '/sign-in';
  const nav = kid
    ? [['/kid', x('My savings', 'החיסכון שלי'), 'home'], ['/kid/rewards', x('Rewards', 'פרסים'), 'star'], ['/x/account', x('Account', 'החשבון שלי'), 'user', 1]]
    : [['/parent', x('Overview', 'סקירה'), 'home'], ['/x/types', x('Plan types', 'סוגי תוכניות')], ['/x/liability', x('Liability', 'התחייבויות'), 'chart'],
       ['/x/people', x('People', 'אנשים')], ['/x/rewards', x('Rewards', 'פרסים'), 'star'], ['/x/security', x('Security', 'אבטחה')], ['/x/more', x('More', 'עוד'), 'menu', 1]];
  const on = h => route === h || (h === '/parent' && route.startsWith('/parent/')) || (h === '/kid' && route.startsWith('/kid/plan'));
  const a = ([h, label, ic], tab) => `<a href="#${h}"${on(h) ? ' aria-current="page"' : ''}>${tab ? icon(ic) : ''}${label}</a>`;
  return `<header class="top"><div class="top-in">
    <a class="brand" href="#${signedIn ? home() : '/sign-in'}">${x('Family Bank', 'הבנק המשפחתי')}</a>
    ${signedIn ? `<nav class="nav" aria-label="${x('Main', 'ראשי')}">${nav.filter(i => !i[3]).map(i => a(i)).join('')}</nav>` : ''}
    <div class="top-end">
      <div class="lang" role="group" aria-label="${x('Language', 'שפה')}">${[['en', 'English'], ['he', 'עברית']].map(([l, t]) => `<button type="button" data-act="lang" data-v="${l}" lang="${l}" aria-pressed="${S.lang === l}">${t}</button>`).join('')}</div>
      ${signedIn ? `<a class="who" href="#/x/account">${kid ? n(kids.yoav.name) : n(TAMAR)}</a><a href="#/sign-in">${x('Sign out', 'יציאה')}</a>` : ''}
    </div></div></header>
  <main class="${signedIn ? (kid ? 'kid' : '') : 'signin'}">${view.full || `${view.hero}<div class="page">${view.body}</div>`}</main>
  ${signedIn ? `<nav class="tabs" aria-label="${x('Main', 'ראשי')}">${nav.filter(i => i[2]).map(i => a(i, 1)).join('')}</nav>` : ''}`;
}

/* Statement: grouped by month with what came in, and a footer that proves the balance */
function statement(p, parent) {
  const cols = parent ? 6 : 5, list = [...p.entries].reverse();
  let rows = '', month = '';
  list.forEach(e => {
    if (e.date.slice(0, 7) !== month) {
      month = e.date.slice(0, 7);
      const live = p.entries.filter(q => q.date.slice(0, 7) === month && !q.reversed && q.kind !== 'reversal'), inn = live.reduce((s, q) => s + q.amt, 0);
      rows += `<tr class="mon"><th colspan="${cols - 1}" scope="rowgroup">${monthYear(e.date)}</th><td class="num muted small">${x(`${money(inn)} in`, `נכנסו ${money(inn)}`)}</td></tr>`;
    }
    const what = e.kind === 'deposit' ? `${x('Deposit', 'הפקדה')}, ${srcName(e.src).toLowerCase()}`
      : e.kind === 'interest' ? x(`Interest for ${monthName(e.date)}`, `ריבית לחודש ${monthName(e.date)}`)
      : e.kind === 'bonus' ? x('Bonus', 'בונוס') : x('Reversal of a deposit', 'ביטול הפקדה');
    const by = parent && e.by ? x(`Recorded by ${n(e.by)}`, `נרשם על ידי ${n(e.by)}`) : '';
    const sub = [e.note && n(e.note), by].filter(Boolean).join('. ');
    rows += `<tr${e.reversed || e.kind === 'reversal' ? ' class="dim"' : ''}><td class="c-date">${date(e.date)}</td>
      <td class="c-desc">${what}${e.reversed ? ` <span class="tag">${x('Reversed', 'בוטלה')}</span>` : ''}${sub ? `<span class="row-sub">${sub}</span>` : ''}</td>
      <td class="c-in num">${e.amt > 0 ? money(e.amt) : ''}</td><td class="c-out num">${e.amt < 0 ? money(e.amt) : ''}</td>
      <td class="c-bal num" data-l="${x('Balance', 'יתרה')}">${money(e.bal)}</td>
      ${parent ? `<td class="c-act">${(e.kind === 'deposit' || e.kind === 'bonus') && !e.reversed ? `<a href="#/x/reverse" aria-label="${x('Reverse the entry of', 'ביטול הרשומה מתאריך')} ${e.date}">${x('Reverse', 'ביטול')}</a>` : ''}</td>` : ''}</tr>`;
  });
  const foot = (label, v, tot) => `<tr${tot ? ' class="tot"' : ''}><th scope="row" colspan="4" class="num">${label}</th><td class="num">${money(v)}</td>${parent ? '<td></td>' : ''}</tr>`;
  return panel(x('Statement', 'דף תנועות'), `<table class="st"><thead><tr><th>${x('Date', 'תאריך')}</th><th>${x('Description', 'פירוט')}</th><th class="num">${x('Money in', 'זכות')}</th><th class="num">${x('Money out', 'חובה')}</th><th class="num">${x('Balance', 'יתרה')}</th>${parent ? `<th class="c-act">${x('Action', 'פעולה')}</th>` : ''}</tr></thead>
    <tbody>${rows}</tbody><tfoot>${foot(x('Deposits', 'הפקדות'), sumKind(p, 'deposit'))}${foot(x('Interest earned', 'ריבית שהצטברה'), sumKind(p, 'interest'))}${sumKind(p, 'bonus') ? foot(x('Bonuses', 'בונוסים'), sumKind(p, 'bonus')) : ''}${foot(x('Balance', 'יתרה'), bal(p), 1)}</tfoot></table>`,
    { extra: `<span class="small muted">${x(`${p.entries.length} entries, newest first`, `${p.entries.length} רשומות, מהחדשה לישנה`)}</span>` });
}

/* Screens */
function signIn() {
  const e = S.err;
  const field = (id, label, type) => `<div class="field"><label for="${id}">${label}</label>
    <input id="${id}" name="${id}" type="${type}" dir="ltr" value="${type === 'text' ? (S.user || '').replace(/["<&]/g, '') : ''}" autocomplete="${type === 'password' ? 'current-password' : 'username'}" ${e[id] ? `aria-invalid="true" aria-describedby="${id}-e"` : ''}>
    ${e[id] ? `<p class="err" id="${id}-e">${icon('alert')}${e[id]}</p>` : ''}</div>`;
  return { full: `<div class="si-art"><p class="si-line">${x('The savings bank our family runs at home', 'בנק החיסכון שהמשפחה מנהלת בבית')}</p>
      <p class="soft" style="max-width:34em">${x('Parents open plans, record deposits and approve requests. Kids see their balance, what it earned and how close their goal is.', 'ההורים פותחים תוכניות, רושמים הפקדות ומאשרים בקשות. הילדים רואים את היתרה, כמה היא הרוויחה וכמה נשאר עד היעד.')}</p>
      <div class="si-album">${Object.keys(FAM).map(k => stamp(k, 84)).join('')}</div></div>
    <div class="si-form"><div><h1 tabindex="-1" style="margin-block-end:24px">${x('Sign in', 'כניסה')}</h1>
      ${e.form ? `<div class="alert" role="alert">${e.form}</div>` : ''}
      <form data-form="signin" novalidate>${field('user', x('Username', 'שם משתמש'), 'text')}${field('pass', x('Password', 'סיסמה'), 'password')}
        <button class="btn" style="width:100%">${x('Sign in', 'כניסה')}</button></form>
      <p class="small muted" style="margin-block:16px 32px">${x('Forgot your password? Ask a parent to reset it', 'שכחת את הסיסמה? אפשר לבקש מהורה לאפס אותה')}</p>
      <p class="note small" lang="en" dir="ltr">Mockup: sign in as <b>tamar</b> (parent) or <b>yoav</b> (kid) with any password. The password <b>wrong</b> shows the error.</p></div></div>` };
}

function overview() {
  const todo = [];
  requests.forEach(r => todo.push([stamp(plan(r.plan).kind, 40), x(`${n(kids[r.kid].name)} asks to deposit into ${n(plan(r.plan).name)}`, `${n(kids[r.kid].name)} ${kids[r.kid].asks} להפקיד לתוכנית ${n(plan(r.plan).name)}`),
    x(`${srcName(r.src)}, asked ${ago(r.on)}. Approve by ${date('2026-12-31')} so it counts for ${monthName(TODAY)}`, `${srcName(r.src)}, ${ago(r.on)}. כדי שתיחשב לחודש ${monthName(TODAY)} צריך לאשר עד ${date('2026-12-31')}`),
    money(r.amt), `/parent/request/${r.id}`, x('Review', 'לבדיקה')]));
  plans.filter(p => p.status === 'matured').forEach(p => todo.push([stamp(p.kind, 40), x(`${n(p.name)} has ended and is ready to collect`, `התוכנית ${n(p.name)} הסתיימה ומוכנה לפדיון`),
    x(`${n(kids[p.kid].name)}, ended ${date(p.ends)}`, `${n(kids[p.kid].name)}, הסתיימה ב־${date(p.ends)}`), money(bal(p)), `/parent/plan/${p.id}`, x('Open plan', 'לתוכנית')]));
  todo.push([mono('maya', 36), x('Bonus for Maya: Read three books', 'בונוס למאיה: קריאת שלושה ספרים'), x("Over this month's bonus limit, so it waits for your decision", 'מעל תקרת הבונוסים החודשית, ולכן מחכה להחלטה שלך'), money(1000), '/x/rewards', x('Decide', 'להחלטה')]);
  Object.entries(kids).forEach(([k, kid]) => { const short = kid.min - pocketThisMonth(k); if (short > 0) todo.push([mono(k, 36),
    x(`${n(kid.name)} is ${money(short)} short of the monthly minimum`, `ל${n(kid.name)} חסרים ${money(short)} למינימום החודשי`),
    x(`Pocket money saved in ${monthName(TODAY)}: ${money(pocketThisMonth(k))} of ${money(kid.min)}`, `דמי כיס שנחסכו בחודש ${monthName(TODAY)}: ${money(pocketThisMonth(k))} מתוך ${money(kid.min)}`)]); });
  const total = plans.reduce((s, p) => s + bal(p), 0), plain = a => (a / 100).toFixed(2);
  const nowTax = plans.reduce((s, p) => s + taxOn(p, profit(p)), 0);
  const end = m => plans.reduce((a, p) => { const e = project(p, m(p)).at(-1); return [a[0] + e.bal, a[1] + e.bal - taxOn(p, profit(p) + e.bal - bal(p) - e.added)]; }, [0, 0]);
  const flat = end(() => 0), capped = end(p => p.monthCap ?? 0);
  const accounts = Object.entries(kids).map(([k, kid]) => {
    const pm = pocketThisMonth(k), met = pm >= kid.min;
    return `<div class="kidh">${mono(k, 44)}<div><a href="#/x/kid"><b>${n(kid.name)}</b></a>
        <span class="row-sub">${x(`Pocket money in ${monthName(TODAY)}: ${money(pm)} of ${money(kid.min)}`, `דמי כיס בחודש ${monthName(TODAY)}: ${money(pm)} מתוך ${money(kid.min)}`)}, ${met ? x('minimum met', 'המינימום הושג') : x(`${money(kid.min - pm)} short`, `חסרים ${money(kid.min - pm)}`)}</span></div>
        <span class="num">${money(kidTotal(k))}</span></div>
      <ul>${kidPlans(k).map(p => `<li class="acc-li"><a class="acc" href="#/parent/plan/${p.id}">${stamp(p.kind, 44)}<span><span class="a-name">${n(p.name)}</span>
        <span class="row-sub">${p.goal ? x(`Goal of ${money(p.goal)}`, `יעד של ${money(p.goal)}`) : x('Long-term', 'ארוכת טווח')}, ${p.status === 'matured' ? x(`ended ${date(p.ends)}`, `הסתיימה ב־${date(p.ends)}`) : x(`ends ${date(p.ends)}`, `מסתיימת ב־${date(p.ends)}`)} ${statusTag(p)}</span></span>
        ${spark(p)}<span class="hide-s small muted">${x(`${pct(p.rate)} a year`, `${pct(p.rate)} בשנה`)}</span><span class="a-bal num">${money(bal(p))}</span></a></li>`).join('')}</ul>`;
  }).join('');
  return { hero: hero(`<div class="hero-grid"><div>
      <h1 tabindex="-1" class="soft" style="font:500 16px/1.5 Heebo,sans-serif">${x('Held for the kids', 'בחיסכון של הילדים')}</h1><p class="fig">${money(total)}</p>
      <div class="mix" role="img" aria-label="${plans.map(p => `${n(p.name)} ${plain(bal(p))}`).join(', ')}">${plans.map((p, i) => `<i class="${i && p.kid !== plans[i - 1].kid ? 'gap' : ''}" style="flex:${bal(p)};background:${FAM[p.kind].mid}" title="${n(p.name)}"></i>`).join('')}</div>
      <ul class="legend">${Object.keys(kids).map(k => `<li>${mono(k, 28)}<span class="soft">${n(kids[k].name)}</span><b style="font-weight:500">${money(kidTotal(k))}</b></li>`).join('')}</ul></div>
      <div><p class="soft small" style="margin-block-end:12px">${intl({ dateStyle: 'full' }).format(day(TODAY))}</p><a class="btn" href="#/x/open">${x('Open a plan', 'פתיחת תוכנית')}</a></div></div>`, 'over'),
    body: `<section class="sheet up"><div class="sec-h"><h2>${x('Needs your attention', 'מחכה לך')}</h2><span class="small muted">${x(`${todo.length} items`, `${todo.length} פריטים`)}</span></div>
      <ul class="rows">${todo.map(([ic, t, d, amt, href, act]) => `<li>${ic}<div><span style="font-weight:500">${t}</span><span class="row-sub">${d}</span></div>
      <span class="r-amt num">${amt || ''}</span>${href ? `<span class="r-act"><a class="btn sec" href="#${href}">${act}</a></span>` : ''}</li>`).join('')}</ul></section>
    <div class="two sec">
      <section><div class="sec-h"><h2>${x('Savings plans', 'תוכניות החיסכון')}</h2></div>${accounts}</section>
      ${panel(x('What the bank owes', 'כמה הבנק חייב'), kv([
        [x('Today', 'היום'), money(total)], [x('Today, after tax', 'היום, אחרי מס'), money(total - nowTax)],
        [x('When every plan ends, with no more deposits', 'בסיום כל התוכניות, בלי הפקדות נוספות'), money(flat[0])], [x('The same, after tax', 'אותו סכום, אחרי מס'), money(flat[1])],
        [x('When every plan ends, with deposits up to the limits', 'בסיום כל התוכניות, עם הפקדות עד התקרות'), money(capped[0])], [x('The same, after tax', 'אותו סכום, אחרי מס'), money(capped[1])]]) +
      `<p class="small muted" style="margin-block:12px">${x('The amounts at the end are estimates. Plans with no monthly limit are counted without further deposits.', 'הסכומים בסיום הם הערכה. תוכניות בלי תקרה חודשית נספרות בלי הפקדות נוספות.')}</p>
      <a href="#/x/liability">${x('Full breakdown in Liability', 'פירוט מלא בהתחייבויות')}</a>`)}
    </div>` };
}

function parentPlan(p) {
  const kid = kids[p.kid], k = n(kid.name), active = p.status === 'active';
  const waiting = requests.filter(r => r.plan === p.id);
  const limits = [p.monthCap != null && [x('Monthly limit', 'תקרה חודשית'), money(p.monthCap)], p.monthCap != null && [x(`Left in ${monthName(TODAY)}`, `נותר בחודש ${monthName(TODAY)}`), money(monthLeft(p))],
    p.totalCap != null && [x('Total limit', 'תקרה כוללת'), money(p.totalCap)], p.totalCap != null && [x('Left in total', 'נותר בתקרה הכוללת'), money(totalLeft(p))]];
  return { hero: hero(`${crumbs([['/parent', x('Overview', 'סקירה')], ['/x/kid', k]])}
    <div class="hero-grid chartside"><div>
      <div class="title">${stamp(p.kind, 72)}<div><h1 tabindex="-1">${n(p.name)}</h1>
        <p class="soft">${p.goal ? x(`Goal savings plan for ${k}`, `תוכנית חיסכון ליעד של ${k}`) : x(`Long-term savings plan for ${k}`, `תוכנית חיסכון ארוכת טווח של ${k}`)} ${statusTag(p)}</p></div></div>
      <p class="fig" aria-label="${x('Balance', 'יתרה')}">${money(bal(p))}</p>
      ${p.goal ? goalBlock(p) : ''}
      ${p.tax ? `<p class="small soft">${x(`${money(bal(p) - taxOn(p, profit(p)))} after tax if the plan ended today`, `${money(bal(p) - taxOn(p, profit(p)))} אחרי מס אם התוכנית תסתיים היום`)}</p>` : ''}
      <div class="acts" style="margin-block-start:20px">${active
        ? `<a class="btn" href="#/parent/plan/${p.id}/deposit">${x('Record a deposit', 'הפקדה')}</a><a class="btn sec" href="#/x/bonus">${x('Pay a bonus', 'מתן בונוס')}</a>${p.rule !== 'locked' ? `<a class="btn sec" href="#/x/withdraw">${x('Withdraw early', 'משיכה מוקדמת')}</a>` : ''}`
        : `<a class="btn" href="#/x/payout">${x('Pay out', 'פדיון')}</a><a class="btn sec" href="#/x/rollover">${x('Move to another plan', 'העברה לתוכנית אחרת')}</a>`}
        <a href="#/x/rename">${p.goal ? x('Rename or edit the goal', 'שינוי שם ויעד') : x('Rename', 'שינוי שם')}</a></div>
      <p class="small soft" style="margin-block-start:12px">${!active ? x(`The plan ended on ${date(p.ends)}. Pay it out or move the money`, `התוכנית הסתיימה ב־${date(p.ends)}. אפשר לפדות או להעביר את הכסף`)
        : p.rule === 'locked' ? x(`Locked until ${date(p.ends)}. Paying out and moving to another plan open on that day`, `נעולה עד ${date(p.ends)}. פדיון והעברה לתוכנית אחרת ייפתחו באותו יום`)
        : x(`Paying out and moving to another plan open on ${date(p.ends)}`, `פדיון והעברה לתוכנית אחרת ייפתחו ב־${date(p.ends)}`)}</p></div>
      ${active ? `<div class="chart dark" data-chart="${p.id}"></div>` : ''}</div>`),
    body: `${waiting.length ? `<section class="sec"><div class="sec-h"><h2>${x('Waiting in this plan', 'מחכה בתוכנית הזו')}</h2></div><ul class="rows">${waiting.map(r => `<li>${mono(r.kid, 36)}<div><span style="font-weight:500">${x(`${k} asks to deposit`, `${k} ${kid.asks} להפקיד`)}</span><span class="row-sub">${srcName(r.src)}, ${ago(r.on)}</span></div><span class="r-amt num">${money(r.amt)}</span><span class="r-act"><a class="btn sec" href="#/parent/request/${r.id}">${x('Review', 'לבדיקה')}</a></span></li>`).join('')}</ul></section>` : ''}
    <div class="two sec">${statement(p, true)}
      <section><div class="sec-h"><h2>${x('Terms', 'תנאים')}</h2></div>${kv([
        [x('Opened', 'נפתחה'), date(p.opened)], [p.status === 'matured' ? x('Ended', 'הסתיימה') : x('Ends', 'מסתיימת'), date(p.ends)], [x('Rate', 'ריבית'), rateText(p)],
        [x('Accepts', 'מקבלת'), srcList(p)],
        [x('Early withdrawal', 'משיכה מוקדמת'), p.rule === 'locked' ? x('Not allowed', 'לא אפשרית') : p.rule === 'penalty' ? x("Loses the last month's interest", 'מפסידים את הריבית של החודש האחרון') : x('Any time, no penalty', 'בכל זמן, בלי קנס')],
        [x('Tax', 'מס'), p.tax ? x(`${pct(p.tax)} of the profit`, `${pct(p.tax)} מהרווח`) : x('None', 'אין')],
        ...(limits.some(Boolean) ? limits : [[x('Deposit limits', 'תקרות הפקדה'), x('None', 'אין')]])])}</section></div>` };
}

const steps = at => `<ol class="steps" style="margin-block-start:20px">${[x('Details', 'פרטים'), x('Review', 'בדיקה'), x('Done', 'בוצע')].map((s, i) => `<li class="${i < at ? 'done' : ''}"${i === at ? ' aria-current="step"' : ''}><b>${i < at ? icon('check') : i + 1}</b>${s}</li>`).join('')}</ol>`;
const planAside = (p, after = 0) => panel(after ? x('After this deposit', 'אחרי ההפקדה') : n(p.name), kv([
  [after ? x('Balance now', 'היתרה עכשיו') : x('Balance', 'יתרה'), money(bal(p))], after ? [x('Balance after', 'היתרה אחרי'), `<strong>${money(bal(p) + after)}</strong>`] : null,
  p.monthCap != null && [x(`Left in ${monthName(TODAY)}`, `נותר בחודש ${monthName(TODAY)}`), money(monthLeft(p) - after)],
  p.totalCap != null && [x('Left in total', 'נותר בתקרה הכוללת'), money(totalLeft(p) - after)],
  after ? null : [x('Accepts', 'מקבלת'), srcList(p)]]));
const receipt = (p, title, rows, foot) => `<div class="receipt-wrap"><section class="receipt">${stamp(p.kind, 64)}<p class="small muted">${x('Family Bank', 'הבנק המשפחתי')}</p><h1 tabindex="-1">${title}</h1>${kv(rows)}
  <div class="r-end"><p class="small muted">${x('New balance', 'יתרה חדשה')}</p><p class="r-fig" data-count="${S.receipt.from},${bal(p)}">${money(bal(p))}</p><p class="small muted">${foot}</p></div></section></div>`;
const flowHero = (p, title, sub, at) => hero(`${crumbs([['/parent', x('Overview', 'סקירה')], [`/parent/plan/${p.id}`, n(p.name)]])}
  <div class="title">${stamp(p.kind, 56)}<div><h1 tabindex="-1">${title}</h1><p class="soft">${sub}</p></div></div>${at == null ? '' : steps(at)}`);

function deposit(p, step) {
  const f = S.dep, e = S.err, k = n(kids[p.kid].name), min = TODAY.slice(0, 8) + '01';
  const top = at => flowHero(p, x('Record a deposit', 'הפקדה'), x(`Into ${n(p.name)}, ${k}`, `לתוכנית ${n(p.name)}, ${k}`), at);
  if (step === 'done') return { hero: top(3), body: `<div class="enter">${receipt(p, x('Deposit recorded', 'ההפקדה נרשמה'), [
      [x('Plan', 'תוכנית'), `${n(p.name)}, ${k}`], [x('Amount', 'סכום'), `<strong>${money(S.receipt.amt)}</strong>`], [x('Source', 'מקור'), srcName(S.receipt.src)], [x('Date', 'תאריך'), date(S.receipt.date)]],
      x(`Entry ${ltr(S.receipt.id)}, recorded by ${n(TAMAR)} on ${date(TODAY)}`, `רשומה ${ltr(S.receipt.id)}, נרשמה על ידי ${n(TAMAR)} ב־${date(TODAY)}`))}
    <div class="acts" style="margin-block-start:36px"><a class="btn" href="#/parent/plan/${p.id}">${x('Back to the plan', 'חזרה לתוכנית')}</a><a class="btn sec" href="#/parent/plan/${p.id}/deposit">${x('Record another deposit', 'הפקדה נוספת')}</a></div></div>` };
  if (step === 'review') return { hero: top(1), body: `<div class="two form enter"><div>
    ${e.save ? `<div class="alert" role="alert"><h2>${x('The deposit was not recorded', 'ההפקדה לא נרשמה')}</h2><p>${x('Nothing has changed. Check the statement, then try again.', 'דבר לא השתנה. כדאי לבדוק את דף התנועות ואז לנסות שוב.')}</p></div>` : ''}
    <section class="sheet" style="padding-block-end:12px"><div class="sec-h"><h2>${x('Check the deposit', 'בדיקת ההפקדה')}</h2><a href="#/parent/plan/${p.id}/deposit/edit">${x('Change', 'שינוי')}</a></div>
      ${kv([[x('Into', 'לתוכנית'), `${n(p.name)}, ${k}`], [x('Amount', 'סכום'), `<strong style="font:500 24px var(--disp)">${money(f.amt)}</strong>`], [x('Source', 'מקור'), srcName(f.src)],
      [x('Date', 'תאריך'), date(f.date)], [x('Note', 'הערה'), f.note ? `<bdi>${f.note.replace(/[<&]/g, '')}</bdi>` : x('None', 'אין')]])}</section>
    <div class="acts" style="margin-block-start:28px"><button class="btn" data-act="save">${x('Record the deposit', 'רישום ההפקדה')}</button><a class="btn sec" href="#/parent/plan/${p.id}/deposit/edit">${x('Back to details', 'חזרה לפרטים')}</a></div>
    </div>${planAside(p, f.amt)}</div>` };
  const err = id => e[id] ? `<p class="err" id="${id}-e">${icon('alert')}<span>${e[id]}</span></p>` : '';
  const bad = id => e[id] ? `aria-invalid="true" aria-describedby="${id}-e ${id}-h"` : `aria-describedby="${id}-h"`;
  const list = Object.entries(e);
  return { hero: top(0), body: `<div class="two form enter"><form data-form="deposit" novalidate>
    ${list.length ? `<div class="alert" role="alert" tabindex="-1" id="summary"><h2>${x(`${list.length === 1 ? 'One field needs' : list.length + ' fields need'} fixing`, list.length === 1 ? 'צריך לתקן שדה אחד' : `צריך לתקן ${list.length} שדות`)}</h2>
      <ul>${list.map(([id, m]) => `<li><a href="#" data-act="goto" data-v="${id}">${m}</a></li>`).join('')}</ul></div>` : ''}
    <div class="field"><label for="amt">${x('Amount in shekels', 'סכום בשקלים')}</label><span class="hint" id="amt-h">${x('For example 40 or 12.50', 'למשל 40 או 12.50')}</span>
      <input id="amt" name="amt" class="big" type="text" inputmode="decimal" dir="ltr" autocomplete="off" value="${f.raw.replace(/["<&]/g, '')}" ${bad('amt')}>${err('amt')}</div>
    <fieldset class="field" id="src" tabindex="-1" ${e.src ? 'aria-describedby="src-e"' : ''}><legend>${x('Where the money comes from', 'מקור הכסף')}</legend>
      ${p.accepts.map(s => `<label class="radio"><input type="radio" name="src" value="${s}" ${f.src === s ? 'checked' : ''}>${s === 'pocket' ? x('Pocket money', 'דמי כיס') : x('Other money, such as a gift or money earned', 'כסף אחר, כמו מתנה או כסף שהרווחת')}</label>`).join('')}${err('src')}</fieldset>
    <div class="field"><label for="date">${x('Date of the deposit', 'תאריך ההפקדה')}</label><span class="hint" id="date-h">${x(`From ${date(min)} to today`, `מ־${date(min)} ועד היום`)}</span>
      <input id="date" name="date" type="date" min="${min}" max="${TODAY}" value="${f.date}" style="max-width:240px" ${bad('date')}>${err('date')}</div>
    <div class="field"><label for="note">${x('Note (optional)', 'הערה (לא חובה)')}</label><span class="hint" id="note-h">${x('Shown next to the entry on the statement', 'מופיעה ליד הרשומה בדף התנועות')}</span>
      <input id="note" name="note" type="text" maxlength="80" value="${f.note.replace(/["<&]/g, '')}" aria-describedby="note-h"></div>
    <div class="acts"><button class="btn">${x('Continue to review', 'המשך לבדיקה')}</button><a class="btn sec" href="#/parent/plan/${p.id}">${x('Cancel', 'ביטול')}</a></div>
  </form>${planAside(p)}</div>` };
}

function request(id, step) {
  const mine = S.receipt && S.receipt.req === +id, r = mine ? S.receipt.r : requests.find(q => q.id === +id);
  if (!r) return notFound();
  if (!mine) step = '';
  const p = plan(r.plan), kid = kids[r.kid], k = n(kid.name);
  const top = flowHero(p, x('Deposit request', 'בקשת הפקדה'), x(`${k} asks to deposit into ${n(p.name)}`, `${k} ${kid.asks} להפקיד לתוכנית ${n(p.name)}`));
  if (step === 'done') return { hero: top, body: `<div class="enter">${receipt(p, x('Request approved, deposit recorded', 'הבקשה אושרה וההפקדה נרשמה'), [
      [x('Plan', 'תוכנית'), `${n(p.name)}, ${k}`], [x('Amount', 'סכום'), `<strong>${money(r.amt)}</strong>`], [x('Source', 'מקור'), srcName(r.src)]],
      x(`Entry ${ltr(S.receipt.id)}. Recording it does not move any cash: collecting ${money(r.amt)} from ${k} is up to you`, `רשומה ${ltr(S.receipt.id)}. הרישום לא מעביר כסף בפועל: את ${money(r.amt)} צריך לקבל מ${k}`))}
    <div class="acts" style="margin-block-start:36px"><a class="btn" href="#/parent">${x('Back to the overview', 'חזרה לסקירה')}</a><a class="btn sec" href="#/parent/plan/${p.id}">${x('See the statement', 'לדף התנועות')}</a></div></div>` };
  if (step === 'declined') return { hero: top, body: `<section class="narrow enter"><h2 style="margin-block-end:8px">${x('Request declined', 'הבקשה נדחתה')}</h2>
    <p class="muted" style="margin-block-end:20px">${x(`Nothing was recorded. ${k} sees that the request was declined${S.receipt.reason ? ', with your reason' : ''}.`, `דבר לא נרשם. ${k} יראה שהבקשה נדחתה${S.receipt.reason ? ', יחד עם הסיבה' : ''}.`)}</p>
    <a class="btn" href="#/parent">${x('Back to the overview', 'חזרה לסקירה')}</a></section>` };
  return { hero: top, body: `<div class="two form"><div>
    ${S.err.save ? `<div class="alert" role="alert"><h2>${x('The request was not approved', 'הבקשה לא אושרה')}</h2><p>${x('Nothing has changed. Check the statement, then try again.', 'דבר לא השתנה. כדאי לבדוק את דף התנועות ואז לנסות שוב.')}</p></div>` : ''}
    ${panel(x('What was asked', 'מה התבקש'), kv([[x('Amount', 'סכום'), `<strong style="font:500 24px var(--disp)">${money(r.amt)}</strong>`], [x('Source', 'מקור'), srcName(r.src)], [x('Note', 'הערה'), `<bdi>${n(r.note)}</bdi>`],
      [x('Asked', 'התבקשה'), `${date(r.on)}, ${ago(r.on)}`], [x('To count for ' + monthName(TODAY), 'כדי שתיחשב לחודש ' + monthName(TODAY)), x(`approve by ${date('2026-12-31')}`, `צריך לאשר עד ${date('2026-12-31')}`)]]))}
    <p class="small muted" style="margin-block:16px 24px">${x('Approving records exactly this deposit. To change anything, decline and say why.', 'אישור רושם בדיוק את ההפקדה הזו. כדי לשנות משהו, דוחים את הבקשה וכותבים למה.')}</p>
    ${S.decline ? `<form data-form="decline"><div class="field"><label for="reason">${x(`Reason (optional, ${k} sees it)`, `סיבה (לא חובה, ${k} יראה אותה)`)}</label><input id="reason" name="reason" type="text" maxlength="120"></div>
        <div class="acts"><button class="btn">${x('Decline the request', 'דחיית הבקשה')}</button><button type="button" class="btn sec" data-act="decline-off">${x('Keep the request', 'להשאיר את הבקשה')}</button></div></form>`
      : `<div class="acts"><button class="btn" data-act="approve" data-v="${r.id}">${x('Approve and record the deposit', 'אישור ורישום ההפקדה')}</button><button class="btn sec" data-act="decline-on">${x('Decline', 'דחייה')}</button></div>`}
  </div>${planAside(p, S.decline ? 0 : r.amt)}</div>` };
}

function kidHome() {
  const k = 'yoav', kid = kids[k], pm = pocketThisMonth(k), need = Math.max(0, kid.min - pm);
  const interest = kidPlans(k).reduce((s, p) => s + sumKind(p, 'interest'), 0);
  const mine = requests.filter(r => r.kid === k);
  return { hero: hero(`<div class="hero-grid"><div>
      <h1 tabindex="-1" class="soft" style="font:500 17px/1.5 Heebo,sans-serif">${x('My savings', 'החיסכון שלי')}</h1><p class="fig">${money(kidTotal(k))}</p>
      <p class="soft">${x(`${money(interest)} of it is interest: money your savings earned by themselves`, `מתוכם ${money(interest)} ריבית: כסף שהחיסכון הרוויח בעצמו`)}</p></div>
    <div style="max-width:400px"><h2>${x(`${monthName(TODAY)} so far`, `${monthName(TODAY)} עד עכשיו`)}</h2>
      ${track(pm / kid.min, x('Saved this month', 'נחסך החודש'))}
      <p class="small">${x(`${money(pm)} of ${money(kid.min)} saved from pocket money.`, `${money(pm)} מתוך ${money(kid.min)} נחסכו מדמי הכיס.`)} ${need ? x(`${money(need)} more keeps your streak going`, `עוד ${money(need)} והרצף ממשיך`) : x('Your monthly saving is done', 'החיסכון החודשי הושלם')}</p>
      <a class="btn" style="margin-block-start:16px" href="#/x/ask">${x('Ask to deposit', 'בקשת הפקדה')}</a></div></div>`, 'light mint'),
    body: `${panel(x('My plans', 'התוכניות שלי'), `<ul class="album">${kidPlans(k).map(p => `<li><a class="tile" href="#/kid/plan/${p.id}" style="${tone(p)};--t-on:var(--deep)">${stamp(p.kind, 88)}
      <span class="t-name">${n(p.name)}</span><span class="t-bal">${money(bal(p))}</span>
      <span class="small muted">${p.status === 'matured' ? `${statusTag(p)} ${x('Ask a parent to pay it out', 'אפשר לבקש מהורה לפדות')}` : x(`${pct(p.rate)} a year, until ${monthYear(p.ends)}`, `${pct(p.rate)} בשנה, עד ${monthYear(p.ends)}`)}</span>
      ${p.goal ? `<span class="t-more">${goalBlock(p)}</span>` : ''}</a></li>`).join('')}</ul>`)}
    ${mine.length ? panel(x('Waiting for a parent', 'מחכה לאישור של הורה'), `<ul class="rows">${mine.map(r => `<li>${stamp(plan(r.plan).kind, 40)}<div><span style="font-weight:500">${x(`${money(r.amt)} into ${n(plan(r.plan).name)}`, `${money(r.amt)} לתוכנית ${n(plan(r.plan).name)}`)}</span>
      <span class="row-sub">${x(`${srcName(r.src)}, asked ${ago(r.on)}`, `${srcName(r.src)}, ${ago(r.on)}`)}</span></div><span></span><span class="r-act"><button class="btn sec" data-act="cancel" data-v="${r.id}">${x('Cancel', 'ביטול')}<span class="only-s">${x('the request', 'הבקשה')}</span></button></span></li>`).join('')}</ul>`) : ''}
    ${panel(x('Rewards', 'פרסים'), `<ul class="plain"><li>${x('Steady saver streak: month 1 of 3 is done', 'רצף חוסך מתמיד: חודש 1 מתוך 3 הושלם')}</li>
    <li>${x(`Bike lights before winter: ${money(pm)} of ${money(10000)}, 26 days left`, `פנסים לאופניים לפני החורף: ${money(pm)} מתוך ${money(10000)}, נותרו 26 ימים`)}</li></ul>`, { extra: `<a href="#/kid/rewards">${x('All rewards', 'כל הפרסים')}</a>` })}` };
}

function kidPlan(p) {
  const active = p.status === 'active', net = bal(p) - taxOn(p, profit(p));
  const reach = p.goal && project(p, p.pace).find(q => q.bal >= p.goal);
  const works = [rateText(p).replace(/^/, x('Earns ', 'מרוויחה ')),
    !active ? x(`Ended on ${date(p.ends)}. A parent can pay it out to you`, `הסתיימה ב־${date(p.ends)}. הורה יכול לפדות אותה בשבילך`)
      : p.rule === 'locked' ? x(`Ends on ${date(p.ends)}. Until then the money stays in`, `מסתיימת ב־${date(p.ends)}. עד אז הכסף נשאר בפנים`) : x(`Ends on ${date(p.ends)}`, `מסתיימת ב־${date(p.ends)}`),
    p.tax ? x(`When money comes out, ${pct(p.tax)} of what it earned goes to tax`, `כשמוציאים כסף, ${pct(p.tax)} ממה שהוא הרוויח הולך למס`) : '',
    active && p.monthCap != null ? x(`Takes up to ${money(p.monthCap)} a month. ${money(monthLeft(p))} left in ${monthName(TODAY)}`, `מקבלת עד ${money(p.monthCap)} בחודש. נותרו ${money(monthLeft(p))} בחודש ${monthName(TODAY)}`) : ''].filter(Boolean);
  return { hero: hero(`${crumbs([['/kid', x('My savings', 'החיסכון שלי')]])}
    <div class="hero-grid"><div><div class="title">${stamp(p.kind, 88)}<div><h1 tabindex="-1">${n(p.name)}</h1>${active ? '' : `<p>${statusTag(p)}</p>`}</div></div>
      <p class="fig" aria-label="${x('Balance', 'יתרה')}">${money(bal(p))}</p>
      ${p.goal ? goalBlock(p) : ''}
      <p class="small soft">${x(`If the plan ended today you would get ${money(net)}${p.tax ? ' after tax' : ''}`, `אם התוכנית הייתה מסתיימת היום, היית מקבל ${money(net)}${p.tax ? ' אחרי מס' : ''}`)}</p></div>
    ${active ? `<div><a class="btn" href="#/x/ask">${x('Ask to deposit', 'בקשת הפקדה')}</a></div>` : ''}</div>`, `light tone${active ? ' over' : ''}`, tone(p)),
    body: `${active ? `<section class="sheet up" style="${tone(p)};padding-block-end:16px"><h2 style="margin-block-end:4px">${x('How your money grows', 'איך הכסף גדל')}</h2>
      ${reach ? `<p class="muted" style="margin-block-end:16px">${x(`If you keep saving about ${money(p.pace)} a month, you reach ${money(p.goal)} around ${monthYear(reach.date)}.`, `אם ממשיכים לחסוך בערך ${money(p.pace)} בחודש, מגיעים ליעד של ${money(p.goal)} בסביבות ${monthYear(reach.date)}.`)} <span class="tag">${x('Estimate', 'הערכה')}</span></p>` : ''}
      <div class="chart" data-chart="${p.id}" data-emblem="1"></div></section>` : ''}
    <div class="two sec">${statement(p, false)}
      ${panel(x('How this plan works', 'איך התוכנית עובדת'), `<ul class="plain">${works.map(w => `<li>${w}</li>`).join('')}</ul>`)}</div>` };
}

function kidRewards() {
  const k = 'yoav', kid = kids[k], pm = pocketThisMonth(k), need = Math.max(0, kid.min - pm);
  const interest = kidPlans(k).reduce((s, p) => s + sumKind(p, 'interest'), 0), nov = e => e.date.slice(0, 7) === '2026-11';
  const months = ['2026-11-01', '2026-12-01', '2027-01-01'];
  const badge = (got, ic, name, what, state) => `<li class="${got ? 'got' : ''}"><b>${icon(ic)}</b><strong>${name}</strong><span class="small muted">${what}</span><span class="small">${state}</span></li>`;
  return { hero: hero(`<h1 tabindex="-1">${x('Rewards', 'פרסים')}</h1>`, 'light mint'), body: `<div class="two"><div>
    ${panel(x('Streak: Steady saver', 'רצף: חוסך מתמיד'), `<p>${x(`Save ${money(7500)} or more from pocket money, 3 months in a row, and get a bonus of ${money(1500)}.`, `חוסכים ${money(7500)} או יותר מדמי הכיס, 3 חודשים ברצף, ומקבלים בונוס של ${money(1500)}.`)}</p>
      <ol class="boxes">${months.map((m, i) => `<li class="${i === 0 ? 'done' : i === 1 ? 'now' : ''}"><b>${i === 0 ? icon('check') : ''}</b>${monthName(m)}<span>${i === 0 ? x('done', 'הושלם') : i === 1 ? x('now', 'עכשיו') : x('next', 'הבא')}</span></li>`).join('')}</ol>
      <p class="small">${x(`${monthName(TODAY)} so far: ${money(pm)}.`, `${monthName(TODAY)} עד עכשיו: ${money(pm)}.`)} ${need ? x(`${money(need)} more keeps the streak`, `עוד ${money(need)} והרצף ממשיך`) : x('This month is covered', 'החודש הזה הושלם')}</p>`, { extra: `<span class="small muted">${x('1 of 3 months', 'חודש 1 מתוך 3')}</span>` })}
    ${panel(x('Challenge: Bike lights before winter', 'אתגר: פנסים לאופניים לפני החורף'), `<p>${x(`Deposit ${money(10000)} from pocket money by ${date('2026-12-31')}. Finishing it pays ${money(1000)}.`, `להפקיד ${money(10000)} מדמי הכיס עד ${date('2026-12-31')}. השלמת האתגר שווה ${money(1000)}.`)}</p>
      ${track(pm / 10000, x('Challenge progress', 'התקדמות באתגר'))}<p class="small">${x(`${money(pm)} of ${money(10000)}`, `${money(pm)} מתוך ${money(10000)}`)}</p>`, { extra: `<span class="tag">${x('26 days left', 'נותרו 26 ימים')}</span>` })}
    ${panel(x('Achievements', 'הישגים'), `<ul class="badges">
      ${badge(1, 'sprout', x('First deposit', 'ההפקדה הראשונה'), x('Your first deposit in the bank', 'ההפקדה הראשונה שלך בבנק'), x(`Earned on ${date('2025-12-01')}`, `הושג ב־${date('2025-12-01')}`))}
      ${badge(0, 'coins', x('Interest collector', 'אוסף ריבית'), x(`Earn ${money(2500)} in interest`, `להרוויח ${money(2500)} ריבית`), x(`${money(interest)} so far`, `${money(interest)} עד עכשיו`))}
      ${badge(0, 'flag', x('Goal reached', 'הגעה ליעד'), x('Reach the goal of a plan', 'להגיע ליעד של תוכנית'), x('Not yet', 'עוד לא'))}</ul>`, { extra: `<span class="small muted">${x('1 of 3 earned', '1 מתוך 3 הושגו')}</span>` })}
  </div><div>
    ${panel(x('Bonuses you got', 'בונוסים שקיבלת'), `<table class="simple"><thead><tr><th>${x('Date', 'תאריך')}</th><th>${x('What for', 'על מה')}</th><th class="num">${x('Bonus', 'בונוס')}</th></tr></thead>
      <tbody><tr><td>${date('2026-11-15')}</td><td>${x('For helping in the garden', 'על העזרה בגינה')}<span class="row-sub">${x(`Paid into ${n(plan(2).name)}`, `שולם לתוכנית ${n(plan(2).name)}`)}</span></td><td class="num">${money(500)}</td></tr></tbody></table>`)}
    ${panel(x(`${monthName('2026-11-01')} recap`, `סיכום חודש ${monthName('2026-11-01')}`), kv([
      [x('Saved from pocket money', 'נחסך מדמי הכיס'), money(kidPlans(k).reduce((s, p) => s + sumKind(p, 'deposit', e => nov(e) && e.src === 'pocket'), 0))],
      [x('Interest your money earned', 'ריבית שהכסף הרוויח'), money(kidPlans(k).reduce((s, p) => s + sumKind(p, 'interest', nov), 0))],
      [x('Bonuses', 'בונוסים'), money(kidPlans(k).reduce((s, p) => s + sumKind(p, 'bonus', nov), 0))], [x('Streak', 'רצף'), x('Month 1 of 3 done', 'חודש 1 מתוך 3 הושלם')]]))}
  </div></div>` };
}

const backHome = () => `<a class="btn" href="#${home()}">${S.role === 'kid' ? x('Back to my savings', 'חזרה לחיסכון שלי') : x('Back to the overview', 'חזרה לסקירה')}</a>`;
const notFound = () => ({ hero: hero(`<h1 tabindex="-1">${x('Page not found', 'העמוד לא נמצא')}</h1>`, S.role === 'kid' ? 'light mint' : ''),
  body: `<p class="muted" style="margin-block-end:20px">${x('This address does not lead to a page of the bank.', 'הכתובת הזו לא מובילה לעמוד בבנק.')}</p>${backHome()}` });
function placeholder(key) {
  const names = { types: x('Plan types', 'סוגי תוכניות'), liability: x('Liability', 'התחייבויות'), people: x('People', 'אנשים'), rewards: x('Rewards', 'פרסים'), security: x('Security', 'אבטחה'), account: x('Account', 'החשבון שלי'), more: x('More', 'עוד'),
    kid: x("A kid's page", 'עמוד של ילד'), open: x('Open a plan', 'פתיחת תוכנית'), bonus: x('Pay a bonus', 'מתן בונוס'), withdraw: x('Withdraw early', 'משיכה מוקדמת'), payout: x('Pay out', 'פדיון'), rollover: x('Move to another plan', 'העברה לתוכנית אחרת'), rename: x('Rename or edit the goal', 'שינוי שם ויעד'), reverse: x('Reverse an entry', 'ביטול רשומה'), ask: x('Ask to deposit', 'בקשת הפקדה') };
  if (!names[key]) return notFound();
  return { hero: hero(`<h1 tabindex="-1">${names[key]}</h1>`, S.role === 'kid' ? 'light mint' : ''),
    body: `${key === 'more' ? `<ul class="plain narrow">${['types', 'people', 'security', 'account'].map(q => `<li><a href="#/x/${q}">${names[q]}</a></li>`).join('')}</ul>`
      : `<p class="note narrow">${x('This screen is drawn in the next stage of the mockup. It keeps what it does today.', 'המסך הזה יצויר בשלב הבא של הדגם. הוא ממשיך לעשות את מה שהוא עושה היום.')}</p>`}
    <p style="margin-block-start:20px"><a href="#" data-act="back">${x('Go back', 'חזרה')}</a></p>` };
}

/* Growth chart: drawn to the width it gets; time runs left to right in both languages */
function drawCharts() {
  document.querySelectorAll('[data-chart]').forEach(el => {
    const p = plan(el.dataset.chart), dark = el.classList.contains('dark'), W = el.clientWidth, H = dark ? 230 : W < 480 ? 250 : 340, T = 30, B = H - 26;
    const hist = [{ date: p.opened, bal: 0 }, ...p.entries], flat = project(p, 0), pace = p.pace ? project(p, p.pace) : null;
    const t0 = day(p.opened), t1 = day(p.ends), X = s => 1 + (day(s) - t0) / (t1 - t0) * (W - 2);
    const top = Math.max(p.goal || 0, ...(pace || flat).map(q => q.bal)) * 1.12, unit = [5000, 10000, 20000, 50000, 100000].find(u => top / u <= 5), max = Math.ceil(top / unit) * unit;
    const Y = v => B - v / max * (B - T), line = pts => pts.map((q, i) => `${i ? 'L' : 'M'}${X(q.date).toFixed(1)} ${Y(q.bal).toFixed(1)}`).join('');
    const step = 'M' + X(p.opened) + ' ' + B + hist.map(q => `H${X(q.date).toFixed(1)}V${Y(q.bal).toFixed(1)}`).join('') + `H${X(TODAY).toFixed(1)}`;
    const paceName = S.role === 'kid' ? x('At your pace', 'בקצב שלך') : x('At the current pace', 'בקצב הנוכחי');
    const gy = p.goal ? Y(p.goal) : -99;
    let grid = '', ticks = '', ylab = '';
    // A gridline label that would sit on the goal line is left out.
    for (let v = 0; v <= max; v += unit) grid += `<line x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--c-grid)"/>`, ylab += v && !(gy > Y(v) - 20 && gy < Y(v) + 4) ? `<text x="2" y="${Y(v) - 5}">${v / 100}</text>` : '';
    const label = s => x(s.slice(5, 7) + '/' + s.slice(0, 4), +s.slice(5, 7) + '.' + s.slice(0, 4));
    for (let m = addMonths(p.opened.slice(0, 8) + '01', 1); m < p.ends; m = addMonths(m, 1)) if (+m.slice(5, 7) % 3 === 1 && X(m) > 70 && X(m) < W - 70) ticks += `<text x="${X(m)}" y="${H - 8}" text-anchor="middle">${label(m)}</text>`;
    const em = el.dataset.emblem && p.goal ? 40 : 0;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${x('Chart of the balance over time. The same figures are in the table below.', 'תרשים של היתרה לאורך זמן. אותם מספרים מופיעים בטבלה שלמטה.')}">
      ${grid}<text x="1" y="${H - 8}">${label(p.opened)}</text><text x="${W - 1}" y="${H - 8}" text-anchor="end">${label(p.ends)}</text>${ticks}
      <line x1="${X(TODAY)}" x2="${X(TODAY)}" y1="${T - 24}" y2="${B}" stroke="var(--c-flat)" stroke-dasharray="2 3"/>
      ${p.goal ? `<line x1="0" x2="${W - em}" y1="${gy}" y2="${gy}" stroke="var(--c-goal)" stroke-width="2" stroke-dasharray="1 5" stroke-linecap="round"/>` : ''}
      <path d="${step}V${B}Z" fill="var(--c-line)" opacity=".14"/><path d="${step}" fill="none" stroke="var(--c-line)" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="${line(flat)}" fill="none" stroke="var(--c-flat)" stroke-width="1.5" stroke-dasharray="3 4"/>
      ${pace ? `<path d="${line(pace)}" fill="none" stroke="var(--c-line)" stroke-width="2.5" stroke-dasharray="7 5"/>` : ''}
      <circle cx="${X(TODAY)}" cy="${Y(bal(p))}" r="5.5" fill="var(--c-line)" stroke="var(--halo)" stroke-width="2.5"/>${ylab}
      <text x="${X(TODAY) + 6}" y="${T - 14}">${x('Today', 'היום')}</text>
      ${p.goal ? `<text x="${W - em - 6}" y="${gy - 7}" text-anchor="end" style="fill:var(--c-goal);font-weight:600">${x('Goal', 'יעד')} ${p.goal / 100}</text>` : ''}
      <line class="cross" y1="${T}" y2="${B}" stroke="var(--c-text)" visibility="hidden"/></svg>${em ? stamp(p.kind, em, `top:${gy - 30}px`) : ''}`;
    const sw = (c, dash) => `<svg viewBox="0 0 24 8" aria-hidden="true"><line x1="0" x2="24" y1="4" y2="4" stroke="${c}" stroke-width="2" stroke-dasharray="${dash}" stroke-linecap="round"/></svg>`;
    const months = [...new Set([...hist.filter((q, i) => i && (i === hist.length - 1 || hist[i + 1].date.slice(0, 7) !== q.date.slice(0, 7))).map(q => q.date), ...flat.map(q => q.date)])];
    const at = (pts, s) => pts.filter(q => q.date <= s).at(-1)?.bal ?? 0, say = s => s <= TODAY
      ? `${s === TODAY ? x('Today, ', 'היום, ') : ''}${date(s)}: ${money(at(hist, s))}`
      : `${date(s)}. ${pace ? `${paceName}: ${x('about ', 'בערך ')}${money(at(pace, s))}. ` : ''}${x(`If nothing is added: ${money(at(flat, s))}`, `בלי הפקדות נוספות: ${money(at(flat, s))}`)}`;
    el.insertAdjacentHTML('beforeend', `<ul class="key" dir="${x('ltr', 'rtl')}"><li>${sw('var(--c-line)', '')}${x('Saved so far', 'נחסך עד היום')}</li>${pace ? `<li>${sw('var(--c-line)', '7 5')}${paceName}</li>` : ''}<li>${sw('var(--c-flat)', '3 4')}${x('If nothing is added', 'בלי הפקדות נוספות')}</li>${p.goal ? `<li>${sw('var(--c-goal)', '1 5')}${x('Goal', 'יעד')}</li>` : ''}</ul>
      <p class="readout" dir="${x('ltr', 'rtl')}" aria-hidden="true">${say(TODAY)}</p>
      <details dir="${x('ltr', 'rtl')}"><summary>${x('Show as a table', 'הצגה כטבלה')}</summary><table><thead><tr><th>${x('Date', 'תאריך')}</th><th class="num">${x('Balance', 'יתרה')}</th>${pace ? `<th class="num">${paceName}</th>` : ''}</tr></thead>
      <tbody>${months.map(s => `<tr><td>${date(s)}</td><td class="num">${money(s <= TODAY ? at(hist, s) : at(flat, s))}</td>${pace ? `<td class="num">${s < TODAY ? '' : money(at(pace, s))}</td>` : ''}</tr>`).join('')}</tbody></table></details>`);
    const svg = el.querySelector('svg'), cross = el.querySelector('.cross'), out = el.querySelector('.readout'), stops = [...hist.map(q => q.date), ...flat.map(q => q.date)];
    svg.onpointermove = ev => { const px = ev.clientX - svg.getBoundingClientRect().left, s = stops.reduce((a, b) => Math.abs(X(b) - px) < Math.abs(X(a) - px) ? b : a);
      cross.setAttribute('x1', X(s)); cross.setAttribute('x2', X(s)); cross.setAttribute('visibility', 'visible'); out.innerHTML = say(s); };
    svg.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); out.innerHTML = say(TODAY); };
  });
  // A figure that just changed counts up from its old value.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) document.querySelectorAll('[data-count]').forEach(el => {
    const [a, b] = el.dataset.count.split(',').map(Number), t0 = performance.now(); el.removeAttribute('data-count');
    const tick = t => { const k = Math.min(1, (t - t0) / 700); el.innerHTML = money(Math.round(a + (b - a) * (1 - (1 - k) ** 3))); if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
}

