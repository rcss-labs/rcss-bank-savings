/* Stage 2: shared data, form parts, badges, shell and dialogs */
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
Object.assign(P, { x: '<path d="M6 6l12 12M18 6L6 18"/>', arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>' });
Object.assign(S, { vals: {}, route: '', st: '', dlg: null, flash: null, flow: null, sim: null });

// Every event gets an id so that a receipt can name the entry it made.
let UID = 0;
plans.forEach(p => { p.ev.forEach(v => { v.uid = ++UID; }); ledger(p); });
const isOpen = p => p.status !== 'closed';
const assumed = p => p.monthCap ?? (p.accepts.includes('pocket') ? kids[p.kid].pocket : 0);

Object.assign(kids.maya, { user: 'maya', pocket: 8000, limit: 500, active: true, lang: 'he', must: true });
Object.assign(kids.yoav, { user: 'yoav', pocket: 15000, limit: 2000, active: true, lang: 'he' });
const parents = [{ key: 'tamar', name: TAMAR, user: 'tamar', lang: 'he', active: true, self: true }, { key: 'amir', name: AMIR, user: 'amir', lang: 'en', active: true },
  { key: 'ruth', name: { en: 'Ruth', he: 'רות' }, user: 'ruth', lang: 'he', active: false }];
const who = k => kids[k] || parents.find(q => q.key === k);
const me = () => S.role === 'kid' ? kids.yoav : parents[0];
const langName = l => l === 'he' ? 'עברית' : 'English';
const POL = { parent: { min: 10, lower: 1, upper: 1, digit: 1, symbol: 0, allow: 0, expiry: 180, fails: 5, lock: 15 }, kid: { min: 6, lower: 1, upper: 0, digit: 1, symbol: 0, allow: 0, expiry: 0, fails: 8, lock: 5 } };
const pwRules = role => { const q = POL[role]; return [['min', x(`At least ${q.min} characters`, `לפחות ${q.min} תווים`)], q.lower && ['lower', x('A lowercase English letter (a–z)', 'אות קטנה באנגלית (a–z)')], q.upper && ['upper', x('An uppercase English letter (A–Z)', 'אות גדולה באנגלית (A–Z)')],
  q.digit && ['digit', x('A digit', 'ספרה')], q.symbol && ['symbol', x('A symbol', 'סימן')], !q.allow && ['user', x('Not the username', 'לא כוללת את שם המשתמש')]].filter(Boolean); };
const pwList = role => `<div class="field"><p class="small" style="font-weight:500">${x('What the password needs', 'מה הסיסמה צריכה להכיל')}</p><ul class="rules" data-pw="${POL[role].min}">${pwRules(role).map(([k, t]) => `<li data-r="${k}">${t}</li>`).join('')}</ul></div>`;

const types = [
  { id: 1, kind: 'bike', goal: true, name: { en: 'Goal saver', he: 'חיסכון ליעד' }, desc: { en: 'For one thing worth waiting for. The money stays in until the plan ends.', he: 'בשביל דבר אחד ששווה לחכות לו. הכסף נשאר בפנים עד סוף התוכנית.' },
    bonus: 5, bonusMonths: 3, base: 2, term: 12, monthCap: 15000, totalCap: 60000, rule: 'locked', penalty: 1, tax: 15, accepts: ['pocket', 'other', 'rollover'], offered: true },
  { id: 2, kind: 'sprout', name: { en: 'Long-term saver', he: 'חיסכון ארוך טווח' }, desc: { en: 'Steady saving from pocket money, with a small price for leaving early.', he: 'חיסכון קבוע מדמי הכיס, עם מחיר קטן ליציאה מוקדמת.' },
    base: 3, term: 12, monthCap: 10000, totalCap: null, rule: 'penalty', penalty: 1, tax: 0, accepts: ['pocket', 'other'], offered: true },
  { id: 3, kind: 'pocket', name: { en: 'Pocket jar', he: 'קופת דמי כיס' }, desc: { en: 'A place for spare pocket money that can come out at any time.', he: 'מקום לעודפי דמי הכיס, שאפשר להוציא בכל זמן.' },
    base: 2.5, term: 12, monthCap: null, totalCap: null, rule: 'free', penalty: 1, tax: 0, accepts: ['pocket', 'rollover'], offered: true },
  { id: 4, kind: 'camp', name: { en: 'Holiday fund', he: 'קרן חופשה' }, desc: { en: 'Gift money put away for a year.', he: 'כסף ממתנות שנשמר לשנה.' },
    base: 4, term: 12, monthCap: null, totalCap: null, rule: 'locked', penalty: 1, tax: 10, accepts: ['pocket', 'other'], offered: false },
];
const typeRates = t => t.bonus ? x(`${pct(t.bonus)} a year for the first ${t.bonusMonths} months, then ${pct(t.base)} a year`, `${pct(t.bonus)} בשנה ב־${t.bonusMonths} החודשים הראשונים, ואחר כך ${pct(t.base)} בשנה`) : x(`${pct(t.base)} a year`, `${pct(t.base)} בשנה`);
const ruleName = r => r === 'locked' ? x('Locked', 'נעולה') : r === 'penalty' ? x('With a penalty', 'עם קנס') : x('Free', 'חופשית');
const ruleSentence = t => t.rule === 'locked' ? x('Money cannot be taken out until the plan ends.', 'אי אפשר להוציא כסף עד סוף התוכנית.') : t.rule === 'penalty' ? x(`Leaving early costs the last ${t.penalty === 1 ? 'month' : t.penalty + ' months'} of interest.`, t.penalty === 1 ? 'יציאה מוקדמת עולה את הריבית של החודש האחרון.' : `יציאה מוקדמת עולה את הריבית של ${t.penalty} החודשים האחרונים.`) : x('Money can be taken out at any time.', 'אפשר להוציא כסף בכל זמן.');
const taxSentence = t => t.tax ? x(`Tax of ${pct(t.tax)} on profit`, `מס של ${pct(t.tax)} על הרווח`) : x('No tax', 'בלי מס');

const RW = {
  on: { streaks: 1, challenges: 1, achievements: 1, forecast: 1, simulator: 1, earnings: 1, recap: 1, requests: 1 }, limit: 2000, window: 3, extra: 1000, startDay: 20,
  rules: [
    { id: 1, name: { en: 'Steady saver', he: 'חוסך מתמיד' }, who: ['yoav'], amt: 7500, months: 3, bonus: 1500, repeats: true, active: true },
    { id: 2, name: { en: 'Half a year of saving', he: 'חצי שנה של חיסכון' }, who: null, amt: 10000, months: 6, bonus: 5000, repeats: false, active: false },
  ],
  challenges: [
    { id: 1, name: { en: 'Bike lights before winter', he: 'פנסים לאופניים לפני החורף' }, who: ['yoav'], from: '2026-12-01', to: '2026-12-31', cond: { kind: 'deposit', amt: 10000, src: 'pocket', plan: 2 }, bonus: 1000, into: 2, active: true, done: {} },
    { id: 2, name: { en: 'Read three books', he: 'קריאת שלושה ספרים' }, who: null, from: '2026-11-01', to: '2026-12-31', cond: { kind: 'parent' }, bonus: 1000, active: true, done: { maya: '2026-12-04' } },
    { id: 3, name: { en: 'Hands off all autumn', he: 'סתיו בלי משיכות' }, who: null, from: '2026-09-01', to: '2026-11-30', cond: { kind: 'nowd' }, bonus: 0, active: true, done: { maya: '2026-11-30', yoav: '2026-11-30' } },
  ],
  achievements: [
    { id: 1, icon: 'lock', name: { en: 'Held to the end', he: 'עד הסוף' }, cond: { kind: 'held', count: 1 }, bonus: 0, active: true, earned: { yoav: '2026-11-30' } },
    { id: 2, icon: 'coins', name: { en: 'Interest collector', he: 'אוסף ריבית' }, cond: { kind: 'interest', amt: 2500 }, bonus: 500, active: true, earned: {} },
    { id: 3, icon: 'flag', name: { en: 'Goal reached', he: 'הגעה ליעד' }, cond: { kind: 'goals', count: 1 }, bonus: 1000, active: true, earned: {} },
    { id: 4, icon: 'flame', name: { en: 'Streak champion', he: 'אלוף הרצף' }, cond: { kind: 'streak', count: 1 }, bonus: 0, active: true, earned: {} },
    { id: 5, icon: 'calendar', name: { en: 'Always on time', he: 'תמיד בזמן' }, cond: { kind: 'ontime', day: 10, count: 3 }, bonus: 500, active: true, earned: {} },
    { id: 6, icon: 'star', name: { en: 'Super helper', he: 'עזרה מעל ומעבר' }, cond: { kind: 'parent' }, bonus: 500, active: true, hidden: true, earned: {} },
    { id: 7, icon: 'trophy', name: { en: 'Five challenges', he: 'חמישה אתגרים' }, cond: { kind: 'challenges', count: 5 }, bonus: 1000, active: false, earned: {} },
  ],
  awards: [
    { id: 1, kid: 'maya', title: { en: 'Read three books', he: 'קריאת שלושה ספרים' }, src: 'challenge', amt: 1000, status: 'waiting', date: '2026-12-04' },
    { id: 2, kid: 'yoav', title: { en: 'Held to the end', he: 'עד הסוף' }, src: 'achievement', amt: 0, status: 'none', date: '2026-11-30' },
    { id: 3, kid: 'yoav', title: { en: 'For helping in the garden', he: 'על העזרה בגינה' }, src: 'manual', amt: 500, status: 'paid', date: '2026-11-15' },
  ],
};
const FEATURES = [
  ['streaks', x => x('Streaks', 'רצפים'), x => x('Off: the kid sees no streaks and no month is counted.', 'כבוי: לא רואים רצפים ושום חודש לא נספר.')],
  ['challenges', x => x('Challenges', 'אתגרים'), x => x('Off: the kid sees no challenges and none is checked.', 'כבוי: לא רואים אתגרים ושום אתגר לא נבדק.')],
  ['achievements', x => x('Achievements', 'הישגים'), x => x('Off: the kid sees no achievements and none is awarded.', 'כבוי: לא רואים הישגים ושום הישג לא מוענק.')],
  ['forecast', x => x('Goal forecast', 'תחזית ליעד'), x => x('Off: the plan screen does not show when the goal will be reached.', 'כבוי: מסך התוכנית לא מראה מתי מגיעים ליעד.')],
  ['simulator', x => x('What-if simulator', 'סימולטור "מה אם"'), x => x('Off: the plan screen has no sliders.', 'כבוי: אין מחוונים במסך התוכנית.')],
  ['earnings', x => x('Your money worked for you', 'הכסף שלך עבד בשבילך'), x => x('Off: the kid does not see the interest breakdown.', 'כבוי: לא רואים את פירוט הריבית.')],
  ['recap', x => x('Monthly recap', 'סיכום חודשי'), x => x('Off: the recap does not open and the list of past recaps is hidden.', 'כבוי: הסיכום לא נפתח ורשימת הסיכומים מוסתרת.')],
  ['requests', x => x('Deposit requests and reminders', 'בקשות הפקדה ותזכורות'), x => x('Off: kids cannot ask, and the reminder and request rewards are hidden. Requests already waiting stay with you.', 'כבוי: אי אפשר לבקש, והתזכורת והפרסים על בקשות מוסתרים. בקשות שכבר מחכות נשארות אצלך.')],
];
const applies = (item, k) => !item.who || item.who.includes(k);
const pocketIn = (k, ym) => kidPlans(k).reduce((s, p) => s + sumKind(p, 'deposit', e => e.date.slice(0, 7) === ym && e.src === 'pocket'), 0);
// Closed months in a row, ending last month, in which the pocket-money deposits reached the rule's amount.
function streakRun(r, k) { let run = 0; for (let m = addMonths(TODAY.slice(0, 8) + '01', -1); pocketIn(k, m.slice(0, 7)) >= r.amt && run < r.months - 1; m = addMonths(m, -1)) run++; return run; }
const chProgress = (c, k) => kidPlans(k).filter(p => !c.cond.plan || p.id === c.cond.plan).reduce((s, p) => s + sumKind(p, 'deposit', e => e.date >= c.from && e.date <= c.to && (!c.cond.src || e.src === c.cond.src)), 0);
const daysLeft = c => Math.round((day(c.to) - day(TODAY)) / 864e5);
const chStatus = c => !c.active ? x('Off', 'כבוי') : c.to < TODAY ? x('Ended', 'הסתיים') : c.from > TODAY ? x('Not started yet', 'עוד לא התחיל') : daysLeft(c) === 0 ? x('Running, last day', 'פעיל, היום האחרון') : x(`Running, ${daysLeft(c)} days left`, `פעיל, נותרו ${daysLeft(c)} ימים`);
const condText = c => { const q = c.cond, pl = q.plan ? n(plan(q.plan).name) : '';
  return q.kind === 'deposit' ? x(`Deposit at least ${money(q.amt)}${q.src === 'pocket' ? ' of pocket money' : ''}${pl ? ` into ${pl}` : ''}`, `להפקיד לפחות ${money(q.amt)}${q.src === 'pocket' ? ' מדמי הכיס' : ''}${pl ? ` לתוכנית ${pl}` : ''}`)
    : q.kind === 'nowd' ? x('No early withdrawal during the period', 'בלי משיכה מוקדמת במהלך התקופה') : x('A parent decides', 'הורה מחליט'); };
const achText = a => { const q = a.cond;
  return q.kind === 'interest' ? x(`${money(q.amt)} of interest in total`, `${money(q.amt)} ריבית בסך הכול`) : q.kind === 'held' ? x('1 plan held to the end with no early withdrawal', 'תוכנית אחת שהוחזקה עד הסוף בלי משיכה מוקדמת')
    : q.kind === 'goals' ? x('1 goal reached', 'יעד אחד הושג') : q.kind === 'streak' ? x(`Streak rule ${n(RW.rules[0].name)} completed once`, `כלל הרצף ${n(RW.rules[0].name)} הושלם פעם אחת`)
    : q.kind === 'ontime' ? x(`Asked by day ${q.day} of the month in ${q.count} different months`, `בקשה עד ה־${q.day} בחודש ב־${q.count} חודשים שונים`)
    : q.kind === 'challenges' ? x(`${q.count} challenges completed`, `${q.count} אתגרים הושלמו`) : x('Awarded by a parent', 'מוענק על ידי הורה'); };
const paidBonus = (k, f = () => true) => kidPlans(k).reduce((s, p) => s + sumKind(p, 'bonus', f), 0);
const waitingBonus = k => RW.awards.filter(a => a.kid === k && a.status === 'waiting').reduce((s, a) => s + a.amt, 0);
// The most the active rules could still pay a kid next month.
const nextMax = k => RW.challenges.filter(c => c.active && c.to >= TODAY && applies(c, k) && !c.done[k]).reduce((s, c) => s + c.bonus, 0)
  + RW.achievements.filter(a => a.active && !a.earned[k]).reduce((s, a) => s + a.bonus, 0)
  + RW.rules.filter(r => r.active && applies(r, k) && streakRun(r, k) + 2 >= r.months).reduce((s, r) => s + r.bonus, 0);
const whoText = item => item.who ? item.who.map(k => n(kids[k].name)).join(', ') : x('All kids', 'כל הילדים');
const srcTag = s => ({ streak: x('Streak', 'רצף'), challenge: x('Challenge', 'אתגר'), achievement: x('Achievement', 'הישג'), manual: S.role === 'kid' ? x('Bonus from a parent', 'בונוס מהורה') : x('Bonus by hand', 'בונוס ידני') }[s]);
const awardStatus = a => ({ paid: x('Paid', 'שולם'), waiting: x('Waiting', 'מחכה'), declined: x('Declined', 'נדחה'), none: x('No bonus', 'בלי בונוס') }[a.status]);
console.assert(streakRun(RW.rules[0], 'yoav') === 1 && chProgress(RW.challenges[0], 'yoav') === pocketIn('yoav', '2026-12'), 'the streak and the challenge must match the ledger');

/* Form parts. A field keeps what was typed (S.vals) and shows its error (S.err) after a failed submit. */
const V = (name, def = '') => name in S.vals ? S.vals[name] : def;
const C = (name, def) => S.vals._ ? name in S.vals : !!def;
const errP = id => S.err[id] ? `<p class="err" id="${id}-e">${icon('alert')}<span>${S.err[id]}</span></p>` : '';
const rule = o => o.rule ? ` data-rule="${o.rule}" data-msg="${esc(o.msg)}"` : '';
const F = (name, label, o = {}) => `<div class="field"><label for="${name}">${label}</label>${o.hint ? `<span class="hint" id="${name}-h">${o.hint}</span>` : ''}
  <input id="${name}" name="${name}" type="${o.type || 'text'}" value="${o.type === 'password' ? '' : esc(V(name, o.value))}" class="${o.cls || ''}"${o.ltr ? ' dir="ltr"' : ''}${o.num ? ' inputmode="decimal" dir="ltr" autocomplete="off"' : ''}${rule(o)}${o.attrs ? ' ' + o.attrs : ''}${S.err[name] ? ' aria-invalid="true"' : ''} aria-describedby="${name}-h ${name}-e">${errP(name)}</div>`;
const Sel = (name, label, opts, o = {}) => `<div class="field"><label for="${name}">${label}</label>${o.hint ? `<span class="hint" id="${name}-h">${o.hint}</span>` : ''}
  <select id="${name}" name="${name}" class="${o.cls || ''}"${rule(o)}${o.attrs ? ' ' + o.attrs : ''}${S.err[name] ? ' aria-invalid="true"' : ''} aria-describedby="${name}-h ${name}-e">${opts.map(([v, t]) => `<option value="${v}"${String(V(name, o.value)) === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select>${errP(name)}</div>`;
const Rad = (name, legend, opts, o = {}) => `<fieldset class="field" id="${name}" name="${name}" tabindex="-1"${rule(o)}><legend>${legend}</legend>${o.hint ? `<span class="hint">${o.hint}</span>` : ''}
  ${opts.map(([v, t, d]) => `<label class="radio${d ? ' tall' : ''}"><input type="radio" name="${name}" value="${v}"${String(V(name, o.value)) === String(v) ? ' checked' : ''}${o.re ? ' data-re' : ''}><span>${t}${d ? `<small>${d}</small>` : ''}</span></label>`).join('')}${errP(name)}</fieldset>`;
const Chk = (name, label, def, hint) => `<label class="check"><input type="checkbox" name="${name}"${C(name, def) ? ' checked' : ''}><span>${label}${hint ? `<small>${hint}</small>` : ''}</span></label>`;
const Sw = (name, label, def, o = {}) => `<label class="switch"><input type="checkbox" role="switch" name="${name}"${C(name, def) ? ' checked' : ''}${o.off ? ' disabled' : ''}${o.aria ? ` aria-label="${esc(o.aria)}"` : ''}>${label}</label>`;
const moneyIn = a => a == null ? '' : (a / 100).toFixed(2).replace(/\.00$/, '');
const slim = (title, extra = '', trail) => hero(`${trail ? crumbs(trail) : ''}<h1 tabindex="-1">${title}</h1>${extra}`, 'light slim');
const empty = (title, text, btn = '') => `<div class="empty"><b>${title}</b><p>${text}</p>${btn}</div>`;
const dlgBtn = (v, label, cls = 'link') => `<button type="button" class="${cls}" data-act="dlg" data-v="${v}">${label}</button>`;
const foot = (label, keep = x('Cancel', 'ביטול')) => `<div class="acts d-foot"><button class="btn">${label}</button><button type="button" class="btn sec" data-act="dlg-close">${keep}</button></div>`;

/* Badges: sixteen emblems, one for each icon name the app offers, in the style of the plan stamps */
const starPts = (cx, cy, R, r) => Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R; return `${(cx + q * Math.cos(a)).toFixed(1)},${(cy + q * Math.sin(a)).toFixed(1)}`; }).join(' ');
const BADGE = {
  sprout: EMBLEM.sprout, coins: EMBLEM.pocket,
  'piggy-bank': f => `<rect x="13" y="33" width="5.5" height="8" rx="2" fill="${f.pale}"/><rect x="27" y="33" width="5.5" height="8" rx="2" fill="${f.pale}"/><ellipse cx="23" cy="26" rx="15" ry="11" fill="#fff"/><path d="M26 17l7-6 1 9z" fill="#fff"/><ellipse cx="38" cy="26" rx="4.5" ry="5.5" fill="${f.pale}"/><path d="M15 18.5h8" stroke="${f.deep}" stroke-width="2.6" stroke-linecap="round"/><circle cx="31" cy="23" r="1.7" fill="${f.deep}"/><path d="M8 24c-3 0-3-4 0-4" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`,
  rocket: f => `<path d="M15 25l-7 10h9zM33 25l7 10h-9z" fill="${f.pale}"/><path d="M24 5c8 6 10 15 9 26H15c-1-11 1-20 9-26z" fill="#fff"/><circle cx="24" cy="18" r="4.5" fill="${f.deep}"/><circle cx="24" cy="18" r="2" fill="${f.pale}"/><path d="M19 33h10l-5 10z" fill="${f.deep}"/>`,
  flag: f => `<path d="M15 9h23l-6 8 6 8H15z" fill="#fff"/><path d="M15 9h9v16h-9z" fill="${f.pale}"/><path d="M14 7v34" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/><path d="M8 41h12" stroke="${f.deep}" stroke-width="3.2" stroke-linecap="round"/>`,
  target: f => `<circle cx="23" cy="26" r="16" fill="#fff"/><circle cx="23" cy="26" r="11" fill="${f.pale}"/><circle cx="23" cy="26" r="6" fill="#fff"/><circle cx="23" cy="26" r="2.6" fill="${f.deep}"/><path d="M23 26L39 10M39 10h-6M39 10v6" fill="none" stroke="${f.deep}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  flame: f => `<path d="M25 5c1 9 11 12 11 23a12 12 0 0 1-24 0c0-6 3-9 5-12 1 4 3 5 5 5 0-6 0-11 3-16z" fill="#fff"/><path d="M24 24c3 3 6 6 6 10a6 6 0 0 1-12 0c0-4 3-6 6-10z" fill="${f.pale}"/><circle cx="24" cy="35" r="2.6" fill="${f.deep}"/>`,
  trophy: f => `<path d="M14 12H8c0 7 3 10 8 10M34 12h6c0 7-3 10-8 10" fill="none" stroke="${f.pale}" stroke-width="3.2" stroke-linecap="round"/><path d="M13 8h22v10a11 11 0 0 1-22 0z" fill="#fff"/><path d="M21.5 27h5v8h-5z" fill="#fff"/><path d="M14 41v-2a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v2z" fill="${f.pale}"/><polygon points="${starPts(24, 17, 5.5, 2.4)}" fill="${f.deep}"/>`,
  star: f => `<polygon points="${starPts(24, 25, 18, 8)}" fill="#fff"/><polygon points="${starPts(24, 25, 9, 4)}" fill="${f.pale}"/><circle cx="24" cy="25" r="2.4" fill="${f.deep}"/>`,
  medal: f => `<path d="M10 5h9l5 13h-9zM38 5h-9l-5 13h9z" fill="${f.pale}"/><circle cx="24" cy="29" r="12" fill="#fff"/><circle cx="24" cy="29" r="8" fill="${f.pale}"/><polygon points="${starPts(24, 29, 5.5, 2.4)}" fill="${f.deep}"/>`,
  gem: f => `<path d="M14 10h20l8 10-18 21L6 20z" fill="#fff"/><path d="M18 20l6-10 6 10z" fill="${f.pale}"/><path d="M18 20l6 21 6-21z" fill="${f.pale}"/><path d="M6 20h36M14 10l4 10M34 10l-4 10" fill="none" stroke="${f.deep}" stroke-width="1.6" stroke-linejoin="round"/>`,
  mountain: f => `<path d="M21 40l12-20 12 20z" fill="${f.pale}"/><path d="M3 40L19 13l16 27z" fill="#fff"/><path d="M19 13l-5.5 9.5 3.5 2 2-3 2 3 3.5-2z" fill="${f.pale}"/><path d="M19 13V5h7l-2 2.5 2 2.5h-7" fill="${f.deep}" stroke="${f.deep}" stroke-width="1.4" stroke-linejoin="round"/>`,
  calendar: f => `<rect x="8" y="10" width="32" height="31" rx="4" fill="#fff"/><path d="M8 14a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v6H8z" fill="${f.pale}"/><path d="M16 6v8M32 6v8" stroke="${f.deep}" stroke-width="3.2" stroke-linecap="round"/><path d="M17 30l5 5 9-10" fill="none" stroke="${f.deep}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  lock: f => `<path d="M16 22v-6a8 8 0 0 1 16 0v6" fill="none" stroke="${f.pale}" stroke-width="4.2"/><rect x="10" y="21" width="28" height="21" rx="4.5" fill="#fff"/><circle cx="24" cy="29.5" r="3.4" fill="${f.deep}"/><path d="M24 30v6" stroke="${f.deep}" stroke-width="2.8" stroke-linecap="round"/>`,
  gift: f => `<rect x="9" y="21" width="30" height="20" rx="2.5" fill="#fff"/><rect x="6" y="14" width="36" height="9" rx="2.5" fill="${f.pale}"/><path d="M21.5 14h5v27h-5z" fill="${f.deep}"/><path d="M24 14c-2-8-12-8-11-3 .6 3 6 3 11 3zM24 14c2-8 12-8 11-3-.6 3-6 3-11 3z" fill="#fff"/>`,
  crown: f => `<path d="M9 35L6 14l9 8 9-14 9 14 9-8-3 21z" fill="#fff"/><rect x="9" y="34" width="30" height="6.5" rx="2" fill="${f.pale}"/><circle cx="24" cy="26" r="3.2" fill="${f.deep}"/><circle cx="6" cy="14" r="2.8" fill="${f.pale}"/><circle cx="24" cy="8" r="2.8" fill="${f.pale}"/><circle cx="42" cy="14" r="2.8" fill="${f.pale}"/>`,
};
const ICONS = Object.keys(BADGE);
const BFAM = { sprout: 'sprout', mountain: 'sprout', calendar: 'sprout', gem: 'sprout', rocket: 'bike', flag: 'bike', target: 'bike', lock: 'bike', 'piggy-bank': 'pocket', gift: 'pocket', flame: 'pocket', medal: 'pocket', coins: 'camp', trophy: 'camp', star: 'camp', crown: 'camp' };
const GREY = { deep: '#7d8782', mid: '#c3cbc6', pale: '#e6eae7' };
const iconName = ic => ({ sprout: x('Sprout', 'נבט'), coins: x('Coins', 'מטבעות'), 'piggy-bank': x('Piggy bank', 'קופת חיסכון'), rocket: x('Rocket', 'טיל'), flag: x('Flag', 'דגל'), target: x('Target', 'מטרה'), flame: x('Flame', 'להבה'), trophy: x('Trophy', 'גביע'),
  star: x('Star', 'כוכב'), medal: x('Medal', 'מדליה'), gem: x('Gem', 'יהלום'), mountain: x('Mountain', 'הר'), calendar: x('Calendar', 'לוח שנה'), lock: x('Lock', 'מנעול'), gift: x('Gift', 'מתנה'), crown: x('Crown', 'כתר') }[ic]);
function badge(ic, size = 64, got = true) {
  const f = got ? FAM[BFAM[ic]] : GREY, bumps = Array.from({ length: 18 }, (_, i) => `<circle cx="${(36 + 30.5 * Math.cos(i * Math.PI / 9)).toFixed(1)}" cy="${(36 + 30.5 * Math.sin(i * Math.PI / 9)).toFixed(1)}" r="5.4"/>`).join('');
  return `<svg class="badge" width="${size}" height="${size}" viewBox="0 0 72 72" aria-hidden="true"><g fill="${f.mid}">${bumps}<circle cx="36" cy="36" r="31"/></g><circle cx="36" cy="36" r="27" fill="none" stroke="#fff" stroke-opacity=".55"/><g transform="translate(12 12)">${BADGE[ic](f)}</g></svg>`;
}
const ring = (f, size = 64, inner = '') => { const r = 26, c = 2 * Math.PI * r;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--t-off)" stroke-width="7"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--t-on)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(c * Math.max(.001, Math.min(1, f))).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/>${inner ? `<text x="32" y="37.5" text-anchor="middle" font-size="16" font-weight="600" fill="currentColor" direction="ltr">${inner}</text>` : ''}</svg>`; };
// A streak as a punch card: a stamped circle for each month done, a ring for the month in progress.
function punch(r, k, mini) {
  const run = streakRun(r, k), m0 = TODAY.slice(0, 8) + '01', now = pocketIn(k, TODAY.slice(0, 7)) / r.amt;
  return `<ol class="punch${mini ? ' mini' : ''}">${Array.from({ length: r.months }, (_, i) => { const st = i < run ? 'done' : i === run ? 'now' : '';
    return `<li class="${st}"><b>${st === 'done' ? icon('check') : st === 'now' ? ring(now, mini ? 30 : 56) : ''}</b><span${mini ? ' class="vh"' : ''}>${monthName(addMonths(m0, i - run))}${st === 'done' ? `, ${x('done', 'הושלם')}` : st === 'now' ? `, ${x('now', 'עכשיו')}` : ''}</span></li>`; }).join('')}</ol>`;
}

/* Shell */
function shell(route, view) {
  const kid = S.role === 'kid', signedIn = route !== '/sign-in', nav0 = signedIn && !view.bare;
  const nav = kid
    ? [['/kid', x('My savings', 'החיסכון שלי'), 'home'], ['/kid/rewards', x('Rewards', 'פרסים'), 'star'], ['/account', x('Account', 'החשבון שלי'), 'user', 1]]
    : [['/parent', x('Overview', 'סקירה'), 'home'], ['/parent/types', x('Plan types', 'סוגי תוכניות')], ['/parent/liability', x('Liability', 'התחייבויות'), 'chart'],
       ['/parent/people', x('People', 'אנשים')], ['/parent/rewards', x('Rewards', 'פרסים'), 'star'], ['/parent/security', x('Security', 'אבטחה')], ['/parent/more', x('More', 'עוד'), 'menu', 1]];
  const on = h => h === '/parent' ? /^\/parent(\/(plan|kid|request|open)\b.*)?$/.test(route) : h === '/kid' ? /^\/kid(\/plan.*)?$/.test(route) : h === '/parent/more' ? /^\/parent\/(more|types|people|security)/.test(route) : route.startsWith(h);
  const a = ([h, label, ic], tab) => `<a href="#${h}"${on(h) ? ' aria-current="page"' : ''}>${tab ? icon(ic) : ''}${label}</a>`;
  const flash = S.flash ? `<p class="flash" role="status" tabindex="-1">${icon('check')}<span>${S.flash}</span></p>` : '';
  S.flash = null;
  return `<header class="top"><div class="top-in">
    <a class="brand" href="#${signedIn ? home() : '/sign-in'}">${x('Family Bank', 'הבנק המשפחתי')}</a>
    ${nav0 ? `<nav class="nav" aria-label="${x('Main', 'ראשי')}">${nav.filter(i => !i[3]).map(i => a(i)).join('')}</nav>` : ''}
    <div class="top-end">
      <div class="lang" role="group" aria-label="${x('Language', 'שפה')}">${[['en', 'English'], ['he', 'עברית']].map(([l, t]) => `<button type="button" data-act="lang" data-v="${l}" lang="${l}" aria-pressed="${S.lang === l}">${t}</button>`).join('')}</div>
      ${signedIn ? `${nav0 ? `<a class="who" href="#/account">${n(me().name)}</a>` : ''}<a href="#/sign-in">${x('Sign out', 'יציאה')}</a>` : ''}
    </div></div></header>
  <main class="${signedIn ? (kid ? 'kid' : '') : 'signin'}">${view.full || `${view.hero}<div class="page">${flash}${view.body}</div>`}</main>
  ${nav0 ? `<nav class="tabs" aria-label="${x('Main', 'ראשי')}">${nav.filter(i => i[2]).map(i => a(i, 1)).join('')}</nav>` : ''}`;
}
const backHome = () => `<a class="btn" href="#${home()}">${S.role === 'kid' ? x('Back to my savings', 'חזרה לחיסכון שלי') : x('Back to the overview', 'חזרה לסקירה')}</a>`;
const notFound = () => ({ hero: slim(x("We can't find that", 'לא מצאנו את זה')), body: `<p class="lead muted" style="margin-block-end:24px">${x('That page or plan does not exist, or it is not yours.', 'העמוד או התוכנית לא קיימים, או שהם לא שלך.')}</p>${backHome()}` });
const loadingView = () => ({ hero: hero('<div class="sk" style="width:220px;height:30px"></div>', 'light slim'),
  body: `<p class="vh" role="status">${x('Loading…', 'טוען…')}</p><div aria-hidden="true" style="max-width:720px">${[92, 100, 74, 88, 60].map(w => `<div class="sk" style="width:${w}%"></div>`).join('')}</div>` });
const errorView = () => ({ hero: slim(x('We could not load this screen', 'לא הצלחנו לטעון את המסך')),
  body: `<div class="alert narrow" role="alert"><h2>${x('The bank did not answer', 'הבנק לא ענה')}</h2><p>${x('Nothing was changed. Check the connection and try again.', 'דבר לא השתנה. כדאי לבדוק את החיבור ולנסות שוב.')}</p></div><div class="acts"><button class="btn" data-act="retry">${x('Try again', 'ניסיון נוסף')}</button></div>` });

/* Dialogs: the native <dialog> traps focus, closes with Escape and gives focus back to what opened it */
const DLG = {}, dlgEl = document.getElementById('dlg');
function openDlg(key, arg, keep) {
  if (!DLG[key]) return;
  if (!keep) { S.err = {}; S.vals = {}; }
  S.dlg = { key, arg };
  const d = DLG[key](arg);
  if (!d) return;
  dlgEl.className = d.cls || '';
  dlgEl.setAttribute('aria-labelledby', 'dlg-t');
  dlgEl.innerHTML = `<div class="d-head"><h2 id="dlg-t">${d.title}</h2><button type="button" class="d-x" data-act="dlg-close" aria-label="${x('Close', 'סגירה')}">${icon('x')}</button></div><div class="d-body">${d.body}</div>`;
  if (!dlgEl.open) dlgEl.showModal();
  const q = s => dlgEl.querySelector(s);
  (q('[aria-invalid]') || q('[autofocus]') || q('.d-body input:not([type=radio]):not([type=checkbox]), .d-body select, .d-body textarea') || q('.d-body .btn') || q('.d-x')).focus();
  countUp();
}
dlgEl.addEventListener('close', () => { S.dlg = null; history.replaceState(null, '', '#' + S.route + (S.st ? '!' + S.st : '')); syncJump(); });
