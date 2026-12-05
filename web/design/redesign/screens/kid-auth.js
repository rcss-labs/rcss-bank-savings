/*
  Kid and sign-in screens: kid-ask, kid-rewards, account, sign-in, change-password.
  Each FB.registerScreen call with one of these ids replaces the placeholder. Rules: DIRECTION.md, "Rules for screen builders".
  Copy is verbatim from each feature's messages.ts (and rewards/messages.ts, rewards/recapMessages.ts, lib/i18n/errors.ts).
*/
(function () {
  'use strict';
  const { registerScreen, ui, html, f, paths } = FB;
  const W = FB.widgets;
  const data = () => FB.data;
  const tCommon = FB.cat.common;
  const tApp = FB.cat.app;
  const tRewards = FB.cat.rewards;

  const LOADING = { id: 'loading', label: { he: 'טוען', en: 'Loading' } };
  const ERROR = { id: 'error', label: { he: 'שגיאת טעינה', en: 'Load error' } };

  /** The messages of lib/i18n/errors.ts that these screens show. */
  const tAuthErrors = FB.messages({
    he: {
      invalid_credentials: 'שם המשתמש או הסיסמה שגויים.',
      account_locked: 'החשבון ננעל זמנית אחרי כמה ניסיונות כושלים. אפשר לנסות שוב מאוחר יותר.',
      password_policy_failed: 'הסיסמה לא עומדת בכללי הסיסמאות.',
      password_unchanged: 'הסיסמה החדשה זהה לסיסמה הנוכחית. צריך לבחור סיסמה אחרת.',
      rule_min_length: 'לפחות {count} תווים',
      rule_lower: 'לפחות אות קטנה אחת באנגלית (a–z). אותיות בעברית לא נחשבות לכלל הזה.',
      rule_upper: 'לפחות אות גדולה אחת באנגלית (A–Z). לאותיות בעברית אין גדולות וקטנות, ולכן הן לא נחשבות.',
      rule_digit: 'לפחות ספרה אחת',
      rule_symbol: 'לפחות סימן אחד, כמו ! או ?',
      rule_contains_username: 'הסיסמה לא יכולה לכלול את שם המשתמש',
    },
    en: {
      invalid_credentials: 'The username or password is wrong.',
      account_locked: 'This account is locked for a while after too many failed attempts. Try again later.',
      password_policy_failed: 'That password does not meet the password rules.',
      password_unchanged: 'The new password is the same as the current one. Choose a different one.',
      rule_min_length: 'At least {count} characters',
      rule_lower: 'At least one lowercase English letter (a–z). Hebrew letters do not count for this rule.',
      rule_upper: 'At least one uppercase English letter (A–Z). Hebrew letters have no upper or lower case, so they do not count.',
      rule_digit: 'At least one digit',
      rule_symbol: 'At least one symbol, such as ! or ?',
      rule_contains_username: 'The password cannot contain the username',
    },
  });

  /** Reloads the app in the other language: the mockup keeps the language in the address. */
  function switchLanguage(ctx, element) {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', element.value);
    window.location.href = url.toString();
  }
  const languageSwitch = (action) =>
    ui.radioGroup({
      legend: tCommon('language'),
      name: 'lang',
      value: FB.lang,
      action,
      options: [
        { value: 'he', label: tCommon('language_he') },
        { value: 'en', label: tCommon('language_en') },
      ],
    });

  /** Show or clear the error line under a field without re-rendering (so typing keeps its focus). */
  function setFieldError(input, message) {
    const field = input && input.closest('.field');
    if (!field) return;
    let line = field.querySelector(':scope > .error');
    field.classList.toggle('field--invalid', Boolean(message));
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    if (!message) {
      if (line) line.remove();
      return;
    }
    if (!line) {
      line = document.createElement('span');
      line.className = 'error';
      field.appendChild(line);
    }
    line.innerHTML = html`${ui.icon('error')}${message}`.s;
  }

  /** A password box with its show / hide button. */
  const passwordControl = ({ id, value, autocomplete, action, invalid, disabled }) =>
    html`<div class="stack stack--tight">${ui.textInput({ id, type: 'password', value, autocomplete, action, invalid, disabled })}<div>${ui.button({
      variant: 'quiet',
      label: tCommon('show_password'),
      action: 'togglePassword',
      arg: id,
      disabled,
    })}</div></div>`;
  function togglePassword(ctx, button) {
    const input = document.getElementById(button.getAttribute('data-arg'));
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    button.textContent = tCommon(showing ? 'show_password' : 'hide_password').s;
  }

  // ================================================================ Sign in
  const tSignIn = FB.messages({
    he: {
      title: 'כניסה',
      username: 'שם משתמש',
      password: 'סיסמה',
      submit: 'כניסה',
      submitting: 'נכנסים…',
      forgot: 'שכחת את הסיסמה? אפשר לבקש מהורה לאפס אותה.',
      expired: 'ההתחברות הסתיימה. צריך להתחבר שוב כדי להמשיך.',
      locked: 'החשבון ננעל לכמה דקות אחרי כמה ניסיונות כושלים. אפשר לנסות שוב בעוד כמה דקות.',
    },
    en: {
      title: 'Sign in',
      username: 'Username',
      password: 'Password',
      submit: 'Sign in',
      submitting: 'Signing in…',
      forgot: 'Forgot your password? Ask a parent to reset it.',
      expired: 'You were signed out. Sign in to continue.',
      locked: 'This account is locked for a few minutes after too many failed attempts. Try again in a few minutes.',
    },
  });

  registerScreen({
    id: 'sign-in',
    route: '/sign-in',
    role: 'auth',
    bare: true,
    title: { he: 'כניסה', en: 'Sign in' },
    states: [
      { id: 'wrong-password', label: { he: 'סיסמה שגויה', en: 'Wrong password' } },
      { id: 'locked', label: { he: 'חשבון נעול', en: 'Account locked' } },
      { id: 'expired', label: { he: 'ההתחברות הסתיימה', en: 'Session expired' } },
      { id: 'network', label: { he: 'אין תשובה מהשרת', en: 'No answer from the server' } },
      { id: 'pending', label: { he: 'נכנסים', en: 'Signing in' } },
    ],
    actions: { setLang: switchLanguage, togglePassword },
    render(ctx) {
      const keepsUsername = ['wrong-password', 'locked', 'network', 'pending'].includes(ctx.state);
      const pending = ctx.state === 'pending';
      const notice =
        ctx.state === 'expired'
          ? ui.notice({ tone: 'warning', body: tSignIn('expired') })
          : ctx.state === 'wrong-password'
            ? ui.notice({ tone: 'error', body: tAuthErrors('invalid_credentials') })
            : ctx.state === 'locked'
              ? ui.notice({ tone: 'error', body: tSignIn('locked') })
              : ctx.state === 'network'
                ? ui.notice({ tone: 'error', body: FB.cat.errors('network') })
                : '';
      return html`${ui.page({
          title: tSignIn('title'),
          actions: languageSwitch('setLang'),
          body: html`<form class="form" novalidate data-go="/">
            ${notice}
            ${ui.field({ id: 'username', label: tSignIn('username'), control: ui.textInput({ id: 'username', name: 'username', value: keepsUsername ? data().me.kid.username : '', autocomplete: 'username', disabled: pending }) })}
            ${ui.field({ id: 'password', label: tSignIn('password'), control: passwordControl({ id: 'password', value: pending ? 'secret-password' : '', autocomplete: 'current-password', disabled: pending }) })}
            ${ui.button({ type: 'submit', label: tSignIn(pending ? 'submitting' : 'submit'), disabled: pending })}
            <p class="secondary">${tSignIn('forgot')}</p>
          </form>`,
        })}`;
    },
  });

  // ================================================================ Change password
  const tPassword = FB.messages({
    he: {
      title_forced: 'בחירת סיסמה חדשה',
      title: 'החלפת סיסמה',
      forced_title: 'צריך לבחור סיסמה חדשה',
      forced_body: 'הורה קבע לך סיסמה, או שתוקף הסיסמה פג. כדי להמשיך, צריך לבחור סיסמה משלך.',
      current: 'הסיסמה הנוכחית',
      new_password: 'סיסמה חדשה',
      repeat: 'הקלדה חוזרת של הסיסמה',
      submit: 'שמירת הסיסמה',
      submitting: 'שומרים…',
      rules_title: 'מה הסיסמה צריכה להכיל',
      rule_met: '(מתקיים)',
      rule_not_met: '(לא מתקיים)',
      kid_keyboard_note: 'הסיסמה חייבת לכלול אות קטנה באנגלית, גם אם בדרך כלל מקלידים בעברית. כדי להקליד אותה צריך לעבור למקלדת האנגלית.',
      mismatch: 'הסיסמאות אינן זהות',
      repeat_required: 'צריך להקליד את הסיסמה החדשה פעם נוספת',
      current_required: 'צריך להקליד את הסיסמה הנוכחית',
      new_required: 'צריך להקליד סיסמה חדשה',
      current_wrong: 'הסיסמה הנוכחית שגויה.',
      sign_out: 'יציאה',
      back: 'חזרה לחשבון',
    },
    en: {
      title_forced: 'Choose a new password',
      title: 'Change password',
      forced_title: 'You need to choose a new password',
      forced_body: 'A parent set your password, or it has expired. To continue, choose one of your own.',
      current: 'Current password',
      new_password: 'New password',
      repeat: 'Repeat the new password',
      submit: 'Save password',
      submitting: 'Saving…',
      rules_title: 'What the password needs',
      rule_met: '(met)',
      rule_not_met: '(not met)',
      kid_keyboard_note: 'The password must include a lowercase English letter, even if you usually type in Hebrew. Switch to the English keyboard to type it.',
      mismatch: 'The two passwords do not match',
      repeat_required: 'Repeat the new password',
      current_required: 'Enter your current password',
      new_required: 'Enter a new password',
      current_wrong: 'The current password is wrong.',
      sign_out: 'Sign out',
      back: 'Back to account',
    },
  });

  /** The mockup's two policies: what a kid is asked for, and the stricter one shown for a parent. */
  const POLICIES = {
    kid: { min_length: 6, require_lower: true, require_upper: false, require_digit: false, require_symbol: false, allow_username: false },
    parent: { min_length: 12, require_lower: true, require_upper: true, require_digit: true, require_symbol: true, allow_username: false },
  };
  /** The rules that apply under a policy, in the order they are shown (change-password/rules.ts). */
  function applicableRules(policy) {
    const rules = ['min_length'];
    if (policy.require_lower) rules.push('lower');
    if (policy.require_upper) rules.push('upper');
    if (policy.require_digit) rules.push('digit');
    if (policy.require_symbol) rules.push('symbol');
    if (!policy.allow_username) rules.push('contains_username');
    return rules;
  }
  function ruleIsMet(rule, password, policy, username) {
    switch (rule) {
      case 'min_length':
        return [...password].length >= policy.min_length;
      case 'lower':
        return /[a-z]/.test(password);
      case 'upper':
        return /[A-Z]/.test(password);
      case 'digit':
        return /\d/.test(password);
      case 'symbol':
        return /[\p{P}\p{S}]/u.test(password);
      default:
        return username === '' || !password.toLowerCase().includes(username.toLowerCase());
    }
  }
  function ruleList(policy, password, username, failedRules) {
    return html`<ul class="stack stack--tight">${applicableRules(policy).map((rule) => {
      const met = ruleIsMet(rule, password, policy, username) && !(failedRules || []).includes(rule);
      return html`<li class="badge"><span class="${met ? 'tag tag--positive' : 'tag'}">${ui.icon(met ? 'check' : 'close')}</span><span class="badge-body">${tAuthErrors(`rule_${rule}`, { count: policy.min_length })}<span class="sr-only"> ${tPassword(met ? 'rule_met' : 'rule_not_met')}</span></span></li>`;
    })}</ul>`;
  }

  const GOOD = 'Sunny-day-47!x';
  /** What each viewer state has typed, and the errors it shows. */
  const PASSWORD_STATES = {
    typing: { current: 'old-secret', next: 'abc', repeat: '' },
    'all-met': { current: 'old-secret', next: GOOD, repeat: GOOD },
    mismatch: { current: 'old-secret', next: GOOD, repeat: 'Sunny-day-47' },
    required: { current: '', next: '', repeat: '', errors: { current: 'current_required', next: 'new_required' } },
    'wrong-current': { current: 'wrong-guess', next: GOOD, repeat: GOOD, errors: { current: 'current_wrong' } },
    'same-password': { current: GOOD, next: GOOD, repeat: GOOD, errors: { next: 'password_unchanged' } },
    'policy-failed': { current: 'old-secret', next: 'Omer-secret-2026!', repeat: 'Omer-secret-2026!', failed: ['contains_username'], banner: 'password_policy_failed' },
    pending: { current: 'old-secret', next: GOOD, repeat: GOOD },
  };

  const homeFor = (role) => (role === 'parent' ? paths.parentOverview() : paths.kidHome());
  const $ = (id) => document.getElementById(id);

  registerScreen({
    id: 'change-password',
    route: '/change-password',
    role: 'any',
    title: { he: 'החלפת סיסמה', en: 'Change password' },
    states: [
      { id: 'forced', label: { he: 'חובה לבחור סיסמה', en: 'Forced change' } },
      { id: 'typing', label: { he: 'באמצע הקלדה', en: 'Typing' } },
      { id: 'all-met', label: { he: 'כל הכללים מתקיימים', en: 'All rules met' } },
      { id: 'mismatch', label: { he: 'הסיסמאות לא זהות', en: 'Passwords differ' } },
      { id: 'required', label: { he: 'שדות חסרים', en: 'Missing fields' } },
      { id: 'wrong-current', label: { he: 'הסיסמה הנוכחית שגויה', en: 'Current password wrong' } },
      { id: 'same-password', label: { he: 'זהה לסיסמה הנוכחית', en: 'Same as the current one' } },
      { id: 'policy-failed', label: { he: 'השרת דחה את הסיסמה', en: 'Refused by the server' } },
      { id: 'pending', label: { he: 'שומרים', en: 'Saving' } },
      LOADING,
      ERROR,
    ],
    actions: {
      togglePassword,
      /** Every keystroke: the checklist ticks and a mismatch shows at once. */
      typing(ctx, element) {
        const me = data().me[ctx.role];
        const policy = POLICIES[ctx.role];
        ctx.patch('#pw-rules', ruleList(policy, $('pw-new').value, me.username, []));
        const repeat = $('pw-repeat').value;
        setFieldError($('pw-repeat'), repeat !== '' && repeat !== $('pw-new').value ? tPassword('mismatch') : '');
        if (element.id === 'pw-current') setFieldError($('pw-current'), '');
        if (element.id === 'pw-new') {
          setFieldError($('pw-new'), '');
          ctx.patch('#pw-banner', '');
        }
      },
      save(ctx) {
        const me = data().me[ctx.role];
        const policy = POLICIES[ctx.role];
        const current = $('pw-current').value;
        const next = $('pw-new').value;
        const repeat = $('pw-repeat').value;
        setFieldError($('pw-current'), current ? '' : tPassword('current_required'));
        setFieldError($('pw-new'), next ? '' : tPassword('new_required'));
        setFieldError($('pw-repeat'), repeat === '' && next !== '' ? tPassword('repeat_required') : repeat !== next ? tPassword('mismatch') : '');
        if (!current || !next || next !== repeat) return;
        if (next === current) return setFieldError($('pw-new'), tAuthErrors('password_unchanged'));
        const failed = applicableRules(policy).filter((rule) => !ruleIsMet(rule, next, policy, me.username));
        if (failed.length > 0) {
          ctx.patch('#pw-rules', ruleList(policy, next, me.username, failed));
          return ctx.patch('#pw-banner', ui.notice({ tone: 'error', body: tAuthErrors('password_policy_failed') }));
        }
        ctx.go(homeFor(ctx.role), { flash: tApp('password_changed') });
      },
    },
    render(ctx) {
      const forced = ctx.state === 'forced';
      const title = tPassword(forced ? 'title_forced' : 'title');
      const back = forced ? undefined : { to: paths.account(), label: tPassword('back') };
      if (ctx.state === 'loading') return ui.page({ title, back, body: ui.loadingState({ label: tCommon('loading') }) });
      if (ctx.state === 'error') return ui.page({ title, back, body: ui.errorState({ title: FB.cat.errors('network') }) });
      const me = data().me[ctx.role];
      const policy = POLICIES[ctx.role];
      const typed = PASSWORD_STATES[ctx.state] || { current: '', next: '', repeat: '' };
      const errors = typed.errors || {};
      const pending = ctx.state === 'pending';
      const errorText = (key) => (key === 'password_unchanged' ? tAuthErrors(key) : tPassword(key));
      const repeatMismatch = typed.repeat !== '' && typed.repeat !== typed.next;
      const field = (id, label, key, error) =>
        ui.field({
          id,
          label,
          error,
          control: passwordControl({ id, value: typed[key], autocomplete: key === 'current' ? 'current-password' : 'new-password', action: 'typing', invalid: Boolean(error), disabled: pending }),
        });
      return ui.page({
        title,
        back,
        body: html`${forced ? ui.notice({ tone: 'info', title: tPassword('forced_title'), body: tPassword('forced_body') }) : ''}
          <div class="bento"><div class="b-7"><form class="form" novalidate data-action="save">
            <div id="pw-banner">${typed.banner ? ui.notice({ tone: 'error', body: tAuthErrors(typed.banner) }) : ''}</div>
            ${field('pw-current', tPassword('current'), 'current', errors.current ? errorText(errors.current) : undefined)}
            ${field('pw-new', tPassword('new_password'), 'next', errors.next ? errorText(errors.next) : undefined)}
            ${field('pw-repeat', tPassword('repeat'), 'repeat', errors.repeat ? tPassword(errors.repeat) : repeatMismatch ? tPassword('mismatch') : undefined)}
            <div class="stack stack--tight">
              <h2>${tPassword('rules_title')}</h2>
              <div id="pw-rules">${ruleList(policy, typed.next, me.username, typed.failed)}</div>
              ${ctx.role === 'kid' && policy.require_lower ? html`<p class="hint">${tPassword('kid_keyboard_note')}</p>` : ''}
            </div>
            ${ui.button({ type: 'submit', label: tPassword(pending ? 'submitting' : 'submit'), disabled: pending })}
          </form></div></div>
          ${forced ? html`<div>${ui.button({ variant: 'quiet', label: tPassword('sign_out'), go: paths.signIn() })}</div>` : ''}`,
      });
    },
  });

  // ================================================================ Account
  const tAccount = FB.messages({
    he: {
      title: 'החשבון שלי',
      details: 'פרטים',
      name: 'שם',
      username: 'שם משתמש',
      role: 'תפקיד',
      role_parent: 'חשבון הורה',
      role_kid: 'חשבון ילד',
      language_hint: 'השפה נשמרת בחשבון והכיוון של המסך עוקב אחריה.',
      password: 'סיסמה',
      password_hint: 'אפשר לבחור סיסמה חדשה. היא נבדקת מול כללי הסיסמה.',
      change_password: 'החלפת סיסמה',
      sign_out_title: 'יציאה',
      sign_out_hint: 'סיום ההפעלה במכשיר הזה.',
    },
    en: {
      title: 'My account',
      details: 'Details',
      name: 'Name',
      username: 'Username',
      role: 'Role',
      role_parent: 'Parent account',
      role_kid: 'Kid account',
      language_hint: 'Your language is saved to your account and the screen direction follows it.',
      password: 'Password',
      password_hint: 'Choose a new password. It is checked against the password rules.',
      change_password: 'Change password',
      sign_out_title: 'Sign out',
      sign_out_hint: 'End the session on this device.',
    },
  });

  registerScreen({
    id: 'account',
    route: '/account',
    role: 'any',
    title: { he: 'החשבון שלי', en: 'Account' },
    entries: [
      { group: 'kid', path: '/account?as=kid', label: { he: 'החשבון שלי', en: 'Account' } },
      { group: 'parent', path: '/account?as=parent', label: { he: 'החשבון שלי', en: 'Account' } },
    ],
    states: [
      { id: 'language-error', label: { he: 'שמירת השפה נכשלה', en: 'Saving the language failed' } },
      { id: 'sign-out-pending', label: { he: 'יוצאים', en: 'Signing out' } },
    ],
    actions: { setLang: switchLanguage },
    render(ctx) {
      const me = data().me[ctx.role];
      const leaving = ctx.state === 'sign-out-pending';
      return ui.page({
        title: tAccount('title'),
        body: html`${ctx.state === 'language-error' ? ui.notice({ tone: 'error', body: FB.cat.errors('network') }) : ''}
          <div class="bento">
            ${ui.card({
              cls: 'b-6',
              title: tAccount('details'),
              body: ui.defList({
                items: [
                  { term: tAccount('name'), description: ui.userText(me.display_name) },
                  { term: tAccount('username'), description: html`<bdi dir="ltr">${me.username}</bdi>` },
                  { term: tAccount('role'), description: tAccount(me.role === 'parent' ? 'role_parent' : 'role_kid') },
                ],
              }),
            })}
            ${ui.card({
              cls: 'b-6',
              title: tCommon('language'),
              body: html`<p class="secondary">${tAccount('language_hint')}</p>${languageSwitch('setLang')}`,
            })}
            ${ui.card({
              cls: 'b-6',
              title: tAccount('password'),
              body: html`<p class="secondary">${tAccount('password_hint')}</p><div>${ui.linkButton({ to: paths.changePassword(), variant: 'secondary', label: tAccount('change_password') })}</div>`,
            })}
            ${ui.card({
              cls: 'b-6',
              title: tAccount('sign_out_title'),
              body: html`<p class="secondary">${tAccount('sign_out_hint')}</p><div>${ui.button({ variant: 'secondary', label: tCommon('sign_out'), go: paths.signIn(), disabled: leaving })}</div>`,
            })}
          </div>`,
      });
    },
  });

  // ================================================================ Kid: ask to deposit
  const tAsk = FB.messages({
    he: {
      ask_title: 'בקשה להפקדה',
      back_to_plan: 'חזרה לתוכנית',
      loading: 'טוען…',
      load_failed: 'לא הצלחנו לטעון את הטופס.',
      amount_label: 'כמה להפקיד',
      amount_over: 'אפשר לבקש עד {max}',
      source_legend: 'מאיזה כסף?',
      source_pocket_money: 'דמי כיס',
      source_external: 'כסף מתנה',
      note_label: 'הערה להורה (לא חובה)',
      note_too_long: 'ההערה יכולה להכיל עד {max} תווים',
      max_hint: 'נשאר מקום לבקש: {max}',
      approval_line: 'הורה צריך לאשר את הבקשה. היא נספרת רק אחרי שההפקדה נרשמת.',
      send: 'שליחת הבקשה',
      sending: 'שולחים…',
      sent: 'הבקשה נשלחה. הורה יראה אותה.',
      err_cap: 'זה יותר ממה שאפשר לבקש עכשיו. הסכום המותר מעודכן למעלה.',
      reason_feature_disabled: 'בקשות להפקדה כבויות כרגע.',
      reason_plan_not_active: 'התוכנית הזו הסתיימה',
      reason_no_source: 'התוכנית הזו לא מקבלת דמי כיס או כסף מתנה, אז אין מה לבקש.',
      reason_other: 'אי אפשר לבקש הפקדה בתוכנית הזו עכשיו.',
    },
    en: {
      ask_title: 'Ask to deposit',
      back_to_plan: 'Back to the plan',
      loading: 'Loading…',
      load_failed: 'We could not load the form.',
      amount_label: 'How much to deposit',
      amount_over: 'You can ask for up to {max}',
      source_legend: 'From which money?',
      source_pocket_money: 'Pocket money',
      source_external: 'Gift money',
      note_label: 'Note for a parent (optional)',
      note_too_long: 'The note can be up to {max} characters',
      max_hint: 'Room left to ask: {max}',
      approval_line: 'A parent has to approve this. It counts once it is deposited.',
      send: 'Send the request',
      sending: 'Sending…',
      sent: 'Your request was sent. A parent will see it.',
      err_cap: 'That is more than you can ask for right now. The new limit is shown above.',
      reason_feature_disabled: 'Asking to deposit is switched off right now.',
      reason_plan_not_active: 'This plan has ended',
      reason_no_source: 'This plan does not take pocket money or gift money, so there is nothing to ask for.',
      reason_other: 'You cannot ask to deposit in this plan right now.',
    },
  });

  const NOTE_MAX = 200;
  /** The room left to ask in each plan (the server's max_agorot). */
  const ROOM = { 2: 50000, 3: 24000 };
  const askSources = (plan) => [...(plan.accepts_pocket_money ? ['pocket_money'] : []), ...(plan.accepts_external ? ['external'] : [])];
  const LONG_NOTE = 'Saving for my new bike lights and a helmet. '.repeat(5).slice(0, 205);
  /** What each viewer state has typed into the form. */
  const ASK_STATES = {
    prefilled: { amount: 3000, source: 'external' },
    'over-room': { amount: 30000, source: 'pocket_money' },
    'note-too-long': { amount: 2000, source: 'pocket_money', note: LONG_NOTE },
    'send-error': { amount: 20000, source: 'pocket_money', sendError: true },
    sending: { amount: 2000, source: 'pocket_money', note: 'מהדמי כיס של השבוע 🙂', pending: true },
  };
  const askCannot = { off: 'reason_feature_disabled', 'no-source': 'reason_no_source', other: 'reason_other' };

  /** What is wrong with the form as typed: the amount line, the note line and whether it can be sent. */
  function askCheck({ amountText, source, note, sources, room }) {
    const trimmed = amountText.trim();
    const amount = W.parseMoney(trimmed);
    let amountError;
    if (trimmed !== '') {
      if (amount === null) amountError = W.tForm('amount_invalid');
      else if (amount === 0) amountError = W.tForm('amount_zero');
      else if (amount > room) amountError = tAsk('amount_over', { max: ui.money(room) });
    }
    const noteError = note.length > NOTE_MAX ? tAsk('note_too_long', { max: NOTE_MAX }) : undefined;
    const valid = amount !== null && amount > 0 && !amountError && sources.includes(source) && !noteError;
    return { amountError, noteError, valid };
  }
  const amountMessages = (room, error) =>
    html`<span class="hint">${tAsk('max_hint', { max: ui.money(room) })}</span>${error ? html`<span class="error">${ui.icon('error')}${error}</span>` : ''}`;
  const noteMessages = (note, error) =>
    html`${note.length > NOTE_MAX * 0.8 ? html`<span class="hint"><bdi dir="ltr">${note.length} / ${NOTE_MAX}</bdi></span>` : ''}${error ? html`<span class="error">${ui.icon('error')}${error}</span>` : ''}`;

  registerScreen({
    id: 'kid-ask',
    route: '/plans/:planId/ask',
    role: 'kid',
    formPage: true,
    path: '/plans/3/ask',
    title: { he: 'בקשה להפקדה', en: 'Ask to deposit' },
    entries: [
      { path: '/plans/3/ask', label: { he: 'בקשה להפקדה (שני מקורות)', en: 'Ask to deposit (two sources)' } },
      { path: '/plans/3/ask?amount=3000&source=external', label: { he: 'בקשה להפקדה (ממולאת מראש)', en: 'Ask to deposit (prefilled)' } },
      { path: '/plans/2/ask', label: { he: 'בקשה להפקדה (מקור אחד)', en: 'Ask to deposit (one source)' } },
      { path: '/plans/4/ask', label: { he: 'בקשה להפקדה (התוכנית הסתיימה)', en: 'Ask to deposit (plan ended)' } },
    ],
    states: [
      { id: 'prefilled', label: { he: 'ממולא מראש', en: 'Prefilled' } },
      { id: 'over-room', label: { he: 'סכום מעל המקום שנשאר', en: 'Over the room left' } },
      { id: 'note-too-long', label: { he: 'הערה ארוכה מדי', en: 'Note too long' } },
      { id: 'send-error', label: { he: 'השרת סירב', en: 'Refused on sending' } },
      { id: 'sending', label: { he: 'שולחים', en: 'Sending' } },
      { id: 'off', label: { he: 'בקשות כבויות', en: 'Asking switched off' } },
      { id: 'no-source', label: { he: 'אין מקור לבקשה', en: 'No source' } },
      { id: 'other', label: { he: 'אי אפשר לבקש', en: 'Cannot ask' } },
      LOADING,
      ERROR,
    ],
    actions: {
      /** Every keystroke or choice: the messages, the counter and the send button follow. */
      check(ctx) {
        const plan = data().plan(ctx.params.planId);
        const chosen = document.querySelector('input[name="source"]:checked');
        const sources = askSources(plan);
        const note = $('note').value;
        const result = askCheck({
          amountText: $('amount').value,
          source: sources.length === 1 ? sources[0] : chosen ? chosen.value : '',
          note,
          sources,
          room: ROOM[plan.id],
        });
        $('amount-field').classList.toggle('field--invalid', Boolean(result.amountError));
        $('note-field').classList.toggle('field--invalid', Boolean(result.noteError));
        ctx.patch('#amount-msg', amountMessages(ROOM[plan.id], result.amountError));
        ctx.patch('#note-msg', noteMessages(note, result.noteError));
        $('ask-send').disabled = !result.valid;
      },
      send(ctx) {
        ctx.go(paths.kidPlan(ctx.params.planId), { flash: tAsk('sent') });
      },
    },
    render(ctx) {
      const title = tAsk('ask_title');
      const back = { to: paths.kidPlan(ctx.params.planId), label: tAsk('back_to_plan') };
      if (ctx.state === 'loading') return ui.page({ title, body: ui.loadingState({ label: tAsk('loading') }) });
      if (ctx.state === 'error') return ui.page({ title, back, body: ui.errorState({ title: tAsk('load_failed'), detail: FB.cat.errors('network') }) });
      const plan = data().plan(ctx.params.planId);
      if (!plan || plan.kid_id !== data().me.kid.id) return FB.screens.find((screen) => screen.id === 'not-found').render(ctx);
      const refusal = askCannot[ctx.state] || (plan.status !== 'active' ? 'reason_plan_not_active' : undefined);
      if (refusal) return ui.page({ title, back, body: ui.notice({ tone: 'info', body: tAsk(refusal) }) });

      const sources = askSources(plan);
      const room = ROOM[plan.id];
      const typedState = ASK_STATES[ctx.state] || {};
      const fromAddress = /^\d+$/.test(ctx.query.amount || '') ? Number(ctx.query.amount) : 0;
      const amount = typedState.amount !== undefined ? typedState.amount : fromAddress;
      const amountText = amount > 0 ? (amount / 100).toFixed(2) : '';
      const requested = typedState.source !== undefined ? typedState.source : ctx.query.source;
      const source = sources.length === 1 ? sources[0] : sources.includes(requested) ? requested : '';
      const note = typedState.note || '';
      const pending = Boolean(typedState.pending);
      const result = askCheck({ amountText, source, note, sources, room });
      return ui.page({
        title,
        back,
        body: html`<p class="page-context">${ui.userText(plan.name)}</p>
          <form class="form" novalidate data-action="send">
            <div class="form-layout">
              <fieldset class="form-inputs"${pending ? html` disabled` : ''}>
                <div class="${result.amountError ? 'field field--invalid' : 'field'}" id="amount-field">
                  <label class="label" for="amount">${tAsk('amount_label')}</label>
                  ${ui.moneyInput({ id: 'amount', name: 'amount', value: amountText, action: 'check', invalid: Boolean(result.amountError) })}
                  <div class="stack stack--tight" id="amount-msg">${amountMessages(room, result.amountError)}</div>
                </div>
                ${sources.length > 1 ? ui.radioGroup({ legend: tAsk('source_legend'), name: 'source', value: source, action: 'check', options: sources.map((option) => ({ value: option, label: tAsk(`source_${option}`) })) }) : ''}
                <div class="${result.noteError ? 'field field--invalid' : 'field'}" id="note-field">
                  <label class="label" for="note">${tAsk('note_label')}</label>
                  ${ui.textArea({ id: 'note', name: 'note', value: note, maxLength: NOTE_MAX, action: 'check', invalid: Boolean(result.noteError) })}
                  <div class="stack stack--tight" id="note-msg">${noteMessages(note, result.noteError)}</div>
                </div>
                <p class="secondary">${tAsk('approval_line')}</p>
              </fieldset>
            </div>
            ${typedState.sendError ? ui.notice({ tone: 'error', body: tAsk('err_cap') }) : ''}
            ${ui.confirmBar(html`${ui.linkButton({ to: back.to, variant: 'secondary', label: tCommon('cancel') })}${ui.button({ type: 'submit', id: 'ask-send', label: tAsk(pending ? 'sending' : 'send'), disabled: !result.valid || pending })}`)}
          </form>`,
      });
    },
  });

  // ================================================================ Kid: rewards
  const tKidRewards = FB.messages({
    he: {
      title: 'פרסים',
      section_streaks: 'רצפים',
      section_challenges: 'אתגרים',
      section_achievements: 'הישגים',
      section_earned: 'מה הרווחתי',
      section_recaps: 'סיכומים חודשיים',
      finished: 'אתגרים שהסתיימו',
      no_streaks_title: 'אין רצפים כרגע',
      no_streaks_hint: 'כשהורה יוסיף כלל רצף, ההתקדמות תופיע כאן.',
      no_challenges_title: 'אין אתגרים כרגע',
      no_challenges_hint: 'כשהורה יוסיף אתגר, הוא יופיע כאן.',
      no_achievements_title: 'עוד אין הישגים',
      no_achievements_hint: 'הישגים שהורה מגדיר יופיעו כאן.',
      earned_empty_title: 'עוד אין כאן כלום',
      earned_empty_hint: 'רצף שהושלם, אתגר שהושלם או הישג יופיעו כאן עם הבונוס שלהם.',
      earned_note: 'מה שהושג נשאר כאן גם אם הכלל או האתגר נמחקו אחר כך.',
      col_what: 'על מה',
      col_date: 'תאריך',
      col_bonus: 'בונוס',
      col_status: 'מצב הבונוס',
      no_bonus: 'בלי בונוס',
      source_streak: 'רצף',
      source_challenge: 'אתגר',
      source_achievement: 'הישג',
      source_manual: 'בונוס מהורה',
      all_off_title: 'הפרסים כבויים כרגע',
      all_off_hint: 'הורה יכול להפעיל אותם. מה שכבר הושג נשמר.',
      recap_open: 'צפייה',
      recap_open_named: 'צפייה בסיכום של {month}',
      no_recaps_title: 'עוד אין סיכומים',
      no_recaps_hint: 'סיכום חודשי מופיע כשהחודש נסגר.',
      recap_dialog_title: '{month} בחיסכון שלך',
      recap_close: 'סגירה',
      recap_got_it: 'הבנתי',
    },
    en: {
      title: 'Rewards',
      section_streaks: 'Streaks',
      section_challenges: 'Challenges',
      section_achievements: 'Achievements',
      section_earned: 'What you earned',
      section_recaps: 'Monthly recaps',
      finished: 'Finished',
      no_streaks_title: 'No streaks right now',
      no_streaks_hint: 'When a parent adds a streak rule, progress shows up here.',
      no_challenges_title: 'No challenges right now',
      no_challenges_hint: 'When a parent adds a challenge, it shows up here.',
      no_achievements_title: 'No achievements yet',
      no_achievements_hint: 'Achievements a parent sets up show up here.',
      earned_empty_title: 'Nothing here yet',
      earned_empty_hint: 'A finished streak, a completed challenge or an achievement shows up here with its bonus.',
      earned_note: 'What was earned stays here even if its rule or challenge was deleted later.',
      col_what: 'What for',
      col_date: 'Date',
      col_bonus: 'Bonus',
      col_status: 'Bonus status',
      no_bonus: 'No bonus',
      source_streak: 'Streak',
      source_challenge: 'Challenge',
      source_achievement: 'Achievement',
      source_manual: 'Bonus from a parent',
      all_off_title: 'Rewards are switched off right now',
      all_off_hint: 'A parent can switch them on. Whatever was already earned is kept.',
      recap_open: 'View',
      recap_open_named: 'View the recap for {month}',
      no_recaps_title: 'No monthly recaps yet',
      no_recaps_hint: 'A monthly recap appears when the month closes.',
      recap_dialog_title: 'Your savings in {month}',
      recap_close: 'Close',
      recap_got_it: 'Got it',
    },
  });
  const tRecap = FB.messages({
    he: {
      recap_intro: 'החודש נסגר. הנה מה שקרה בחיסכון שלך.',
      recap_put_in: 'מה הפקדת',
      recap_pocket: 'מדמי כיס',
      recap_other: 'מכסף אחר',
      recap_earned: 'מה הכסף הרוויח בעצמו',
      recap_interest: 'ריבית',
      recap_bonuses: 'בונוסים ששולמו',
      recap_streaks: 'רצפים',
      recap_streak_counted: '{month} נספר. {run} מתוך {months} חודשים.',
      recap_streak_reset: '{month} לא נספר. הספירה מתחילה מחדש, 0 מתוך {months} חודשים.',
      recap_streak_done: 'הרצף הושלם',
      recap_streak_done_line: '{months} מתוך {months} חודשים.',
      recap_items: 'אתגרים והישגים',
      recap_challenge_done: 'אתגר שהושלם',
      recap_achievement_new: 'הישג חדש',
      recap_bonus: 'בונוס',
      recap_goals: 'המרחק ליעדים',
      recap_goal_progress: 'התקדמות ליעד',
      recap_goal_left: 'נשאר',
      recap_goal_reached: 'היעד הושג',
      recap_requests_line: { one: 'ביקשת לחסוך פעם אחת ({deposited})', two: 'ביקשת לחסוך פעמיים ({deposited})', other: 'ביקשת לחסוך {count} פעמים ({deposited})' },
      recap_requests_made_only: { one: 'ביקשת לחסוך פעם אחת', two: 'ביקשת לחסוך פעמיים', other: 'ביקשת לחסוך {count} פעמים' },
      recap_requests_deposited: { one: 'הופקדה אחת', other: '{count} הופקדו' },
    },
    en: {
      recap_intro: 'The month has closed. Here is what happened in your savings.',
      recap_put_in: 'What you put in',
      recap_pocket: 'From pocket money',
      recap_other: 'From other money',
      recap_earned: 'What your money earned by itself',
      recap_interest: 'Interest',
      recap_bonuses: 'Bonuses paid',
      recap_streaks: 'Streaks',
      recap_streak_counted: '{month} counted. {run} of {months} months.',
      recap_streak_reset: '{month} did not count. The count starts again, 0 of {months} months.',
      recap_streak_done: 'Streak completed',
      recap_streak_done_line: '{months} of {months} months.',
      recap_items: 'Challenges and achievements',
      recap_challenge_done: 'Challenge completed',
      recap_achievement_new: 'New achievement',
      recap_bonus: 'Bonus',
      recap_goals: 'Distance to your goals',
      recap_goal_progress: 'Goal progress',
      recap_goal_left: 'Left',
      recap_goal_reached: 'Goal reached',
      recap_requests_line: { one: 'You asked to save {count} time ({deposited})', other: 'You asked to save {count} times ({deposited})' },
      recap_requests_made_only: { one: 'You asked to save {count} time', other: 'You asked to save {count} times' },
      recap_requests_deposited: '{count} deposited',
    },
  });
  const tMine = FB.messages({
    he: {
      my_heading: 'הבקשות שלי',
      my_caption: 'הבקשות שלי להפקדה',
      col_date: 'תאריך',
      col_plan: 'תוכנית',
      col_amount: 'סכום',
      col_source: 'מקור',
      col_status: 'מצב',
      col_actions: 'פעולות',
      status_pending: 'מחכה להורה',
      status_deposited: 'הופקדה',
      status_reversed: 'הופקדה ובוטלה אחר כך',
      status_declined: 'נדחתה',
      status_cancelled: 'בוטלה',
      status_expired: 'התוכנית הזו הסתיימה',
      source_pocket_money: 'דמי כיס',
      source_external: 'כסף מתנה',
      cancel_request: 'ביטול הבקשה',
      cancel_title: 'לבטל את הבקשה?',
      cancel_body: 'הבקשה על {amount} תבוטל, וההורה לא יראה אותה יותר.',
      cancel_keep: 'להשאיר',
      cancel_confirm: 'כן, לבטל',
      cancel_close: 'סגירה',
      answered: 'הורה כבר ענה על הבקשה הזו.',
    },
    en: {
      my_heading: 'My requests',
      my_caption: 'My deposit requests',
      col_date: 'Date',
      col_plan: 'Plan',
      col_amount: 'Amount',
      col_source: 'Source',
      col_status: 'Status',
      col_actions: 'Actions',
      status_pending: 'Waiting for a parent',
      status_deposited: 'Deposited',
      status_reversed: 'Deposited, later reversed',
      status_declined: 'Declined',
      status_cancelled: 'Cancelled',
      status_expired: 'This plan has ended',
      source_pocket_money: 'Pocket money',
      source_external: 'Gift money',
      cancel_request: 'Cancel request',
      cancel_title: 'Cancel this request?',
      cancel_body: 'The request for {amount} will be cancelled and a parent will not see it any more.',
      cancel_keep: 'Keep it',
      cancel_confirm: 'Yes, cancel it',
      cancel_close: 'Close',
      answered: 'A parent has already answered this request.',
    },
  });

  /** What the kid earned (the awards behind "What you earned"), and the monthly recaps. Not in data.js. */
  FB.data.awards = [
    { id: 4, title: 'Tidy room bonus', source_kind: 'manual', earned_on: '2026-12-02', bonus_agorot: 1000, bonus_status: 'waiting', bonus_reversed: false },
    { id: 2, title: 'חודש בלי ממתקים', source_kind: 'challenge', earned_on: '2026-11-30', bonus_agorot: 2000, bonus_status: 'paid', bonus_reversed: false },
    { id: 3, title: 'חוסך מתמיד', source_kind: 'streak', earned_on: '2026-11-30', bonus_agorot: 1500, bonus_status: 'paid', bonus_reversed: false },
    { id: 1, title: 'ההפקדה הראשונה', source_kind: 'achievement', earned_on: '2026-10-15', bonus_agorot: 0, bonus_status: 'none', bonus_reversed: false },
    { id: 5, title: 'Great report card', source_kind: 'manual', earned_on: '2026-09-20', bonus_agorot: 2000, bonus_status: 'paid', bonus_reversed: true },
  ];
  FB.data.recaps = [
    {
      month: '2026-11',
      data: {
        pocket_money_deposited_agorot: 8000, other_deposited_agorot: 2000, requests_made: 2, requests_deposited: 1,
        interest_earned_agorot: 95, bonuses_paid_agorot: 3500,
        streaks: [
          { rule_id: 1, name: 'חוסך מתמיד', months: 3, run: 1, qualified: true, completed: false },
          { rule_id: 2, name: 'Half a year in a row', months: 6, run: 0, qualified: false, completed: false },
        ],
        challenges_completed: [{ id: 3, name: 'חודש בלי ממתקים', icon: 'star', bonus_agorot: 2000 }],
        achievements_earned: [{ id: 1, name: 'ההפקדה הראשונה', icon: 'sprout', bonus_agorot: 0 }],
        goals: [{ plan_id: 3, name: 'אופניים של עומר', reached: false, balance_agorot: 31225, goal_amount_agorot: 45000, remaining_agorot: 13775 }],
      },
    },
    {
      month: '2026-10',
      data: {
        pocket_money_deposited_agorot: 5000, other_deposited_agorot: 0, requests_made: 1, requests_deposited: 0,
        interest_earned_agorot: 40, bonuses_paid_agorot: 0,
        streaks: [{ rule_id: 3, name: 'Three good months', months: 3, run: 3, qualified: true, completed: true }],
        challenges_completed: [],
        achievements_earned: [],
        goals: [{ plan_id: 9, name: 'Lego set', reached: true, balance_agorot: 18000, goal_amount_agorot: 18000, remaining_agorot: 0 }],
      },
    },
  ];

  const REQUEST_TONE = { pending: 'accent', deposited: 'positive', declined: 'negative', cancelled: 'neutral', expired: 'neutral' };
  const REQUEST_ICON = { deposited: 'check', declined: 'close', pending: 'clock' };
  const monthLabel = (recap) => f.monthName(`${recap.month}-01`, true);

  /** The recap body: five short sections; a section with nothing to say is left out. */
  function recapBody(recap) {
    const d = recap.data;
    const monthName = f.monthName(`${recap.month}-01`, false);
    const section = (title, body) => html`<section class="stack stack--tight"><h3>${title}</h3>${body}</section>`;
    const requestsLine =
      (d.requests_made || 0) > 0
        ? html`<p>${
            d.requests_deposited > 0
              ? tRecap('recap_requests_line', { count: d.requests_made, deposited: tRecap('recap_requests_deposited', { count: d.requests_deposited }) })
              : tRecap('recap_requests_made_only', { count: d.requests_made })
          }</p>`
        : '';
    const streaks = d.streaks.map((streak) => {
      const counted = streak.completed ? streak.months : streak.run;
      return html`<li class="stack stack--tight"><strong>${ui.userText(streak.name)}</strong>
        ${streak.qualified ? ui.streakMarks({ months: streak.months, run: counted }) : ''}
        <div>${
          !streak.qualified
            ? tRecap('recap_streak_reset', { month: monthName, months: streak.months })
            : streak.completed
              ? html`${ui.tag({ tone: 'positive', icon: 'check', label: tRecap('recap_streak_done') })} ${tRecap('recap_streak_done_line', { months: streak.months })}`
              : tRecap('recap_streak_counted', { month: monthName, run: streak.run, months: streak.months })
        }</div></li>`;
    });
    const items = [
      ...d.challenges_completed.map((item) => ({ item, tag: 'recap_challenge_done' })),
      ...d.achievements_earned.map((item) => ({ item, tag: 'recap_achievement_new' })),
    ];
    return html`<div class="stack">
      <p>${tRecap('recap_intro')}</p>
      ${section(tRecap('recap_put_in'), html`${ui.defList({ items: [{ term: tRecap('recap_pocket'), description: ui.money(d.pocket_money_deposited_agorot) }, { term: tRecap('recap_other'), description: ui.money(d.other_deposited_agorot) }] })}${requestsLine}`)}
      ${section(tRecap('recap_earned'), ui.defList({ items: [{ term: tRecap('recap_interest'), description: ui.money(d.interest_earned_agorot) }, { term: tRecap('recap_bonuses'), description: ui.money(d.bonuses_paid_agorot) }] }))}
      ${d.streaks.length > 0 ? section(tRecap('recap_streaks'), html`<ul class="stack">${streaks}</ul>`) : ''}
      ${items.length > 0
        ? section(
            tRecap('recap_items'),
            html`<ul class="stack">${items.map(
              ({ item, tag }) => html`<li class="badge"><span class="badge-tile">${ui.icon(item.icon)}</span><div class="badge-body"><strong>${ui.userText(item.name)}</strong><div class="cluster">${ui.tag({ tone: 'positive', icon: 'check', label: tRecap(tag) })}${item.bonus_agorot > 0 ? html`<span>${tRecap('recap_bonus')} ${ui.money(item.bonus_agorot)}</span>` : ''}</div></div></li>`,
            )}</ul>`,
          )
        : ''}
      ${d.goals.length > 0
        ? section(
            tRecap('recap_goals'),
            html`<ul class="stack">${d.goals.map(
              (goal) => html`<li class="stack stack--tight"><strong>${ui.userText(goal.name)}</strong>${
                goal.reached
                  ? html`<div>${ui.tag({ tone: 'positive', icon: 'check', label: tRecap('recap_goal_reached') })}</div>`
                  : html`${ui.progress({ value: goal.balance_agorot, max: goal.goal_amount_agorot, label: tRecap('recap_goal_progress') })}<div class="progress-line"><span>${ui.money(goal.balance_agorot)} ${tCommon('of')} ${ui.money(goal.goal_amount_agorot)}</span><span class="muted">${tRecap('recap_goal_left')}: ${ui.money(goal.remaining_agorot)}</span></div>`
              }</li>`,
            )}</ul>`,
          )
        : ''}
    </div>`;
  }

  const sectionEmpty = (title, hint) => html`<div class="stack stack--tight"><h3>${title}</h3><p class="muted">${hint}</p></div>`;

  /** A small key that names the kinds of month mark in words; shown once under the streaks. */
  const streakMarksKey = () =>
    html`<p class="cluster small muted">
      <span class="cluster"><span class="mark mark--counted" aria-hidden="true">${ui.icon('tick')}</span>${tRewards('key_counted')}</span>
      <span class="cluster"><span class="mark mark--now" aria-hidden="true"><i class="mark-fill"></i></span>${tRewards('key_now')}</span>
      <span class="cluster"><span class="mark mark--now-counts" aria-hidden="true">${ui.icon('tick')}</span>${tRewards('key_now_counts')}</span>
      <span class="cluster"><span class="mark" aria-hidden="true"></span>${tRewards('key_todo')}</span>
    </p>`;

  function streaksSection(streaks) {
    return ui.section({
      id: 'kid-rewards-streaks',
      cls: 'b-6',
      title: tKidRewards('section_streaks'),
      body:
        streaks.length === 0
          ? sectionEmpty(tKidRewards('no_streaks_title'), tKidRewards('no_streaks_hint'))
          : html`<div class="stack">${streaks.map((streak) => W.streak(streak))}</div>${streakMarksKey()}`,
    });
  }

  function challengesSection(challenges) {
    const hasAny = challenges.open.length > 0 || challenges.finished.length > 0;
    return ui.section({
      id: 'kid-rewards-challenges',
      cls: 'b-6',
      title: tKidRewards('section_challenges'),
      body: html`${hasAny ? '' : sectionEmpty(tKidRewards('no_challenges_title'), tKidRewards('no_challenges_hint'))}
        ${challenges.open.length > 0 ? html`<div class="stack">${challenges.open.map((challenge) => W.challenge(challenge))}</div>` : ''}
        ${challenges.finished.length > 0 ? html`<div class="stack stack--tight"><h3>${tKidRewards('finished')}</h3><div class="item-list">${challenges.finished.map((challenge) => W.challengeFinished(challenge))}</div></div>` : ''}`,
    });
  }

  function achievementsSection(achievements, awards) {
    const ordered = [...achievements].sort((a, b) => Number(b.earned) - Number(a.earned));
    const awardFor = (achievement) => awards.find((award) => award.source_kind === 'achievement' && award.id === achievement.id);
    return ui.section({
      id: 'kid-rewards-achievements',
      cls: 'b-12',
      title: tKidRewards('section_achievements'),
      body:
        ordered.length === 0
          ? sectionEmpty(tKidRewards('no_achievements_title'), tKidRewards('no_achievements_hint'))
          : html`<ul class="bento" role="list">${ordered.map((achievement) => html`<li class="b-4">${ui.card({ body: W.achievement(achievement, { bonusStatus: awardFor(achievement) ? awardFor(achievement).bonus_status : 'none' }) })}</li>`)}</ul>`,
    });
  }

  function earnedSection(awards) {
    const caption = tKidRewards('section_earned');
    return ui.section({
      id: 'kid-rewards-earned',
      cls: 'b-12',
      title: caption,
      body: html`${ui.dataList({
          caption,
          rows: awards,
          empty: sectionEmpty(tKidRewards('earned_empty_title'), tKidRewards('earned_empty_hint')),
          columns: [
            { key: 'what', header: tKidRewards('col_what'), primary: true, cell: (award) => html`${ui.userText(award.title)}<span class="cell-sub">${tKidRewards(`source_${award.source_kind}`)}</span>` },
            { key: 'date', header: tKidRewards('col_date'), cell: (award) => ui.num(f.date(award.earned_on)) },
            { key: 'bonus', header: tKidRewards('col_bonus'), align: 'end', cell: (award) => (award.bonus_status === 'none' ? html`<span class="muted">${tKidRewards('no_bonus')}</span>` : ui.money(award.bonus_agorot, { plain: true })) },
            { key: 'status', header: tKidRewards('col_status'), cell: (award) => W.bonusStatus(award.bonus_status, award.bonus_reversed) },
          ],
        })}
        ${awards.length > 0 ? html`<p class="muted">${tKidRewards('earned_note')}</p>` : ''}`,
    });
  }

  function recapsSection(ctx, recaps) {
    const rows = recaps.map((recap) => {
      const name = monthLabel(recap);
      return html`<li class="item"><strong>${name}</strong>${ui.button({ variant: 'secondary', label: tKidRewards('recap_open'), ariaLabel: tKidRewards('recap_open_named', { month: name }), openDialog: `recap-${recap.month}` })}</li>`;
    });
    const dialogs = recaps.map((recap, index) =>
      ui.dialog({
        id: `recap-${recap.month}`,
        title: tKidRewards('recap_dialog_title', { month: monthLabel(recap) }),
        closeLabel: tKidRewards('recap_close'),
        open: ctx.state === 'recap-dialog' && index === 0,
        body: recapBody(recap),
        footer: ui.button({ label: tKidRewards('recap_got_it'), closeDialog: true }),
      }),
    );
    return ui.section({
      id: 'kid-rewards-recaps',
      cls: 'b-12',
      title: tKidRewards('section_recaps'),
      body: recaps.length === 0 ? sectionEmpty(tKidRewards('no_recaps_title'), tKidRewards('no_recaps_hint')) : html`<ul class="item-list">${rows}</ul>${dialogs}`,
    });
  }

  function myRequestsSection(ctx) {
    const cancelled = ctx.local.cancelled || [];
    const rows = data()
      .requests.filter((request) => request.kid_id === data().me.kid.id)
      .map((request) => (cancelled.includes(request.id) ? { ...request, status: 'cancelled' } : request))
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
    if (rows.length === 0) return '';
    const statusKey = (request) => (request.status === 'deposited' && request.deposit_reversed ? 'status_reversed' : `status_${request.status}`);
    const pending = rows.filter((request) => request.status === 'pending');
    return ui.section({
      id: 'kid-rewards-requests-heading',
      cls: 'b-12',
      title: tMine('my_heading'),
      body: html`${ctx.state === 'answered' ? ui.notice({ tone: 'info', body: tMine('answered') }) : ''}
        ${ui.dataList({
          caption: tMine('my_caption'),
          rows,
          actionsHeader: tMine('col_actions'),
          columns: [
            { key: 'date', header: tMine('col_date'), cell: (request) => ui.num(f.date(request.created_on)) },
            { key: 'plan', header: tMine('col_plan'), primary: true, cell: (request) => ui.userText(request.plan_name) },
            { key: 'amount', header: tMine('col_amount'), align: 'end', cell: (request) => ui.money(request.amount_agorot, { plain: true }) },
            { key: 'source', header: tMine('col_source'), cell: (request) => tMine(`source_${request.source}`) },
            {
              key: 'status',
              header: tMine('col_status'),
              cell: (request) =>
                html`${ui.tag({ tone: statusKey(request) === 'status_reversed' ? 'warning' : REQUEST_TONE[request.status], icon: statusKey(request) === 'status_reversed' ? 'warning' : REQUEST_ICON[request.status], label: tMine(statusKey(request)) })}${
                  request.status === 'declined' && request.decline_reason ? html`<span class="cell-sub">${ui.userText(request.decline_reason)}</span>` : ''
                }`,
            },
          ],
          rowAction: (request) => (request.status === 'pending' ? ui.button({ variant: 'secondary', label: tMine('cancel_request'), openDialog: `cancel-${request.id}` }) : ''),
        })}
        ${pending.map((request, index) =>
          ui.dialog({
            id: `cancel-${request.id}`,
            title: tMine('cancel_title'),
            closeLabel: tMine('cancel_close'),
            open: ctx.state === 'cancel-dialog' && index === 0,
            body: html`<p>${tMine('cancel_body', { amount: ui.money(request.amount_agorot) })}</p>`,
            footer: html`${ui.button({ variant: 'secondary', label: tMine('cancel_keep'), closeDialog: true })}${ui.button({ variant: 'danger', label: tMine('cancel_confirm'), action: 'cancelRequest', arg: request.id, closeDialog: true })}`,
          }),
        )}`,
    });
  }

  registerScreen({
    id: 'kid-rewards',
    route: '/rewards',
    role: 'kid',
    title: { he: 'פרסים', en: 'Rewards' },
    states: [
      { id: 'recap-dialog', label: { he: 'חלון סיכום חודשי', en: 'Monthly recap dialog' } },
      { id: 'cancel-dialog', label: { he: 'חלון ביטול בקשה', en: 'Cancel request dialog' } },
      { id: 'answered', label: { he: 'הורה כבר ענה', en: 'Parent already answered' } },
      { id: 'nothing-earned', label: { he: 'עוד לא הושג כלום', en: 'Nothing earned yet' } },
      { id: 'all-off', label: { he: 'כל הפרסים כבויים', en: 'All features off' } },
      { id: 'off-with-earned', label: { he: 'כבוי, אבל יש מה שהושג', en: 'Off, with earned rewards' } },
      LOADING,
      ERROR,
    ],
    actions: {
      cancelRequest(ctx, element) {
        ctx.set({ cancelled: [...(ctx.local.cancelled || []), Number(element.getAttribute('data-arg'))] });
      },
    },
    render(ctx) {
      const title = tKidRewards('title');
      if (ctx.state === 'loading') return ui.page({ title, body: ui.loadingState() });
      if (ctx.state === 'error') return ui.page({ title, body: ui.errorState({ title: FB.cat.errors('network') }) });
      const base = data().rewards;
      const allOff = ctx.state === 'all-off' || ctx.state === 'off-with-earned';
      const nothing = ctx.state === 'nothing-earned';
      const features = allOff ? { streaks: false, challenges: false, achievements: false, recap: false } : base.features;
      const awards = nothing || ctx.state === 'all-off' ? [] : data().awards;
      const streaks = nothing ? [] : base.streaks;
      const challenges = nothing ? { open: [], finished: [] } : base.challenges;
      const achievements = nothing ? [] : base.achievements;
      const recaps = nothing ? [] : data().recaps;
      const anyFeatureOn = features.streaks || features.challenges || features.achievements || features.recap;
      const earnedOn = awards.length > 0 || features.streaks || features.challenges || features.achievements;
      const emptyOff = ui.emptyState({ icon: 'rewards', title: tKidRewards('all_off_title'), body: tKidRewards('all_off_hint') });
      if (!anyFeatureOn && !earnedOn) return ui.page({ title, body: emptyOff });
      return ui.page({
        title,
        body: html`${anyFeatureOn ? '' : emptyOff}
          <div class="bento bento--top">
            ${features.streaks ? streaksSection(streaks) : ''}
            ${features.challenges ? challengesSection(challenges) : ''}
            ${features.achievements ? achievementsSection(achievements, awards) : ''}
            ${earnedOn ? earnedSection(awards) : ''}
            ${features.recap ? recapsSection(ctx, recaps) : ''}
            ${nothing ? '' : myRequestsSection(ctx)}
          </div>`,
      });
    },
  });
})();
