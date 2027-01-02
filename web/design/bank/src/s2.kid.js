/* Kid screens, as approved in stage 1 */
function kidHome() {
  const k = 'yoav', kid = kids[k], pm = pocketThisMonth(k), need = Math.max(0, kid.min - pm);
  const interest = kidPlans(k).reduce((s, p) => s + sumKind(p, 'interest'), 0);
  const mine = requests.filter(r => r.kid === k);
  return { hero: hero(`<div class="hero-grid"><div>
      <h1 tabindex="-1" class="soft" style="font:500 17px/1.5 var(--text)">${x('My savings', 'החיסכון שלי')}</h1><p class="fig">${money(kidTotal(k))}</p>
      <p class="soft">${x(`${money(interest)} of it is interest: money your savings earned by themselves`, `מתוכם ${money(interest)} ריבית: כסף שהחיסכון הרוויח בעצמו`)}</p></div>
    <div style="max-width:400px"><h2>${x(`${monthName(TODAY)} so far`, `${monthName(TODAY)} עד עכשיו`)}</h2>
      ${track(pm / kid.min, x('Saved this month', 'נחסך החודש'))}
      <p class="small">${x(`${money(pm)} of ${money(kid.min)} saved from pocket money.`, `${money(pm)} מתוך ${money(kid.min)} נחסכו מדמי הכיס.`)} ${need ? x(`${money(need)} more keeps your streak going`, `עוד ${money(need)} והרצף ממשיך`) : x('Your monthly saving is done', 'החיסכון החודשי הושלם')}</p>
      <a class="btn" style="margin-block-start:16px" href="#/kid/plan/2/ask">${x('Ask to deposit', 'בקשת הפקדה')}</a></div></div>`, 'light mint'),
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
    ${active ? `<div><a class="btn" href="#/kid/plan/${p.id}/ask">${x('Ask to deposit', 'בקשת הפקדה')}</a></div>` : ''}</div>`, `light tone${active ? ' over' : ''}`, tone(p)),
    body: `${active ? `<section class="sheet up" style="${tone(p)};padding-block-end:16px"><h2 style="margin-block-end:4px">${x('How your money grows', 'איך הכסף גדל')}</h2>
      ${reach ? `<p class="muted" style="margin-block-end:16px">${x(`If you keep saving about ${money(p.pace)} a month, you reach ${money(p.goal)} around ${monthYear(reach.date)}.`, `אם ממשיכים לחסוך בערך ${money(p.pace)} בחודש, מגיעים ליעד של ${money(p.goal)} בסביבות ${monthYear(reach.date)}.`)} <span class="tag">${x('Estimate', 'הערכה')}</span></p>` : ''}
      <div class="chart" data-chart="${p.id}" data-emblem="1"></div></section>` : ''}
    <div class="two sect">${statement(p, false)}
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

