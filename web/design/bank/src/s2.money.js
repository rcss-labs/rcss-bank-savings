/* Money actions: every one is details, review, done */
const steps = at => `<ol class="steps" style="margin-block-start:20px">${[x('Details', 'פרטים'), x('Review', 'בדיקה'), x('Done', 'בוצע')].map((s, i) => `<li class="${i < at ? 'done' : ''}"${i === at ? ' aria-current="step"' : ''}><b>${i < at ? icon('check') : i + 1}</b>${s}</li>`).join('')}</ol>`;
const flowHero = (p, title, sub, at) => S.role === 'kid'
  ? hero(`${crumbs([['/kid', x('My savings', 'החיסכון שלי')], [`/kid/plan/${p.id}`, n(p.name)]])}<div class="title">${stamp(p.kind, 64)}<div><h1 tabindex="-1">${title}</h1><p class="soft">${sub}</p></div></div>${at == null ? '' : steps(at)}`, 'light tone', tone(p))
  : hero(`${crumbs([['/parent', x('Overview', 'סקירה')], [`/parent/plan/${p.id}`, n(p.name)]])}<div class="title">${stamp(p.kind, 56)}<div><h1 tabindex="-1">${title}</h1><p class="soft">${sub}</p></div></div>${at == null ? '' : steps(at)}`);
const limits = (p, d = 0) => [p.monthCap != null && [x(`Left in ${monthName(TODAY)}`, `נותר בחודש ${monthName(TODAY)}`), money(monthLeft(p) - d)], p.totalCap != null && [x('Left in total', 'נותר בתקרה הכוללת'), money(totalLeft(p) - d)], [x('Accepts', 'מקבלת'), srcList(p)]];
// The plan beside the form: its balance before and after, the goal, and what is left of the limits.
function facts(p, from, to, rows = []) {
  const moved = from !== to, done = p.goal ? Math.min(100, Math.round(to / p.goal * 100)) : 0;
  return `<aside class="facts" style="${tone(p)}"><div class="title">${stamp(p.kind, 56)}<div><h2>${n(p.name)}</h2><p class="small muted">${n(kids[p.kid].name)}</p></div></div>
    <div class="ba"><div><span class="small muted">${moved ? x('Balance before', 'היתרה לפני') : x('Balance', 'יתרה')}</span><b>${money(from)}</b></div>
      ${moved ? `<svg class="i flip" viewBox="0 0 24 24" aria-hidden="true">${P.arrow}</svg><div class="to"><span class="small muted">${x('Balance after', 'היתרה אחרי')}</span><b>${money(to)}</b></div>` : ''}</div>
    ${p.goal ? `${track(to / p.goal, x(`${done}% of the goal`, `${done}% מהיעד`))}<p class="small muted" style="margin-block-end:12px">${x(`${pct(done)} of the ${money(p.goal)} goal`, `${pct(done)} מהיעד של ${money(p.goal)}`)}</p>` : ''}
    ${kv(rows)}</aside>`;
}
const receipt = (p, title, rows, foot, end, side) => `<div class="two form"><div class="receipt-wrap"><section class="receipt">${stamp(p.kind, 64)}<p class="small muted">${x('Family Bank', 'הבנק המשפחתי')}</p><h1 tabindex="-1">${title}</h1>${kv(rows)}
  <div class="r-end"><p class="small muted">${end ? end[0] : x('New balance', 'יתרה חדשה')}</p><p class="r-fig"${end ? '' : ` data-count="${S.receipt.from},${bal(p)}"`}>${end ? end[1] : money(bal(p))}</p><p class="small muted">${foot}</p></div></section></div>${side}</div>`;

const amtRe = /^\d+(\.\d{1,2})?$/, agorot = raw => Math.round(parseFloat(raw) * 100);
const amtErr = raw => !amtRe.test(raw) ? x('Enter an amount, for example 12.50', 'צריך להקליד סכום, למשל 12.50') : agorot(raw) === 0 ? x('The amount must be more than zero', 'הסכום צריך להיות גדול מאפס') : '';
const amtField = (label, hint, f, extra = '') => `<div class="field"><label for="amt">${label}</label><span class="hint" id="amt-h">${hint}</span>
  <input id="amt" name="amt" class="big" type="text" inputmode="decimal" dir="ltr" autocomplete="off" value="${esc(f.raw)}"${S.err.amt ? ' aria-invalid="true"' : ''} aria-describedby="amt-h amt-e">${extra}${errP('amt')}</div>`;
const noteField = (label, hint, f, max = 80) => `<div class="field"><label for="note">${label}</label><span class="hint" id="note-h">${hint}</span><input id="note" name="note" type="text" maxlength="${max}" value="${esc(f.note)}" aria-describedby="note-h"></div>`;
const srcField = (legend, p, f, gift) => `<fieldset class="field" id="src" tabindex="-1"${S.err.src ? ' aria-describedby="src-e"' : ''}><legend>${legend}</legend>
  ${p.accepts.filter(s => s !== 'rollover').map(s => `<label class="radio"><input type="radio" name="src" value="${s}"${f.src === s ? ' checked' : ''}>${s === 'pocket' ? x('Pocket money', 'דמי כיס') : gift ? x('Gift money', 'כסף ממתנה') : x('Other money, such as a gift or money earned', 'כסף אחר, כמו מתנה או כסף שהרווחת')}</label>`).join('')}${errP('src')}</fieldset>`;
const today = () => `<p class="small muted" style="margin-block-end:22px">${x(`Will be recorded today, ${date(TODAY)}`, `יירשם היום, ${date(TODAY)}`)}</p>`;
const big = a => `<strong style="font:500 24px var(--disp)">${money(a)}</strong>`;
const noteRow = f => [x('Note', 'הערה'), f.note ? `<bdi>${esc(f.note)}</bdi>` : x('None', 'אין')];
const note2 = s => s ? { en: s, he: s } : null;
// What leaves a plan when money is taken out: the penalty and the tax come out of the amount.
function takeOut(p, amt, waive) {
  const b = bal(p), pen = p.status === 'active' && p.rule === 'penalty' ? Math.min(amt, p.entries.filter(e => e.kind === 'interest').at(-1)?.amt ?? 0) : 0;
  const part = b ? Math.round(profit(p) * amt / b) : 0, fullTax = taxOn(p, Math.max(0, part - pen)), tax = waive ? 0 : fullTax;
  return { before: b, after: b - amt, pen, part, tax, fullTax, cash: amt - pen - tax };
}
const pendingIn = p => requests.filter(r => r.plan === p.id).reduce((s, r) => s + r.amt, 0);
const roomToAsk = p => Math.min(monthLeft(p) ?? Infinity, totalLeft(p) ?? Infinity) - pendingIn(p);
const targets = p => plans.filter(q => q !== p && q.kid === p.kid && q.status === 'active' && q.accepts.includes('rollover'));
const refused = () => x('This cannot be recorded', 'אי אפשר לרשום את זה');
const whole = p => `<p style="margin-block-start:8px"><button type="button" class="link" data-act="whole" data-v="${moneyIn(bal(p))}">${x('Whole balance', 'כל היתרה')}, ${money(bal(p))}</button></p>`;
const overBal = (p, amt) => amt > bal(p) ? x(`The amount is more than the plan's balance (${money(bal(p))})`, `הסכום גבוה מיתרת התוכנית (${money(bal(p))})`) : '';
const taxRow = p => [x('Tax', 'מס'), p.tax ? x(`${pct(p.tax)} of the profit`, `${pct(p.tax)} מהרווח`) : x('None', 'אין')];
const stNote = [x => x('Note (optional)', 'הערה (לא חובה)'), x => x('Shown next to the entry on the statement', 'מופיעה ליד הרשומה בדף התנועות')];

const FLOWS = {
  deposit: {
    title: ['Record a deposit', 'הפקדה'], sub: (p, k) => x(`Into ${n(p.name)}, ${k}`, `לתוכנית ${n(p.name)}, ${k}`), review: ['Check the deposit', 'בדיקת ההפקדה'], save: ['Record the deposit', 'רישום ההפקדה'], done: ['Deposit recorded', 'ההפקדה נרשמה'], again: ['Record another deposit', 'הפקדה נוספת'],
    can: p => p.status !== 'active' ? [x('Deposits are not possible in this plan', 'אי אפשר להפקיד לתוכנית הזו'), x('The plan has ended.', 'התוכנית הסתיימה.')]
      : p.accepts.every(s => s === 'rollover') ? [x('Deposits are not possible in this plan', 'אי אפשר להפקיד לתוכנית הזו'), x('This plan only receives money moved from another plan, so it has no ordinary deposit.', 'התוכנית הזו מקבלת רק כסף שהועבר מתוכנית אחרת, ולכן אין בה הפקדה רגילה.')] : null,
    blank: () => ({ raw: '', amt: 0, src: '', date: TODAY, note: '' }), sample: () => ({ raw: '40', amt: 4000, src: 'pocket', date: TODAY, note: x('Chores this week', 'מטלות השבוע') }),
    fields(p, f) { const min = TODAY.slice(0, 8) + '01';
      return `${amtField(x('Amount in shekels', 'סכום בשקלים'), x('For example 40 or 12.50', 'למשל 40 או 12.50'), f)}${srcField(x('Where the money comes from', 'מקור הכסף'), p, f)}
        <div class="field"><label for="date">${x('Date of the deposit', 'תאריך ההפקדה')}</label><span class="hint" id="date-h">${x(`From ${date(min)} to today`, `מ־${date(min)} ועד היום`)}</span>
          <input id="date" name="date" type="date" min="${min}" max="${TODAY}" value="${f.date}" style="max-width:240px"${S.err.date ? ' aria-invalid="true"' : ''} aria-describedby="date-h date-e">${errP('date')}</div>
        ${noteField(stNote[0](x), stNote[1](x), f)}`; },
    check(p, d) { const e = {}, raw = d.amt.trim(), amt = agorot(raw), ml = monthLeft(p), tl = totalLeft(p), min = TODAY.slice(0, 8) + '01';
      if (amtErr(raw)) e.amt = amtErr(raw);
      else if (ml != null && amt > ml) e.amt = x(`This plan can take ${money(ml)} more in ${monthName(TODAY)}. Enter ${money(ml)} or less`, `התוכנית יכולה לקבל עוד ${money(ml)} בחודש ${monthName(TODAY)}. צריך להקליד ${money(ml)} או פחות`);
      else if (tl != null && amt > tl) e.amt = x(`This plan can take ${money(tl)} more in total. Enter ${money(tl)} or less`, `התוכנית יכולה לקבל עוד ${money(tl)} בסך הכול. צריך להקליד ${money(tl)} או פחות`);
      if (!d.src) e.src = x('Choose where the money comes from', 'צריך לבחור את מקור הכסף');
      if (!d.date || d.date < min || d.date > TODAY) e.date = x(`Choose a date from ${date(min)} to today`, `צריך לבחור תאריך מ־${date(min)} ועד היום`);
      return [e, { raw, amt, src: d.src || '', date: d.date, note: d.note.trim() }]; },
    calc: (p, f) => ({ before: bal(p), after: bal(p) + f.amt, facts: limits(p, f.amt) }),
    rows: (p, f, o, k) => [[x('Into', 'לתוכנית'), `${n(p.name)}, ${k}`], [x('Amount', 'סכום'), big(f.amt)], [x('Source', 'מקור'), srcName(f.src)], [x('Date', 'תאריך'), date(f.date)], noteRow(f)],
    commit: (p, f) => p.ev[p.ev.push(dep(f.date, f.amt, f.src, TAMAR, note2(f.note))) - 1],
  },
  withdraw: {
    title: ['Withdraw early', 'משיכה מוקדמת'], sub: (p, k) => x(`From ${n(p.name)}, ${k}`, `מהתוכנית ${n(p.name)}, ${k}`), review: ['Check the withdrawal', 'בדיקת המשיכה'], save: ['Record the withdrawal', 'רישום המשיכה'], done: ['Withdrawal recorded', 'המשיכה נרשמה'],
    can: p => p.status !== 'active' ? [refused(), x('Only an active plan can be withdrawn from early. A plan that has ended is paid out or moved.', 'משיכה מוקדמת אפשרית רק מתוכנית פעילה. תוכנית שהסתיימה נפדית או מועברת.')]
      : p.rule === 'locked' ? [refused(), x(`This plan is locked until ${date(p.ends)}. Money cannot be taken out until the plan ends.`, `התוכנית נעולה עד ${date(p.ends)}. אי אפשר להוציא כסף עד סוף התוכנית.`)] : null,
    blank: () => ({ raw: '', amt: 0, note: '' }), sample: () => ({ raw: '50', amt: 5000, note: x('For a school trip', 'לטיול של בית הספר') }),
    fields: (p, f) => `${amtField(x('Amount to take out of the plan (₪)', 'סכום להוצאה מהתוכנית (₪)'), x('The penalty and tax come out of this amount', 'הקנס והמס יורדים מהסכום הזה'), f, whole(p))}${noteField(stNote[0](x), stNote[1](x), f)}${today()}`,
    side: p => [[x('Early withdrawal', 'משיכה מוקדמת'), p.rule === 'penalty' ? x("Loses the last month's interest", 'מפסידים את הריבית של החודש האחרון') : x('Any time, no penalty', 'בכל זמן, בלי קנס')], taxRow(p)],
    check(p, d) { const raw = d.amt.trim(), amt = agorot(raw), e = {}; if (amtErr(raw) || overBal(p, amt)) e.amt = amtErr(raw) || overBal(p, amt); return [e, { raw, amt, note: d.note.trim() }]; },
    calc: (p, f) => takeOut(p, f.amt),
    rows: (p, f, o) => [[x('Taken out of the plan', 'יוצא מהתוכנית'), money(f.amt)], [`${x('Penalty', 'קנס')}<span class="row-sub">${x('Interest the plan forfeits for leaving early', 'ריבית שהתוכנית מפסידה על יציאה מוקדמת')}</span>`, money(-o.pen)],
      p.tax ? [`${x('Tax', 'מס')}<span class="row-sub">${x(`Charged on a profit part of ${money(o.part)}`, `מחושב על חלק רווח של ${money(o.part)}`)}</span>`, money(-o.tax)] : null, [x('Cash to hand over', 'מזומן למסירה'), big(o.cash)], noteRow(f)],
    commit: (p, f, o) => p.ev[p.ev.push({ date: TODAY, amt: -f.amt, kind: 'withdrawal', by: TAMAR, note: { en: `${f.note ? f.note + '. ' : ''}Penalty ${money(o.pen, 'en')}, cash handed over ${money(o.cash, 'en')}`, he: `${f.note ? f.note + '. ' : ''}קנס ${money(o.pen, 'he')}, נמסרו ${money(o.cash, 'he')} במזומן` } }) - 1],
    foot: (p, f, o, k) => x(`Hand over ${money(o.cash)} in cash to ${k}.`, `צריך למסור ל${k} ${money(o.cash)} במזומן.`),
  },
  payout: {
    title: ['Pay out a plan', 'פדיון תוכנית'], sub: (p, k) => `${n(p.name)}, ${k}`, review: ['Check the payout', 'בדיקת הפדיון'], save: ['Record the payout', 'רישום הפדיון'], done: ['Payout recorded', 'הפדיון נרשם'],
    can: p => p.status === 'matured' && bal(p) > 0 ? null : [refused(), x('Only a matured plan can be paid out. This plan has not matured yet, or has no money left.', 'אפשר לפדות רק תוכנית שהסתיימה. התוכנית הזו עוד לא הסתיימה, או שלא נשאר בה כסף.')],
    blank: p => ({ raw: moneyIn(bal(p)), amt: bal(p), note: '' }), sample: p => ({ raw: moneyIn(bal(p)), amt: bal(p), note: '' }),
    fields: (p, f) => `${amtField(x('Amount to pay out (₪)', 'סכום לפדיון (₪)'), x('Starts as the whole balance. Type less to pay out only part of it', 'מתחיל ככל היתרה. אפשר להקליד פחות כדי לפדות רק חלק'), f)}${noteField(stNote[0](x), stNote[1](x), f)}${today()}`,
    side: p => [[x('Ended', 'הסתיימה'), date(p.ends)], [x('Profit', 'רווח'), money(profit(p))], taxRow(p)],
    check(p, d) { const raw = d.amt.trim(), amt = agorot(raw), e = {}; if (amtErr(raw) || overBal(p, amt)) e.amt = amtErr(raw) || overBal(p, amt); return [e, { raw, amt, note: d.note.trim() }]; },
    calc(p, f) { const o = takeOut(p, f.amt); if (!o.after) o.warn = x('This closes the plan.', 'הפעולה סוגרת את התוכנית.'); return o; },
    rows: (p, f, o) => [[x('Paid out', 'נפדה'), money(f.amt)], p.tax ? [`${x('Tax', 'מס')}<span class="row-sub">${x(`Charged on a profit part of ${money(o.part)}`, `מחושב על חלק רווח של ${money(o.part)}`)}</span>`, money(-o.tax)] : null, [x('Cash to hand over', 'מזומן למסירה'), big(o.cash)], noteRow(f)],
    commit(p, f, o) { if (!o.after) p.status = 'closed';
      return p.ev[p.ev.push({ date: TODAY, amt: -f.amt, kind: 'payout', by: TAMAR, note: { en: `${f.note ? f.note + '. ' : ''}Tax ${money(o.tax, 'en')}, cash handed over ${money(o.cash, 'en')}`, he: `${f.note ? f.note + '. ' : ''}מס ${money(o.tax, 'he')}, נמסרו ${money(o.cash, 'he')} במזומן` } }) - 1]; },
    foot: (p, f, o, k) => x(`Hand over ${money(o.cash)} in cash to ${k}.`, `צריך למסור ל${k} ${money(o.cash)} במזומן.`),
  },
  rollover: {
    title: ['Move to another plan', 'העברה לתוכנית אחרת'], sub: (p, k) => x(`From ${n(p.name)}, ${k}`, `מהתוכנית ${n(p.name)}, ${k}`), review: ['Check the move', 'בדיקת ההעברה'], save: ['Record the move', 'רישום ההעברה'], done: ['Money moved', 'הכסף הועבר'],
    can: p => !(p.status === 'matured' && bal(p) > 0) ? [refused(), x('This plan has not matured yet, or has no money left.', 'התוכנית הזו עוד לא הסתיימה, או שלא נשאר בה כסף.')]
      : targets(p).length ? null : [x('There is no plan to move the money into', 'אין תוכנית שאפשר להעביר אליה את הכסף'), x('A rollover goes into another active plan that accepts moved money. Open one first, then come back.', 'העברה נכנסת לתוכנית פעילה אחרת שמקבלת כסף מועבר. צריך לפתוח תוכנית כזו ואז לחזור.')],
    blank: p => ({ raw: moneyIn(bal(p)), amt: bal(p), to: '', tax: 'charge' }), sample: p => ({ raw: moneyIn(bal(p)), amt: bal(p), to: '3', tax: 'charge' }),
    fields(p, f) { const o = takeOut(p, f.amt || bal(p)), w = takeOut(p, f.amt || bal(p), true);
      return `${amtField(x('Amount to move (₪)', 'סכום להעברה (₪)'), x('Starts as the whole balance. If you type less, the rest stays in this plan', 'מתחיל ככל היתרה. אם מקלידים פחות, השאר נשאר בתוכנית הזו'), f)}
      <fieldset class="field" id="to" tabindex="-1"><legend>${x('Into plan', 'לתוכנית')}</legend><span class="hint">${x("The new plan's caps and accepted sources apply", 'התקרות ומקורות הכסף של התוכנית החדשה חלים')}</span>
        ${targets(p).map(q => `<label class="radio tall"><input type="radio" name="to" value="${q.id}"${+f.to === q.id ? ' checked' : ''}>${stamp(q.kind, 32)}<span>${n(q.name)}<small>${x(`Balance ${money(bal(q))}`, `יתרה ${money(bal(q))}`)}${q.monthCap != null ? x(`, ${money(monthLeft(q))} left this month`, `, נותרו ${money(monthLeft(q))} החודש`) : x(', no limits', ', בלי תקרות')}</small></span></label>`).join('')}${errP('to')}</fieldset>
      <fieldset class="field"><legend>${x('What to do about the tax', 'מה עושים עם המס')}</legend>
        <label class="radio tall"><input type="radio" name="tax" value="charge"${f.tax === 'charge' ? ' checked' : ''}><span>${x('Charge tax', 'גביית המס')}<small>${x(`Tax ${money(o.tax)}. The new plan receives ${money(o.cash)}.`, `מס ${money(o.tax)}. התוכנית החדשה מקבלת ${money(o.cash)}.`)}</small></span></label>
        <label class="radio tall"><input type="radio" name="tax" value="waive"${f.tax === 'waive' ? ' checked' : ''}><span>${x('Waive the tax', 'ויתור על המס')}<small>${x(`The tax is forgiven for good (${money(o.tax)}). The new plan receives ${money(w.cash)}.`, `המס נמחל לתמיד (${money(o.tax)}). התוכנית החדשה מקבלת ${money(w.cash)}.`)}</small></span></label></fieldset>${today()}`; },
    side: p => [[x('Ended', 'הסתיימה'), date(p.ends)], [x('Profit', 'רווח'), money(profit(p))], taxRow(p)],
    check(p, d) { const raw = d.amt.trim(), amt = agorot(raw), e = {}, q = plan(d.to), f = { raw, amt, to: d.to || '', tax: d.tax || 'charge' };
      if (amtErr(raw) || overBal(p, amt)) e.amt = amtErr(raw) || overBal(p, amt);
      if (!q) e.to = x('Choose a plan', 'צריך לבחור תוכנית');
      else if (!e.amt && takeOut(p, amt, f.tax === 'waive').cash > Math.min(monthLeft(q) ?? Infinity, totalLeft(q) ?? Infinity)) e.to = x(`The plan ${n(q.name)} cannot take this amount: it is more than the plan allows.`, `התוכנית ${n(q.name)} לא יכולה לקבל את הסכום הזה: הוא גבוה ממה שהתוכנית מאפשרת.`);
      return [e, f]; },
    calc: (p, f) => takeOut(p, f.amt, f.tax === 'waive'),
    rows: (p, f, o) => [[x('Leaves this plan', 'יוצא מהתוכנית הזו'), money(f.amt)], f.tax === 'waive' ? [x('Tax waived for good', 'מס שנמחל לתמיד'), money(o.fullTax)] : [x('Tax', 'מס'), money(-o.tax)],
      [x('The new plan receives', 'התוכנית החדשה מקבלת'), big(o.cash)], [x('Into plan', 'לתוכנית'), n(plan(f.to).name)], [x('Stays in this plan', 'נשאר בתוכנית הזו'), money(o.after)]],
    commit(p, f, o) { const q = plan(f.to); if (!o.after) p.status = 'closed';
      q.ev.push({ ...dep(TODAY, o.cash, 'rollover', TAMAR, { en: `Moved from ${p.name.en}`, he: `הועבר מהתוכנית ${p.name.he}` }), uid: ++UID }); ledger(q);
      return p.ev[p.ev.push({ date: TODAY, amt: -f.amt, kind: 'rollover_out', by: TAMAR, note: { en: `Into ${q.name.en}${o.tax ? `. Tax ${money(o.tax, 'en')}` : ''}`, he: `לתוכנית ${q.name.he}${o.tax ? `. מס ${money(o.tax, 'he')}` : ''}` } }) - 1]; },
    foot: (p, f, o) => x(`Moved ${money(o.cash)} into ${n(plan(f.to).name)}.`, `${money(o.cash)} הועברו לתוכנית ${n(plan(f.to).name)}.`),
  },
  bonus: {
    title: ['Record a bonus', 'מתן בונוס'], sub: (p, k) => x(`Into ${n(p.name)}, ${k}`, `לתוכנית ${n(p.name)}, ${k}`), review: ['Check the bonus', 'בדיקת הבונוס'], save: ['Record the bonus', 'רישום הבונוס'], done: ['Bonus recorded', 'הבונוס נרשם'],
    can: p => p.status === 'active' ? null : [refused(), x('A bonus can be recorded only on an active plan.', 'אפשר לרשום בונוס רק בתוכנית פעילה.')],
    blank: () => ({ raw: '', amt: 0, note: '' }), sample: () => ({ raw: '5', amt: 500, note: x('For tidying the whole room', 'על סידור כל החדר') }),
    fields: (p, f) => `${amtField(x('Amount (₪)', 'סכום (₪)'), x('For example 5 or 12.50', 'למשל 5 או 12.50'), f)}${noteField(x('Note (optional)', 'הערה (לא חובה)'), x('The kid sees this on the entry. Up to 500 characters.', 'הילד רואה את זה ברשומה. עד 500 תווים.'), f, 500)}${today()}
      <p class="note" style="margin-block-end:24px">${x(`A bonus is money from the bank. It counts as profit and is taxed when taken out, and it does not count toward the monthly minimum, streaks, challenges or deposit limits. A bonus recorded by hand is paid at once and counts toward the monthly bonus limit of ${n(kids[p.kid].name)}.`,
        `בונוס הוא כסף מהבנק. הוא נחשב רווח וממוסה כשמוציאים אותו, והוא לא נספר למינימום החודשי, לרצפים, לאתגרים או לתקרות ההפקדה. בונוס שנרשם ידנית משולם מיד ונספר בתקרת הבונוסים החודשית של ${n(kids[p.kid].name)}.`)}</p>`,
    side: p => [[x('Monthly bonus limit', 'תקרת בונוסים חודשית'), money(kids[p.kid].limit)], [x(`Bonuses paid in ${monthName(TODAY)}`, `בונוסים ששולמו בחודש ${monthName(TODAY)}`), money(paidBonus(p.kid, thisMonth))]],
    check(p, d) { const raw = d.amt.trim(), e = {}; if (amtErr(raw)) e.amt = amtErr(raw); return [e, { raw, amt: agorot(raw), note: d.note.trim() }]; },
    calc: (p, f) => ({ before: bal(p), after: bal(p) + f.amt }),
    rows: (p, f, o) => [[x('Balance today', 'היתרה היום'), money(o.before)], [x('Bonus', 'בונוס'), big(f.amt)], noteRow(f)],
    commit(p, f) { RW.awards.push({ id: RW.awards.length + 1, kid: p.kid, title: note2(f.note) || { en: 'Bonus by hand', he: 'בונוס ידני' }, src: 'manual', amt: f.amt, status: 'paid', date: TODAY });
      return p.ev[p.ev.push({ date: TODAY, amt: f.amt, kind: 'bonus', by: TAMAR, note: note2(f.note) }) - 1]; },
  },
  reverse: {
    arg: true, title: ['Reverse an entry', 'ביטול רשומה'], sub: (p, k) => x(`In ${n(p.name)}, ${k}`, `בתוכנית ${n(p.name)}, ${k}`), review: ['Check the reversal', 'בדיקת הביטול'], save: ['Reverse the entry', 'ביטול הרשומה'], done: ['Entry reversed', 'הרשומה בוטלה'],
    ctx: (p, id) => p.entries.find(e => e.id === +id && (e.kind === 'deposit' || e.kind === 'bonus') && !e.reversed),
    can(p, id) { const e = this.ctx(p, id);
      return e.src === 'rollover' ? [refused(), x('A deposit that came from a rollover cannot be reversed on its own. Reverse the payout it came from.', 'אי אפשר לבטל לבד הפקדה שהגיעה מהעברה. צריך לבטל את הפדיון שממנו היא הגיעה.')]
        : bal(p) - e.amt < 0 ? [refused(), x('The money from this entry has already been used, so reversing it would take the balance below zero.', 'הכסף מהרשומה הזו כבר נוצל, ולכן ביטול שלה יוריד את היתרה מתחת לאפס.')] : null; },
    blank: () => ({ note: '' }), sample: () => ({ note: x('Entered on the wrong plan', 'נרשמה בתוכנית הלא נכונה') }),
    fields(p, f, id) { const e = this.ctx(p, id);
      return `<h2 style="font:600 16px var(--text);margin-block-end:8px">${x('The entry to reverse', 'הרשומה לביטול')}</h2><div class="entry">${kv([[x('Date', 'תאריך'), date(e.date)], [x('Kind', 'סוג'), e.kind === 'bonus' ? x('Bonus', 'בונוס') : `${x('Deposit', 'הפקדה')}, ${srcName(e.src).toLowerCase()}`], [x('Amount', 'סכום'), money(e.amt)], e.note && [x('Note', 'הערה'), n(e.note)], [x('Recorded by', 'נרשמה על ידי'), n(e.by)]])}</div>
        ${noteField(x('Reason (optional)', 'סיבה (לא חובה)'), x('Shown next to the reversal on the statement', 'מופיעה ליד הביטול בדף התנועות'), f)}
        <p class="note" style="margin-block-end:24px">${x('Interest already credited is not recalculated. An entry can be reversed only once.', 'ריבית שכבר נזקפה לא מחושבת מחדש. אפשר לבטל רשומה רק פעם אחת.')}</p>`; },
    check: (p, d) => [{}, { note: d.note.trim() }],
    calc(p, f, id) { const e = this.ctx(p, id); return { before: bal(p), after: bal(p) - e.amt, e: { ...e } }; },
    rows: (p, f, o) => [[o.e.kind === 'bonus' ? x('Bonus cancelled', 'בונוס שמבוטל') : x('Deposit cancelled', 'הפקדה שמבוטלת'), big(-o.e.amt)], [x('Entry date', 'תאריך הרשומה'), date(o.e.date)], [x('Reason', 'סיבה'), f.note ? `<bdi>${esc(f.note)}</bdi>` : x('None', 'אין')]],
    commit(p, f, o) { p.ev.find(v => v.uid === o.e.uid).reversed = true;
      return p.ev[p.ev.push({ date: TODAY, amt: -o.e.amt, kind: 'reversal', of: o.e.kind, by: TAMAR, note: note2(f.note) }) - 1]; },
  },
  ask: {
    kid: true, title: ['Ask to deposit', 'בקשת הפקדה'], sub: p => x(`Into ${n(p.name)}`, `לתוכנית ${n(p.name)}`), review: ['Check your request', 'בדיקת הבקשה'], save: ['Send the request', 'שליחת הבקשה'], done: ['Your request was sent', 'הבקשה נשלחה'], again: ['Ask again', 'בקשה נוספת'],
    can: p => p.status !== 'active' ? [x('This plan has ended', 'התוכנית הזו הסתיימה'), x('You cannot ask to deposit in this plan any more.', 'כבר אי אפשר לבקש להפקיד לתוכנית הזו.')]
      : p.accepts.every(s => s === 'rollover') ? [x('Nothing to ask for here', 'אין כאן מה לבקש'), x('This plan does not take pocket money or gift money, so there is nothing to ask for.', 'התוכנית הזו לא מקבלת דמי כיס או כסף ממתנה, ולכן אין מה לבקש.')] : null,
    blank: () => ({ raw: '', amt: 0, src: '', note: '' }), sample: () => ({ raw: '20', amt: 2000, src: 'pocket', note: x('From my allowance', 'מדמי הכיס שלי') }),
    fields: (p, f) => `${amtField(x('How much to deposit', 'כמה להפקיד'), isFinite(roomToAsk(p)) ? x(`Room left to ask: ${money(roomToAsk(p))}`, `אפשר לבקש עוד: ${money(roomToAsk(p))}`) : x('For example 20 or 12.50', 'למשל 20 או 12.50'), f)}${srcField(x('From which money?', 'מאיזה כסף?'), p, f, 1)}
      ${noteField(x('Note for a parent (optional)', 'הערה להורה (לא חובה)'), x('Up to 200 characters', 'עד 200 תווים'), f, 200)}<p class="note" style="margin-block-end:24px">${x('A parent has to approve this. It counts once it is deposited.', 'הורה צריך לאשר את הבקשה. היא נספרת רק אחרי שהכסף הופקד.')}</p>`,
    check(p, d) { const raw = d.amt.trim(), amt = agorot(raw), e = {};
      if (amtErr(raw)) e.amt = amtErr(raw); else if (amt > roomToAsk(p)) e.amt = x(`You can ask for up to ${money(roomToAsk(p))}`, `אפשר לבקש עד ${money(roomToAsk(p))}`);
      if (!d.src) e.src = x('Choose which money it comes from', 'צריך לבחור מאיזה כסף');
      return [e, { raw, amt, src: d.src || '', note: d.note.trim() }]; },
    side: p => [p.monthCap != null && [x(`Left in ${monthName(TODAY)}`, `נותר בחודש ${monthName(TODAY)}`), money(monthLeft(p))], pendingIn(p) ? [x('Already waiting for a parent', 'כבר מחכה להורה'), money(pendingIn(p))] : null],
    calc: p => ({ before: bal(p), after: bal(p) }),
    rows: (p, f) => [[x('Into', 'לתוכנית'), n(p.name)], [x('Amount', 'סכום'), big(f.amt)], [x('From', 'מתוך'), f.src === 'pocket' ? x('Pocket money', 'דמי כיס') : x('Gift money', 'כסף ממתנה')], noteRow(f)],
    commit(p, f) { requests.push({ id: Math.max(0, ...requests.map(r => r.id)) + 10, kid: p.kid, plan: p.id, amt: f.amt, src: f.src, on: TODAY, note: note2(f.note) || { en: 'No note', he: 'בלי הערה' } }); },
    end: (p, f) => [x('Waiting for a parent', 'מחכה לאישור של הורה'), money(f.amt)], foot: () => x('A parent has to approve this. It counts once it is deposited.', 'הורה צריך לאשר את הבקשה. היא נספרת רק אחרי שהכסף הופקד.'),
  },
};

function flowPage(pid, key, a, b) {
  const p = plan(pid), Fl = FLOWS[key], kid = S.role === 'kid';
  if (!p || !Fl || !!Fl.kid !== kid || (kid && p.kid !== 'yoav')) return notFound();
  const arg = Fl.arg ? a || '' : '', step = Fl.arg ? b : a, back = `/${S.role}/plan/${p.id}`, base = `${back}/${key}${arg ? '/' + arg : ''}`, k = n(kids[p.kid].name);
  if ((!Fl.arg && b) || (step && !['edit', 'review', 'done'].includes(step))) return notFound();
  const top = at => flowHero(p, x(...Fl.title), Fl.sub(p, k), at);
  if (step === 'done') { const r = S.receipt;
    if (!r || r.flow !== base) return Fl.arg ? back : base;
    return { hero: top(3), body: `<div class="enter">${receipt(p, x(...Fl.done), Fl.rows(p, r.f, r.o, k), Fl.foot ? Fl.foot(p, r.f, r.o, k) : x(`Entry ${ltr(r.id)}, recorded by ${n(TAMAR)} on ${date(TODAY)}`, `רשומה ${ltr(r.id)}, נרשמה על ידי ${n(TAMAR)} ב־${date(TODAY)}`), Fl.end?.(p, r.f), facts(p, r.from, bal(p), kid ? [] : limits(p)))}
      <div class="acts" style="margin-block-start:36px"><a class="btn" href="#${back}">${x('Back to the plan', 'חזרה לתוכנית')}</a>${Fl.again ? `<a class="btn sec" href="#${base}">${x(...Fl.again)}</a>` : ''}</div></div>` }; }
  if (Fl.arg && !Fl.ctx(p, arg)) return notFound();
  const no = Fl.can(p, arg);
  if (no) return { hero: top(null), body: `<div class="narrow"><div class="alert" role="alert"><h2>${no[0]}</h2><p>${no[1]}</p></div><a class="btn" href="#${back}">${x('Back to the plan', 'חזרה לתוכנית')}</a></div>` };
  const mine = S.flow && S.flow.key === key && S.flow.plan === p.id && S.flow.arg === arg;
  if (!mine || (!step && S.route !== base)) S.flow = { key, plan: p.id, arg, f: step === 'review' ? Fl.sample(p, arg) : Fl.blank(p, arg) };
  const f = S.flow.f, list = Object.entries(S.err).filter(([id]) => id !== 'save');
  if (step === 'review') { const o = Fl.calc(p, f, arg);
    return { hero: top(1), body: `<div class="two form enter"><div>
      ${S.err.save ? `<div class="alert" role="alert" tabindex="-1"><h2>${x('It is not certain that this was recorded', 'לא בטוח שהפעולה נרשמה')}</h2><p>${kid ? x('Look at your requests before you try again.', 'כדאי לבדוק את הבקשות שלך לפני שמנסים שוב.') : x("Before trying again, check the plan's statement.", 'לפני שמנסים שוב, כדאי לבדוק את דף התנועות של התוכנית.')}</p></div>` : ''}
      <section class="sheet slip"><div class="sec-h"><h2>${x(...Fl.review)}</h2><a href="#${base}/edit">${x('Change', 'שינוי')}</a></div>${kv(Fl.rows(p, f, o, k))}</section>
      ${o.warn ? `<p class="note" style="margin-block-start:16px">${o.warn}</p>` : ''}
      <div class="acts" style="margin-block-start:28px"><button class="btn" data-act="save">${x(...Fl.save)}</button><a class="btn sec" href="#${base}/edit">${x('Back to details', 'חזרה לפרטים')}</a></div></div>
      ${facts(p, o.before, o.after, o.facts || [])}</div>` }; }
  return { hero: top(0), body: `<div class="two form enter"><form data-form="flow" novalidate>
    ${list.length ? `<div class="alert" role="alert" tabindex="-1" id="summary"><h2>${x(`${list.length === 1 ? 'One field needs' : list.length + ' fields need'} fixing`, list.length === 1 ? 'צריך לתקן שדה אחד' : `צריך לתקן ${list.length} שדות`)}</h2>
      <ul>${list.map(([id, m]) => `<li><a href="#" data-act="goto" data-v="${id}">${m}</a></li>`).join('')}</ul></div>` : ''}
    ${Fl.fields(p, f, arg)}<div class="acts"><button class="btn">${x('Continue to review', 'המשך לבדיקה')}</button><a class="btn sec" href="#${back}">${x('Cancel', 'ביטול')}</a></div>
  </form>${facts(p, bal(p), bal(p), Fl.side ? Fl.side(p) : limits(p))}</div>` };
}
// Records the action that is on the review step and shows its receipt.
function saveFlow() {
  const { key, plan: pid, arg, f } = S.flow, p = plan(pid), Fl = FLOWS[key], base = `/${S.role}/plan/${p.id}/${key}${arg ? '/' + arg : ''}`;
  const o = Fl.calc(p, f, arg), from = bal(p), ev = Fl.commit(p, f, o);
  if (ev) ev.uid = ++UID;
  ledger(p);
  S.receipt = { flow: base, from, f, o, id: ev ? p.entries.find(q => q.uid === ev.uid).id : 0 };
  S.flow = null; go(base + '/done');
}
console.assert(takeOut(plan(4), bal(plan(4))).cash + takeOut(plan(4), bal(plan(4))).tax === bal(plan(4)), 'a payout must split into cash and tax');

/* Approve a request: the review is the request itself */
function request(id, step) {
  const mine = S.receipt && S.receipt.req === +id, r = mine ? S.receipt.r : requests.find(q => q.id === +id);
  if (!r) return notFound();
  if (step && !mine) return `/parent/request/${id}`;
  const p = plan(r.plan), kid = kids[r.kid], k = n(kid.name);
  const top = flowHero(p, x('Approve a request', 'אישור בקשה'), x(`${k} asks to deposit into ${n(p.name)}`, `${k} ${kid.asks} להפקיד לתוכנית ${n(p.name)}`));
  const rows = [[x('Plan', 'תוכנית'), `${n(p.name)}, ${k}`], [x('Amount', 'סכום'), big(r.amt)], [x('Source', 'מקור'), srcName(r.src)], [x('Note', 'הערה'), `<bdi>${n(r.note)}</bdi>`]];
  if (step === 'done') return { hero: top, body: `<div class="enter">${receipt(p, x('Request approved, deposit recorded', 'הבקשה אושרה וההפקדה נרשמה'), rows,
      x(`Entry ${ltr(S.receipt.id)}. Recording it does not move any cash: collecting ${money(r.amt)} from ${k} is up to you`, `רשומה ${ltr(S.receipt.id)}. הרישום לא מעביר כסף בפועל: את ${money(r.amt)} צריך לקבל מ${k}`), null, facts(p, S.receipt.from, bal(p), limits(p)))}
    <div class="acts" style="margin-block-start:36px"><a class="btn" href="#/parent">${x('Back to the overview', 'חזרה לסקירה')}</a><a class="btn sec" href="#/parent/plan/${p.id}">${x('See the statement', 'לדף התנועות')}</a></div></div>` };
  if (step) return notFound();
  return { hero: top, body: `<div class="two form"><div>
    ${S.err.save ? `<div class="alert" role="alert" tabindex="-1"><h2>${x('It is not certain that this was recorded', 'לא בטוח שהפעולה נרשמה')}</h2><p>${x("Before trying again, check the plan's statement.", 'לפני שמנסים שוב, כדאי לבדוק את דף התנועות של התוכנית.')}</p></div>` : ''}
    <section class="sheet slip"><div class="sec-h"><h2>${x('The request', 'הבקשה')}</h2><span class="small muted">${x(`Asked on ${date(r.on)}, ${ago(r.on)}`, `התבקשה ב־${date(r.on)}, ${ago(r.on)}`)}</span></div>${kv(rows)}</section>
    <p class="small muted" style="margin-block:16px 24px">${x('You approve it exactly as asked. If something is wrong, decline it and say why.', 'האישור הוא בדיוק לפי הבקשה. אם משהו לא נכון, דוחים אותה וכותבים למה.')} ${x(`Approve by ${date('2026-12-31')} so it counts for ${monthName(TODAY)}.`, `כדי שתיחשב לחודש ${monthName(TODAY)} צריך לאשר עד ${date('2026-12-31')}.`)}</p>
    <div class="acts"><button class="btn" data-act="approve" data-v="${r.id}">${x('Approve and record the deposit', 'אישור ורישום ההפקדה')}</button>${dlgBtn(`decline:${r.id}`, x('Decline', 'דחייה'), 'btn sec')}</div>
  </div>${facts(p, bal(p), bal(p) + r.amt, limits(p, r.amt))}</div>` };
}
DLG.decline = id => { const r = requests.find(q => q.id === +id); if (!r) return null;
  return { title: x('Decline a request', 'דחיית בקשה'), body: `<p>${x(`${n(kids[r.kid].name)} asked for ${money(r.amt)} in ${n(plan(r.plan).name)}.`, `${n(kids[r.kid].name)} ${kids[r.kid].asks} ${money(r.amt)} בתוכנית ${n(plan(r.plan).name)}.`)}</p>
    <form data-form="decline" data-v="${r.id}">${F('reason', x('Reason (optional)', 'סיבה (לא חובה)'), { hint: x('The kid sees this.', 'הילד רואה את זה.'), attrs: 'maxlength="120"' })}${foot(x('Decline', 'דחייה'), x('Keep the request', 'להשאיר את הבקשה'))}</form>` }; };
