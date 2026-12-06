/*
  Every route of the app, registered as a "coming in the next step" placeholder so navigation never dead-ends,
  plus the not-found screen. A real screen registered later with the same id takes the placeholder's place.
  Ids, routes and sample paths here are the contract listed in SCREENS.md.
*/
(function () {
  'use strict';
  const { registerScreen, ui, html } = FB;
  const tNotFound = FB.cat.notFound;

  const ROUTES = [
    { id: 'sign-in', route: '/sign-in', role: 'auth', bare: true, title: { he: 'כניסה', en: 'Sign in' } },
    { id: 'change-password', route: '/change-password', role: 'any', title: { he: 'החלפת סיסמה', en: 'Change password' } },
    {
      id: 'account', route: '/account', role: 'any', title: { he: 'החשבון שלי', en: 'Account' },
      entries: [
        { group: 'kid', path: '/account?as=kid', label: { he: 'החשבון שלי', en: 'Account' } },
        { group: 'parent', path: '/account?as=parent', label: { he: 'החשבון שלי', en: 'Account' } },
      ],
    },
    { id: 'kid-home', route: '/', role: 'kid', title: { he: 'החיסכון שלי', en: 'My savings' } },
    { id: 'kid-plan', route: '/plans/:planId', role: 'kid', path: '/plans/3', title: { he: 'התוכנית', en: 'Plan' } },
    { id: 'kid-ask', route: '/plans/:planId/ask', role: 'kid', path: '/plans/3/ask', formPage: true, title: { he: 'בקשה להפקדה', en: 'Ask to deposit' } },
    { id: 'kid-rewards', route: '/rewards', role: 'kid', title: { he: 'פרסים', en: 'Rewards' } },
    { id: 'parent-overview', route: '/parent', role: 'parent', title: { he: 'סקירה', en: 'Overview' } },
    { id: 'parent-kid', route: '/parent/kids/:kidId', role: 'parent', path: '/parent/kids/4', title: { he: 'פרטי הילד', en: 'Kid' } },
    { id: 'parent-liability', route: '/parent/liability', role: 'parent', title: { he: 'התחייבויות', en: 'Liability' } },
    { id: 'parent-open-plan', route: '/parent/open-plan', role: 'parent', title: { he: 'פתיחת תוכנית', en: 'Open a plan' } },
    { id: 'parent-people', route: '/parent/people', role: 'parent', title: { he: 'אנשים', en: 'People' } },
    { id: 'parent-plan-types', route: '/parent/plan-types', role: 'parent', title: { he: 'סוגי תוכניות', en: 'Plan types' } },
    { id: 'parent-plan-type-new', route: '/parent/plan-types/new', role: 'parent', title: { he: 'סוג תוכנית חדש', en: 'New plan type' } },
    { id: 'parent-plan-type', route: '/parent/plan-types/:planTypeId', role: 'parent', title: { he: 'סוג תוכנית', en: 'Plan type' } },
    { id: 'parent-plan', route: '/parent/plans/:planId', role: 'parent', title: { he: 'התוכנית', en: 'Plan' } },
    { id: 'parent-deposit', route: '/parent/plans/:planId/deposit', role: 'parent', formPage: true, title: { he: 'הפקדה', en: 'Deposit' } },
    { id: 'parent-withdraw', route: '/parent/plans/:planId/withdraw', role: 'parent', formPage: true, title: { he: 'משיכה', en: 'Withdrawal' } },
    { id: 'parent-pay-out', route: '/parent/plans/:planId/pay-out', role: 'parent', path: '/parent/plans/4/pay-out', formPage: true, title: { he: 'פדיון', en: 'Payout' } },
    { id: 'parent-roll-over', route: '/parent/plans/:planId/roll-over', role: 'parent', path: '/parent/plans/4/roll-over', formPage: true, title: { he: 'העברה לתוכנית חדשה', en: 'Roll over' } },
    { id: 'parent-bonus', route: '/parent/plans/:planId/bonus', role: 'parent', formPage: true, title: { he: 'בונוס', en: 'Bonus' } },
    { id: 'parent-reverse', route: '/parent/plans/:planId/entries/:entryId/reverse', role: 'parent', path: '/parent/plans/1/entries/17/reverse', formPage: true, title: { he: 'ביטול פעולה', en: 'Reverse an entry' } },
    { id: 'parent-request-approve', route: '/parent/requests/:requestId/approve', role: 'parent', formPage: true, title: { he: 'אישור בקשת הפקדה', en: 'Approve a deposit request' } },
    { id: 'parent-rewards', route: '/parent/rewards', role: 'parent', title: { he: 'פרסים', en: 'Rewards' } },
    { id: 'parent-security', route: '/parent/security', role: 'parent', title: { he: 'אבטחה', en: 'Security' } },
  ];

  ROUTES.forEach((def) => {
    registerScreen({
      ...def,
      placeholder: true,
      render: (ctx) => ui.page({ title: ctx.t(def.title), body: ui.placeholder({ route: def.route }) }),
    });
  });

  registerScreen({
    id: 'not-found',
    route: '*',
    role: 'any',
    title: { he: 'לא מצאנו את זה', en: "We can't find that" },
    render(ctx) {
      const parent = ctx.role === 'parent';
      return ui.page({
        title: tNotFound('title'),
        body: html`<div class="stack"><p>${tNotFound('body')}</p><p>${ui.linkButton({
          to: parent ? ctx.paths.parentOverview() : ctx.paths.kidHome(),
          variant: 'secondary',
          label: tNotFound(parent ? 'back_parent' : 'back_kid'),
        })}</p></div>`,
      });
    },
  });
})();
