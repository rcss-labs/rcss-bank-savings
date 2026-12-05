# Family Bank redesign: direction

## How to view

```
cd web/design/redesign
python3 -m http.server 8765
```

Open `http://localhost:8765/index.html`. The toolbar switches language, device (360 / 1280), screen and state; clicks inside the mockup work and the toolbar follows them. `app.html` is the app without the viewer (`app.html?lang=en&state=loading#/parent`).

Files: `redesign.css` holds every token and component style. `app.js` is the runtime, the builders (`FB.ui`) and the shared catalogs (`FB.cat`). `widgets.js` holds composed pieces (`FB.widgets`). `data.js` is the sample data. `screens/*.js` are the screens; `SCREENS.md` maps routes to files.

## Character

A family's own bank, drawn like a savings passbook: warm paper, ink, ruled ledger lines. Exact and steady, a little warm. The chrome is quiet so that two things carry a screen: the balance figure and the growth chart.

## Tokens

All in `:root` of `redesign.css`. Contrast is measured against the surfaces the colour is used on.

| Token | Value | Used for | Contrast |
|---|---|---|---|
| `--color-page` | `#f6f5f3` | page background, sidebar | |
| `--color-surface` | `#ffffff` | cards, tables, inputs, bars, dialogs | |
| `--color-raised` | `#efeeea` | table header, preview slip, rules box, neutral tag, progress track, disabled fill | |
| `--color-text` | `#1a1d23` | primary text | 16.9 on surface, 15.5 on page, 14.5 on raised |
| `--color-secondary` | `#4f545d` | labels, supporting sentences | 7.6 / 7.0 / 6.6 |
| `--color-muted` | `#676c75` | meta, captions, icons | 5.3 / 4.8 / 4.55 |
| `--color-disabled` | `#8a8f98` | disabled text only | 2.8 on raised (exempt) |
| `--color-hairline` | `rgb(26 29 35 / 0.1)` | card and row dividers (not control edges) | |
| `--color-border-strong` | `#7a7f88` | edges of inputs, choices, switches, secondary buttons | 4.0 on surface, 3.7 on page |
| `--color-accent` | `#17375e` | primary button, links, selection, chart line | 12.0 on surface; white on it 12.0 |
| `--color-accent-hover` | `#0f2947` | primary button hover | |
| `--color-accent-soft` | `#e6ecf3` | info notice, accent tag, chosen icon tile | accent on it 10.1 |
| `--color-goal` | `#8f6400` | the goal line and goal progress, nothing else | 5.3 on surface |
| `--color-positive` / `-soft` | `#1a6b3c` / `#e3f1e7` | money in, "met", success | 6.5 on surface, 5.6 on soft |
| `--color-negative` / `-soft` | `#a5302a` / `#f9e6e3` | money out, errors, danger button (hover `#8a2520`) | 6.9 on surface, 5.7 on soft; white on it 6.9 |
| `--color-warning` / `-soft` | `#7a5200` / `#f8edd0` | warnings | 5.9 on soft |
| `--color-focus` | `#b45f00` | focus ring: 3 px solid, 2 px offset | 4.6 on surface, 4.2 on page |

**Type.** Heebo Variable, bundled (`assets/fonts`, Hebrew and Latin subsets, no remote font). Sizes: 13 `--text-xs`, 14 `--text-sm`, 16 `--text-base`, 18 `--text-md`, 24 `--text-lg`, 28 `--text-xl` (h1 on phones), 32 `--text-2xl` (h1 from 720), 40 / 56 `--text-figure` / `-lg` (the balance, phones / from 720). Line heights 1.15, 1.35, 1.5. Weights 400 and 500; 600 only for h2, h3, totals, row titles and notice titles. Hierarchy comes from size and colour. Numbers are tabular everywhere.

**Spacing.** 4 px grid: `--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 20, `-6` 24, `-8` 32, `-10` 40, `-12` 48, `-16` 64. Card padding 16 on phones, 24 from 720. Bento gap 16. Page padding 16 / 24 (from 720) / 32 (from 1024). Content is capped at 75rem.

**Radii.** `--radius-sm` 6 (tags, marks), `--radius-md` 10 (buttons, inputs, notices, choices), `--radius-lg` 14 (cards, tables, row cards, sheet), `--radius-xl` 16 (dialogs). No pills, except the switch track.

**Elevation.** Cards are flat: surface plus hairline. Only floating things have a shadow: `--elev-float` (More sheet), `--elev-dialog`.

**Motion.** One curve `--ease` (`cubic-bezier(0.22, 1, 0.36, 1)`), `--duration-fast` 150 ms for colour and press, `--duration-enter` 220 ms for the sheet and dialog rise. Both become 0 under `prefers-reduced-motion`. Hover changes colour or border, never position; press scales a button to 0.98.

**Breakpoints.** 720 px: tables replace row cards, bento goes to six columns, form preview sits beside the inputs, tab bars replace their select. 1024 px: sidebar replaces the top and bottom bars, bento goes to twelve columns, the confirm bar stops being fixed.

**Targets.** `--target-min` 44 px: the minimum block size of every interactive control, and the minimum inline size of buttons and links.

## Formatting

- Money: `ui.money(agorot)` in an LTR `<bdi>`, tabular, never wrapping: `₪190.00` in English, `190.00 ₪` in Hebrew (the `he-IL` currency format with its direction marks removed, so the number and the sign keep their order inside the LTR isolate). `{ signed: true }` adds `+` and the gain colour; negative amounts are red and always carry the minus sign.
- Dates follow the app's own `Intl` output, not a padded pattern: Hebrew `5.12.2026` (no leading zeros), English `05/12/2026`; month style `12.2026` / `12/2026`; date and time `5.12.2026, 08:05`. (The first brief asked for `dd.mm.yyyy`; the app does not pad in Hebrew, and the mockup now matches the app.)
- Numbers, dates and percentages inside a Hebrew sentence: `ui.num(text)`. Text a person typed: `ui.userText(text)` (`<bdi dir="auto">`).
- Charts run time left to right in both languages.

## Icons

`FB.icons` in `app.js`: inline SVG, 24 viewBox, drawn 18 px, stroke 1.5, round caps and joins, no fill, `currentColor`. Use `ui.icon(name)`. Icons appear in navigation, in status tags and notices, in password rules, on back links and icon buttons, and in achievement tiles and the icon picker. They do not decorate titles, stats or primary buttons. `back` and `forward` mirror in RTL.

## Components and states

Builders are in `FB.ui`; each takes one options object. Classes are in `redesign.css`.

### Structure

| Component | Builder / class | Spec |
|---|---|---|
| Page | `ui.page({ title, titleIsUserText, back, actions, body })` | Back link (14 px, secondary, 44 px tall), h1, actions at the end of the head row. `.page-meta` holds tags under the title, `.page-context` a line of context. |
| Section | `ui.section({ title, level, link, body })` | h2 (or h3) with an optional link at the end; 12 px gap to the body, 16 px above. |
| Card | `ui.card({ title, head, sub, body, cls, variant, to, region })` | Surface, hairline, radius 14, padding 16 / 24. `variant: 'warning'` (warning-soft), `'raised'`. `to` makes the whole card a link (hover: stronger border). `region: true` labels it for screen readers. |
| Stat | `ui.stat({ label, value, note, wide })` | Label 14 secondary, value 24 / 500, note 14 muted. No icon. `.stat-grid` (2 columns, 3 from 720), `.stat-row` (stacked on phones, a divided row from 720). |
| Balance figure | `ui.figure(agorot)` | One per screen. 40 / 56 px, weight 500, the agorot and the sign at half size in secondary. |
| Ledger list | `ui.defList({ items: [{ term, description, hint, total }], plain })` | Label, dotted leader, value at the end. `total: true` sits under a 3 px double rule in 600. `plain: true` drops the leader and wraps the value beside its label: use it when values are words (a note, a name). |
| Table / list | `ui.dataList({ caption, columns, rows, rowAction, actionsHeader, empty })` | See "Tables become lists". |
| Bento | `.bento` + `.b-N` | See "Bento grid". |
| Field grid | `ui.fieldGrid(fields)` / `.field-grid` | Fields in two columns from 720, one below. |

### Actions

| Component | Builder / class | Spec |
|---|---|---|
| Button | `ui.button`, `ui.linkButton` | 44 px tall, radius 10, weight 500, padding 8 × 20. Primary: accent fill, white text. `secondary`: surface, strong border. `quiet`: text in accent, no edge. `danger`: negative fill. `iconOnly`: 44 × 44. `block`: full width. Disabled: raised fill, disabled text, hairline. Hover darkens (or raised fill for secondary and quiet); press scales to 0.98; focus ring. |
| Which variant | | One primary per view. Cancel in a dialog or confirm bar is `secondary`. A destructive action in a row or on a page is `secondary` and opens a dialog; only the button that confirms it inside the dialog is `danger`. `quiet` is for a minor action in a list of actions. |
| Row buttons | `.cell-actions`, `.row-actions` | Labels never wrap. In a row card the buttons share the width at the bottom of the card. |
| Unavailable action | `ui.unavailable({ label, reason })` | The disabled-looking button stays visible with its reason in 13 px muted under it. In a row card it takes a full row of its own. |
| Text link | `ui.link`, `.cell-link` | Accent, underlined, 44 px tall through padding. `.cell-link` is for links inside rows: its negative margin keeps the row height. |
| Tabs | `ui.tabs({ label, items, current, action, collapse })` | 44 px tabs on a hairline; current: ink text, weight 500, 2 px accent rule. `collapse: true` (five or more tabs) shows a labelled select below 720 and the bar from 720; both are rendered and CSS shows one. A count in a tab is a neutral tag after the label. |
| Segmented control | `ui.segmented({ label, value, options, action })` | Joined buttons in a 44 px frame, one `aria-pressed`: accent fill, white text. Used by `ui.languageSwitch()`, which also keeps the viewer's toggle in step (`FB.setLanguage`). |

### Forms

| Component | Builder / class | Spec |
|---|---|---|
| Field | `ui.field({ id, label, hint, error, control })` | Label 14 / 500 above, control, hint 14 muted, error 14 / 500 negative with an icon. Invalid: negative edge plus an inset 1 px ring, `aria-invalid`. |
| Live error | `FB.fieldError(input, message)` | Sets or clears the error line of the field around `input` without re-rendering, so typing keeps focus. |
| Inputs | `ui.textInput` (`inputMode`, `dir`), `ui.moneyInput`, `ui.numberInput`, `ui.dateInput`, `ui.select`, `ui.textArea` | 44 px, radius 10, strong border, 12 px inline padding. Money and numbers are LTR, 18 px, at the start edge. `.input--short` caps a number box at 7rem. Disabled: raised fill. |
| Text area counter | `ui.textArea({ counter: { max, from } })` | `n / max` in 13 px muted at the end under the area, shown once the text passes `from`; negative and 500 when over `max`. Updated live by the runtime. |
| Password input | `ui.passwordInput({ id, name, value, autocomplete, action })` | Show / Hide is a text button inside the end edge of the input (accent, 14 / 500, 44 px tall); the input keeps 6.5rem of end padding for it. |
| Password rules | `ui.passwordRules({ policy, password, username, failed, metLabel, unmetLabel, showWord, title })` | One line per rule: icon and sentence, 14 px. With `password` the list is live: check in positive = met, ring in muted = not yet. Without it the list only states the rules (small ring). `failed` rules get a cross and negative 500 text; `showWord` shows the "not met" word beside them. `title` puts the list in a raised box. Rules and their order: `FB.password.rules(policy)`; the check: `FB.password.isMet`. Used by change password, the people dialogs, the kid reset dialog and the security preview. |
| Choice | `ui.radioGroup`, `ui.checkboxGroup`, `ui.checkbox` | Each option is a 44 px row with a strong border and radius 10; chosen: accent edge plus inset ring. Group options: `layout: 'row'` (side by side from 720), `error`, `hint`, `disabled`. |
| Choice card | the same, with `description` on an option | Label in 500, description in 14 px secondary under it; the control aligns to the first line. `detailId` gives the description an id for a live preview. `disabled` on an option: raised fill, disabled text. |
| Switch | `ui.switch({ id, name, label, note, checked, disabled, stateText, action })` | A row: name (600) and note (14 muted) at the start; at the end a 44 × 24 track with a 16 px thumb and the state in words ("On", "Off", "Off for the whole bank"). On: accent track, white thumb. Off: surface track, strong border, grey thumb. Rows are divided by hairlines. The word carries the state; colour only supports it. |
| Icon picker | `ui.iconPicker({ legend, name, value, options })` | A grid of tiles (min 88 px wide, 72 px tall): icon 24 px and its name 13 px. Chosen: accent edge, accent-soft fill, accent text. |
| Range | `.range`, `.range-row`, `.range-ends` | A native range in the accent, with an exact number box beside it and the two ends labelled under it. |

### Feedback

| Component | Builder / class | Spec |
|---|---|---|
| Tag | `ui.tag({ label, tone, icon, wrap })`, `ui.tags([...])` | 13 / 500, radius 6, padding 2 × 8, one line. Tones: neutral (raised), `accent`, `positive`, `negative`, `warning`; a status tone comes with an icon or an unambiguous word. `wrap: true` only for a tag that holds a name. A sentence is a notice, never a tag. `ui.tags` wraps several tags as a group. |
| Notice | `ui.notice({ tone, title, body })` | Soft fill in its tone, a hairline in the tone, an icon, radius 10. `info`, `success`, `warning`, `error` (`role="alert"`). After a completed action the next screen shows a success notice at the top (`ctx.go(path, { flash })`). |
| Dialog | `ui.dialog({ id, title, closeLabel, body, footer, open })` | Native `<dialog>`, max 30rem, radius 16, dialog shadow, 45% ink backdrop. Head: h2 and a close icon button. Footer: buttons at the end, secondary cancel first, then the action. Closes with Escape, the close button or `closeDialog: true`. |
| Progress | `ui.progress({ label, value, max, goal, done })` | 8 px track in raised, accent fill; `goal` amber, `done` green. Always next to its line of text (`.progress-line`). |
| Streak marks | `ui.streakMarks`, `.mark-key` | 28 px squares: counted (accent, tick), this month (accent outline, partly filled), counts already (2 px outline, tick), to go (dashed). `.mark-key` names each kind in words. |
| Empty | `ui.emptyState({ title, body, action, icon })` | A dashed box with an icon, for an empty screen or list. |
| Empty inside a card | `ui.emptyNote({ title, body })` | Words only (h3 and a secondary line) when the card or section already has a heading. |
| Error | `ui.errorState({ title, detail, retry })` | Negative-soft box with an icon and Try again; `retry: false` leaves the button out when there is nothing to retry. |
| Loading | `ui.loadingState({ label })` | A spinner and words; no skeletons. |

### Product pieces

| Component | Builder | Spec |
|---|---|---|
| Chart | `ui.chart({ history, projection, goal, maturesOn, legend, description })` | Ink line with a 7% area, dashed projection at 60%, amber dotted goal line with its label, a dot for today. The plot is a slider (arrow keys, pointer); a readout line and earlier / later buttons sit under it, then "Show as a table". 220 px tall on phones, 320 from 720. |
| Money form | `W.moneyForm({ title, plan, cancelTo, inputs, preview, confirm, commitError, below })` | Context line, inputs and the "What will happen" slip (`W.previewPanel`: raised surface, ledger lines, total under the double rule) beside them from 720, then the confirm bar. On phones the bottom bar is hidden and the confirm bar is fixed (register with `formPage: true`). Confirm stays disabled until the preview is good. `below` holds actions that are not part of the form (Decline on an approval), under a hairline. |
| Requests | `W.requestRows` | A table with Approve / Decline per row and one decline dialog per request, rendered beside the list. |
| Rewards | `W.streak`, `W.challenge`, `W.challengeFinished`, `W.achievement`, `W.bonusStatus` | Earned badge: accent tile; open badge: dashed tile. Bonus status is a tag: paid, waiting, over the limit. |
| Plan terms | `W.planTerms`, `W.entryColumns`, `W.entryKind` | Reversed entries are struck through and tagged. |

The signature detail is the ledger line (`ui.defList`): use it for label and amount pairs; use `plain: true` when the values are words.

## Bento grid

`.bento` with `.b-N` on the children. Rows stretch, so cards in a row share a height; `.bento--top` stops that.

- Below 720: one column, in reading order. The balance card comes first.
- 720 to 1023: six columns. `.b-3`, `.b-4`, `.b-6` take half; everything else takes the full row.
- From 1024: twelve columns. `.b-3` … `.b-9`, `.b-12`. No class means the full row.
- Vary the spans in a row (8 + 4, 7 + 5); a row of equal cards is only for a list of the same thing (plan cards are `.b-4`).
- One screen has one `ui.figure`. A chart card is at least `.b-7`.
- To put two cards in one cell, wrap them in `<div class="stack b-4">`.

## Tables become lists

`ui.dataList` renders a table from 720 and a list of row cards below it; CSS shows one. In the list the `primary: true` column is the card title, every other column is a label and value pair, and the row actions sit at the bottom, sharing the width. No column is dropped. Table header: 13 px secondary on raised. Cells: 12 × 16 padding, hairline between rows, amounts aligned to the end (`align: 'end'`). Because the mockup renders cells twice, nothing with an `id` (a dialog, an input) goes inside a cell; the real app renders one or the other and has no such limit.

## Navigation containers

- From 1024: a sidebar on the page background, 240 px, sticky and as tall as the viewport, with the brand, the full nav list and "signed in as"; a hairline divides it from the content. Items are 44 px rows with an 18 px icon. Current item: white surface, hairline, ink text in 500, accent icon.
- Below 1024: a 56 px top bar (brand and name) and a fixed 64 px bottom bar. Kid: Home, Rewards, Account. Parent: Overview, Plan types, Liability and More, which opens a sheet with People, Security, Rewards, Account. Current tab: ink text in 500 and a 2 px accent rule on top. The sheet closes on Escape or a click outside.
- Form pages (`formPage: true`) hide the bottom bar below 1024 and show the fixed confirm bar instead.
- `bare: true` screens (sign-in) have only the top bar and a 28rem column.

## Sample data and catalogs

- `FB.data` (`data.js`) is the one source for people, plans, entries, requests, policies and today's date (5 December 2026). People: parents Admin and Dana; kids נועה and עומר; one deactivated kid, יעל (id 5). `FB.data.kids()` gives the active kids, `allKids()` adds her.
- `FB.data.policies` are the bank's shipped defaults: kid 8 characters, a lowercase letter, a digit, not the username; parent 12 characters, lowercase, uppercase, digit, symbol, not the username; no expiry, 5 failed attempts, 5 minutes locked.
- Shared catalogs, copied whole from `web/src/lib/i18n`: `FB.cat.common`, `.errors` (every error code and the password-rule sentences), `.terms`, `.entries`; plus `.app`, `.chart`, `.rewards`, `.notFound`. Feature catalogs are pasted at the top of the screen file that uses them. Wording is never written or shortened in a screen.

## What unslop changed and why

Pass 1 → pass 2 (the foundation):

- Navy sidebar, top bar, hero cards and preview panel became paper surfaces with hairlines: when everything is highlighted, nothing is; now the balance figure is the only loud thing.
- Gold was on tiles, tabs, kickers, marks and progress. It now means one thing, the goal.
- Decorative icon tiles in stat and reminder cards, and icons on primary buttons, were removed. A stat is a label and a number.
- Tinted shadows on every card and the hover lift went; depth is a hairline, shadows only under the sheet and dialogs.
- Weight 700 everywhere became 400 / 500 with rare 600; pill tags became small 6 px tags.
- The balance got its own treatment and definition lists got the ledger leader and the double rule above totals.
- Nested cards in the rewards strip became columns divided by hairlines; notices lost the thick coloured stripe.

Final pass (all screens):

- Things five builders had each made by hand became one component each: choice card, switch, segmented control, password input, password rules, text area counter, icon picker, collapsing tabs, empty note, plain fact list.
- Red buttons in table rows became secondary; red is kept for the button that confirms inside a dialog. Dialog cancel is always secondary.
- Password rules lost their tag-as-icon; they are an icon and a sentence.
- Dates and password policies now match the real app; one deactivated kid and one set of bonus limits are used on every screen.
- Kept on purpose although unslop would change them: the wording (locked, including full stops and one "Done!"), and 44 px navigation rows (the accessibility floor wins over a denser sidebar).

## Rules for screens

- Build with `ui.*` and `W.*` inside the `html` template; interpolated values are escaped, builders and `t()` return safe HTML. Use only classes from `redesign.css`: no `style` attributes, no new CSS, no new icons.
- Logical properties only; every `:hover` inside `@media (hover: hover)`; nothing depends on colour alone; no remote URL.
- Register with `FB.registerScreen({ id, route, role, title, path?, entries?, states, formPage?, bare?, actions, render(ctx), mount? })`; the id from `SCREENS.md` replaces the placeholder. `default` is added to `states`; branch on `ctx.state` in `render` for loading, load error, empty, each dialog open and each form state.
- Clicks: `ui.link`, `ui.linkButton({ to })`, `ui.card({ to })` or `ui.button({ go, flash })` navigate; `ui.button({ action, arg })` or a control with `action` calls `actions[name](ctx, element, event)` (`arg` arrives as `element.getAttribute('data-arg')`). In a handler: `ctx.set(patch)` keeps values in `ctx.local` and re-renders; `ctx.patch(selector, html)` replaces one part and keeps focus; `ctx.go(path, { flash })` navigates and shows the success notice. Dialogs: `openDialog: id`, `closeDialog: true`. A dialog that a viewer state opened stays closed once the person closes it.

```js
registerScreen({
  id: 'parent-security',
  route: '/parent/security',
  role: 'parent',
  title: { he: 'אבטחה', en: 'Security' },
  states: [{ id: 'loading', label: { he: 'טוען', en: 'Loading' } }],
  actions: {
    save(ctx) { ctx.go(paths.parentSecurity(), { flash: t('saved') }); },
  },
  render(ctx) {
    if (ctx.state === 'loading') return ui.page({ title: t('title'), body: ui.loadingState({}) });
    return ui.page({
      title: t('title'),
      body: html`<div class="bento">${ui.card({ cls: 'b-6', title: t('parents'), body: ui.button({ label: t('save'), action: 'save' }) })}</div>`,
    });
  },
});
```
