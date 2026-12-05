# Family Bank redesign: direction

Open `index.html` through a local server (`python3 -m http.server` in this folder). `app.html` is the app itself; `index.html` is the viewer around it.

## Character

A family's own bank, drawn like a savings passbook: warm paper, ink, ruled ledger lines. Exact and steady, a little warm. The chrome is quiet so that two things carry the screen: the balance figure and the growth chart.

## Tokens

All in `:root` of `redesign.css`. Contrast is measured against the surfaces the colour is used on.

| Token | Value | Used for | Contrast |
|---|---|---|---|
| `--color-page` | `#f6f5f3` | page background | |
| `--color-surface` | `#ffffff` | cards, tables, inputs, bars | |
| `--color-raised` | `#efeeea` | table header, preview slip, neutral tag, progress track | |
| `--color-text` | `#1a1d23` | primary text | 16.9 on surface, 15.5 on page, 14.5 on raised |
| `--color-secondary` | `#4f545d` | labels, supporting sentences | 7.6 / 7.0 / 6.6 |
| `--color-muted` | `#676c75` | meta, captions, icons | 5.3 / 4.8 / 4.55 |
| `--color-disabled` | `#8a8f98` | disabled text only | 2.8 on raised (exempt) |
| `--color-hairline` | ink at 10% | card and row dividers (not control edges) | |
| `--color-border-strong` | `#7a7f88` | edges of inputs, choices, secondary buttons | 4.0 on surface, 3.7 on page |
| `--color-accent` | `#17375e` | primary button, links, selection, chart line | 12.0 on surface; white on it 12.0 |
| `--color-accent-hover` | `#0f2947` | primary button hover | |
| `--color-accent-soft` | `#e6ecf3` | info notice, accent tag | accent on it 10.1 |
| `--color-goal` | `#8f6400` | the goal line and goal progress, nothing else | 5.3 on surface |
| `--color-positive` / `-soft` | `#1a6b3c` / `#e3f1e7` | money in, "met", success | 6.5 on surface, 5.6 on soft |
| `--color-negative` / `-soft` | `#a5302a` / `#f9e6e3` | money out, errors, danger button | 6.9 on surface, 5.7 on soft; white on it 6.9 |
| `--color-warning` / `-soft` | `#7a5200` / `#f8edd0` | warnings | 5.9 on soft |
| `--color-focus` | `#b45f00` | 3 px focus ring, 2 px offset | 4.6 on surface, 4.2 on page |

**Type.** Heebo Variable, bundled (`assets/fonts`, Hebrew and Latin subsets). Sizes: 13 `--text-xs`, 14 `--text-sm`, 16 `--text-base`, 18 `--text-md`, 24 `--text-lg`, 28 `--text-xl` (h1 phone), 32 `--text-2xl` (h1 from 720), 40 / 56 `--text-figure` (the balance). Weights 400 and 500; 600 only for h2, h3, totals and row titles. Hierarchy comes from size and colour. Numbers are tabular everywhere.

**Spacing.** 4 px grid: `--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 20, `-6` 24, `-8` 32, `-10` 40, `-12` 48, `-16` 64. Card padding 16 on phones, 24 from 720. Bento gap 16.

**Radii.** `--radius-sm` 6 (tags, marks), `--radius-md` 10 (buttons, inputs, notices), `--radius-lg` 14 (cards, tables, sheet), `--radius-xl` 16 (dialogs). No pills.

**Elevation.** Cards are flat: surface plus hairline. Only floating things have a shadow: `--elev-float` (More sheet), `--elev-dialog`.

**Motion.** One curve `--ease`, `--duration-fast` 150 ms for colour and press, `--duration-enter` 220 ms for the sheet and dialog rise. Both become 0 under `prefers-reduced-motion`. Hover changes colour or border, never position.

## Icons

`FB.icons` in `app.js`: inline SVG, 24 viewBox, drawn 18 px, stroke 1.5, round caps and joins, no fill, `currentColor`. Use `ui.icon(name)`. Icons appear in navigation, in status tags and notices, on back links and icon buttons, and in achievement tiles. They do not decorate titles, stats or primary buttons. `back` and `forward` mirror in RTL.

## Components and states

Builders are in `FB.ui` (`app.js`); composed pieces in `FB.widgets` (`widgets.js`).

| Component | Builder / class | States and variants |
|---|---|---|
| Page | `ui.page` | back link, title (user text allowed), actions; `.page-meta` for tags, `.page-context` for a line under the title |
| Section | `ui.section` | title, optional link at the end |
| Card | `ui.card` | default; `variant: 'warning'`, `'raised'`; `to:` makes the whole card a link; `tag:` in the head |
| Stat | `ui.stat` | label, value, note; `ui.figure(agorot)` as the value for the one balance per screen |
| Tag | `ui.tag` | neutral, `accent`, `positive`, `negative`, `warning`; an icon with status tones |
| Button | `ui.button`, `ui.linkButton` | primary, `secondary`, `quiet`, `danger`; `iconOnly`; `block`; disabled; hover, press, focus |
| Unavailable action | `ui.unavailable` | disabled-looking button with the reason under it |
| Field | `ui.field` + `textInput`, `moneyInput`, `numberInput`, `dateInput`, `textArea`, `select`, `radioGroup`, `checkboxGroup`, `checkbox` | hint, error (icon and text, red edge), disabled |
| Notice | `ui.notice` | `info`, `success`, `warning`, `error`; each has its own icon |
| Dialog | `ui.dialog` | native `<dialog>`; opened by `openDialog: id`, closed by `closeDialog: true`, Escape or the close button |
| Tabs | `ui.tabs` | current tab: ink text and a 2 px accent rule |
| Progress | `ui.progress` | accent; `goal: true` amber; `done: true` green; always with its line of text |
| Streak marks | `ui.streakMarks` | counted (solid with a tick), this month (outlined, partly filled), to go (dashed) |
| Ledger list | `ui.defList` | label, dotted leader, figure; `total: true` puts the row under a double rule; `hint` |
| Table / list | `ui.dataList` | see below; `empty` text; `rowAction` |
| Chart | `ui.chart` | history, dashed projection, goal line, selected point, readout, earlier / later buttons, "show as a table" |
| Empty, error, loading | `ui.emptyState`, `ui.errorState`, `ui.loadingState` | error has Try again (returns to the default state) |
| Money form | `W.moneyForm`, `W.previewPanel`, `W.amountField`, `W.noteField` | preview empty / loading / ready / refused; confirm disabled until the preview is good; commit error |
| Requests | `W.requestRows` | table with Approve / Decline and a decline dialog per request |
| Rewards | `W.streak`, `W.challenge`, `W.challengeFinished`, `W.achievement`, `W.bonusStatus` | earned / open badge; bonus paid, waiting, over limit |
| Plan terms | `W.planTerms`, `W.entryColumns`, `W.entryKind` | reversed entries are struck through and tagged |

The signature detail is the ledger line (`ui.defList`): use it for label and amount pairs only, never for prose.

## Bento grid

`.bento` with `.b-N` on the children. Rows stretch, so cards in a row share a height; add `.bento--top` to stop that.

- Phone (below 720): one column, in reading order. The balance card comes first.
- 720 to 1023: six columns. `.b-3`, `.b-4`, `.b-6` take half; everything else takes the full row.
- From 1024: twelve columns. `.b-3` … `.b-9`, `.b-12`. No class means the full row.
- Vary the spans in a row (8 + 4, 7 + 5); avoid rows of equal cards with the same kind of content, except lists of the same thing (plan cards are `.b-4`).
- One screen has one `ui.figure`. A chart card is at least `.b-7`.
- To put two cards in one cell, wrap them in `<div class="stack b-4">`.

## Tables become lists

`ui.dataList` renders both a table (from 720) and a list of row cards (below 720); CSS shows one. In the list the `primary: true` column is the card title, every other column is a label and value pair, and the row action sits at the bottom, full width. No column is dropped. Because cells are rendered twice, never put an element with an `id` (a dialog, an input) inside a cell: render dialogs next to the list, as `W.requestRows` does.

## Navigation containers

- From 1024: a sidebar on the page background, 240 px, with the brand, the full nav list and "signed in as". Current item: white surface, hairline, ink text.
- Below 1024: a top bar (brand and name) and a fixed bottom bar. Kid: Home, Rewards, Account. Parent: Overview, Plan types, Liability and More, which opens a sheet with People, Security, Rewards, Account. Current tab: ink text and a 2 px rule on top.
- Screens with `formPage: true` hide the bottom bar below 1024 and show the fixed confirm bar (`ui.confirmBar`, built into `W.moneyForm`).
- `bare: true` screens (sign-in) have only the top bar.

## Pass 1 → pass 2: what unslop changed and why

- Navy sidebar, top bar, hero cards and preview panel became paper surfaces with hairlines: when everything is highlighted, nothing is; now the balance figure is the only loud thing.
- Gold was on tiles, tabs, kickers, marks and progress. It now means one thing, the goal (chart line and goal progress).
- Decorative icon tiles in stat and reminder cards, and icons on primary buttons, were removed. A stat is a label and a number.
- Tinted shadows on every card and the hover lift went; depth is a hairline, shadows only under the sheet and dialogs.
- Weight 700 everywhere became 400 / 500 with rare 600; pill tags became small 6 px tags.
- The balance got its own treatment (`ui.figure`: large, with the agorot and the sign set smaller) and definition lists got the ledger leader and the double rule above totals. These two are what make it this product.
- Nested cards in the rewards strip became three columns divided by hairlines; notices lost the thick coloured stripe.
- Fixed: short names breaking per letter in tables, a lost space before names in links, holes beside tall cards in the bento.
- Kept on purpose although unslop would change them: the wording (locked, including full stops and one "Done!"), and 44 px nav rows (the accessibility floor wins over a denser sidebar).

## Rules for screen builders

**Your file.** One file per builder in `screens/`, already created and listed in `screens/manifest.js`: `kid-auth.js`, `parent-money.js`, `parent-plans.js`, `parent-admin.js`, `parent-rewards.js`. Edit only your file. Do not edit `redesign.css`, `app.js`, `widgets.js`, `data.js`, `placeholders.js`, `reference.js` or `manifest.js`; if something is missing, note it in your report. `reference.js` is the worked example for everything below.

**Register a screen.** Call `FB.registerScreen` with the id from `SCREENS.md`; the same id replaces the placeholder. Keep `route`, `role`, `path`, `formPage`, `bare` and `entries` as they are in `placeholders.js`.

```js
const t = FB.messages({ he: { title: 'אבטחה', saved: 'נשמר.' }, en: { title: 'Security', saved: 'Saved.' } }); // paste from the feature's messages.ts
registerScreen({
  id: 'parent-security',
  route: '/parent/security',
  role: 'parent',
  title: { he: 'אבטחה', en: 'Security' },
  states: [{ id: 'empty', label: { he: 'ריק', en: 'Empty' } }, { id: 'loading', label: { he: 'טוען', en: 'Loading' } }],
  actions: {
    save(ctx) { ctx.go(paths.parentSecurity(), { flash: t('saved') }); },
    pick(ctx, element) { ctx.set({ tab: element.getAttribute('data-arg') }); },
  },
  render(ctx) {
    if (ctx.state === 'loading') return ui.page({ title: t('title'), body: ui.loadingState({ label: FB.cat.common('loading') }) });
    return ui.page({
      title: t('title'),
      body: html`<div class="bento">
        ${ui.card({ cls: 'b-8', title: t('title'), body: ui.button({ label: t('saved'), action: 'save' }) })}
      </div>`,
    });
  },
});
```

**Markup.** Build with `ui.*` and `W.*` inside the `html` template. Interpolated values are escaped; builders and `t()` return safe HTML. Use only classes from `redesign.css`. No `style` attributes, no `<style>`, no new CSS, no new icons.

**Copy.** Paste each feature's `messages.ts` catalog verbatim into `FB.messages({ he, en })` and read it with `t(key, vars)`. Shared catalogs: `FB.cat.common`, `.entries`, `.terms`, `.chart`, `.rewards`, `.errors`, `.app`. Never write or shorten wording. Check that the key exists in `FB.cat` before using it.

**Formatting.** Money `ui.money(agorot)` (`{ signed: true }` for + / −); numbers and dates in a Hebrew sentence `ui.num(f.date(iso))`; user-typed text `ui.userText(text)`; `f.date`, `f.dateTime`, `f.percent(bp)`, `f.months(n)`, `f.list([...])`.

**States.** List them in `states` (`default` is added for you) and branch on `ctx.state` in `render`. Every screen needs each state the real screen has: loading, load error (`ui.errorState`), empty, and each dialog open (`ui.dialog({ ..., open: ctx.state === 'x-dialog' })`), plus form states (invalid field, refused preview, success).

**Clicks.**
- Navigate: `ui.link`, `ui.linkButton({ to })`, `ui.card({ to })`, or `ui.button({ go: path, flash: 'text' })`. Paths come from `FB.paths`.
- Screen logic: `ui.button({ action: 'name', arg })` or a control with `action:`; handlers live in `actions` as `name(ctx, element, event)`; `arg` arrives as `element.getAttribute('data-arg')`, a typed value as `element.value`.
- In a handler: `ctx.set({ key })` keeps a value in `ctx.local` and re-renders; `ctx.patch(selector, html)` replaces one part without losing focus (use it for live previews); `ctx.go(path, { flash })` navigates and shows a success notice at the top of the next screen.
- Dialogs: `ui.button({ openDialog: 'id' })` and, inside, `ui.button({ closeDialog: true })`.
- With `flash` as a button attribute pass plain text (`f.money`); with `ctx.go` a `t()` result is fine.

**Sample data.** Read through `FB.data` helpers (`plan`, `plansOf`, `summary`, `entriesOf`, `user`, `kids`, `pendingRequests`, `home`, `series`). If you need data that is not there, add it in your own file as `FB.data.yourThing = ...` at the top; do not edit `data.js`. Keep the people (Admin, Dana, נועה, עומר), the plans and today's date (05.12.2026) consistent with it.

**Layout.** Follow the bento rules above, keep every section, field, column and button of the real screen, and check 360 and 1280 in both languages: no sideways scroll, controls 44 px, nothing depends on colour alone.
