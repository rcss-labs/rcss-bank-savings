# Family Bank redesign: direction and build notes

Open `index.html` in a browser. It is one file with no network requests. The dark bar at the top belongs to the mockup: it lists every drawn screen, can fail the next save, and resets the sample data.

The owner approved this design. The screens that are not drawn here are to be built straight in the app in the same style, so this file is written for the people who build them.

## What is drawn and what is not

Drawn, in English and Hebrew, at phone and desktop widths:

- Sign in, with the wrong-password, signed-out and locked states.
- Parent: overview, plan page (active, ended, closed), approve a request, decline a request (dialog).
- Parent money actions, each as details, review, done: deposit, early withdrawal, payout, move to another plan, bonus, reverse an entry. Each has its refusal state (for example a locked plan) and its failed-save state.
- Kid: my savings, plan page, rewards, ask to deposit (details, review, sent).
- States: loading, could not load, not found, and one "Not drawn yet" page.

Not drawn (links lead to the "Not drawn yet" page): forced password change, account, kid page for parents, people, plan types (list, new, edit), open a plan, liability, security, parent rewards (all five tabs), rename or edit the goal, and the remaining dialogs. On the kid side: monthly recap, what-if simulator, earnings and forecast cards, and the reminder. Empty states are not drawn.

Two corrections asked for after the first review are not done: a more playful kid home with the streak and challenge shown as pictures, and the redesign of kid rewards (it is still the first version).

## The language

- **A green counter.** The header grows into a full-width band that holds the page's one key figure, set large, with the main actions beside it. Use the full band on pages with a figure or a money action. Simple settings pages get the slim header instead (`.hero.light.slim`): a title on white with a rule under it.
- **When a surface is allowed.** Content sits on the white page, grouped by space, type size and fine rules. A contained surface (white, rounded, lifted) is only for a real object: the work queue, the slip on a review step, the receipt, the kid's chart sheet, a dialog. Never a row of bordered panels with title bars. On kid screens a plan may be a tinted tile in its own pale colour.
- **Savings stamps.** Each plan has a colour family and a drawn emblem, shown as a perforated stamp in lists, headers, the queue, the chart and the receipt.
- **Kids are monograms** in ink. Colour belongs to plans.
- **Money actions** are always details, review, done. The plan sits beside the form with its balance before and after, its goal and what is left of its limits. Done is a receipt with a torn edge and the plan's stamp.
- **Dialogs** use the native `<dialog>`: focus is trapped, Escape closes, focus returns to the opener, and at every width the dialog is a centred panel that fits its content, with a long one scrolling inside.
- **Motion.** Steps slide in, a changed balance counts up, rows and stamps respond to hover and press. All of it is off under reduced motion.

## Tokens

| Token | Value | Use |
|---|---|---|
| `--brand` / `--brand-2` | `#0b4a3a` / `#083b2e` | header band, primary button / its hover |
| `--on-brand` | `#cfe2da` | secondary text on the band |
| `--mint` / `--wash` | `#e4f0ea` / `#f2f5f3` | notes and kid header / hover and quiet fills |
| `--ink` / `--ink2` / `--ink3` | `#14201b` / `#46524c` / `#59655f` | text, secondary text, dimmed text |
| `--line` / `--edge` | `rgb(20 32 27/.14)` / `#727d77` | rules / input and button outlines |
| `--bad` / `--bad-soft` | `#a3271f` / `#fbe9e6` | errors |
| `--warn` / `--warn-bg` | `#6b4400` / `#fbf1d8` | "Ready to collect" |
| `--focus` | `#1257c7` | focus ring, 3px (white on the band) |
| `--lift` | `0 1px 2px rgb(20 32 27/.08), 0 14px 36px rgb(20 32 27/.13)` | the only elevation |
| radius | 8px controls, 14px sheets, 16px dialogs, 20px kid tiles | |

Plan colour families (deep / mid / pale). The four mid tones pass the dataviz palette check against each other on white:

| Emblem | Deep | Mid | Pale |
|---|---|---|---|
| sprout | `#0b5a63` | `#0a9aa6` | `#dcf2f3` |
| bike | `#1f3a8a` | `#3b5fc4` | `#e0e7fa` |
| coins | `#8c2a3d` | `#d4546a` | `#fbe3e7` |
| tent | `#6f4a00` | `#b47a00` | `#fbeecb` |

Charts: the line is the plan's deep colour on white and white on the band; the goal is a dotted line in ink (`#f4cf6a` on the band); time runs left to right in both languages.

## Type

**Hebrew is set in Rubik throughout. This is the owner's decision.** In Hebrew every character comes from Rubik: headings, figures, text, digits, the shekel sign and Latin words. In English, figures and headings are Frank Ruhl Libre and text is Heebo, and any Hebrew character (the language button, a Hebrew name) comes from Rubik. All three are under the SIL Open Font License and embedded as variable woff2; only Rubik has a Hebrew subset in the file. The CSS variables are `--disp` (figures, headings) and `--text`.

| Role | English | Hebrew (Rubik) |
|---|---|---|
| Key figure (`.fig`) | Frank Ruhl Libre 500, 52 to 88px, line 1 | 500, 42 to 72px, line 1.05 |
| Page title `h1` | Frank Ruhl Libre 500, 30px (36px from 700px wide) | 600, 27px (32px) |
| Section title `h2` | Frank Ruhl Libre 600, 22px | 600, 20px |
| Receipt figure | Frank Ruhl Libre 500, 44px | 500, 38px |
| Before and after figures | Frank Ruhl Libre 500, 36px | 500, 30px |
| Text | Heebo 400, 16px, line 1.5 (17px on kid screens) | 400, 16px (17px) |
| Labels, buttons | Heebo 500, 15px | 500, 15px |
| Secondary | Heebo 400, 14px | 400, 14px |

Figures are tabular everywhere. Money is always left to right inside its own `<bdi>`: `₪190.00` in English, `190.00 ₪` in Hebrew. Dates are `dd/mm/yyyy` and `d.m.yyyy`.

## Drawings

- **Stamps:** `stamp(kind, size)` and `EMBLEM` in `src/bank.src.html`. A 60 by 72 stamp: white paper with perforated edges (an SVG mask), a field in the family's mid colour, a fine inner frame, and an emblem on a 48 by 48 field drawn only in white, the family's pale tone and its deep tone.
- **Badges:** `badge(icon, size, earned)` and `BADGE` in `src/s2.base.js`. A scalloped seal with an emblem in the same three-tone style, one for each of the sixteen icon names the app offers (sprout, coins, piggy-bank, rocket, flag, target, flame, trophy, star, medal, gem, mountain, calendar, lock, gift, crown). Not earned is the same drawing in grey. The badges are not yet used on a screen; all sixteen were rendered at 96 and 48 px and looked at once.
- **Also in `s2.base.js`, unused so far:** `ring()` for a challenge, `punch()` for a streak as a punch card, and the sample data for plan types, people, password policies and rewards.

## Needs API or client work

- A plan has no emblem or colour field. Add one (the achievements icon picker can be reused) or map plan types to emblems in the client.
- Sparklines on the overview need the balance series of every plan (`getSeries`, one call per plan).
- The statement shows a running balance per entry; `Entry` has none, so the client computes it or the API adds `balance_after`.
- Review and done are separate steps with their own addresses; the app shows a preview panel on one page.
- Asking to deposit from the kid home needs a plan: the mockup sends the kid to the goal plan.

## Source

`src/` holds everything needed to rebuild: `node src/build.mjs` writes `index.html`.

- `bank.src.html`: tokens and base CSS, the sample ledger (every figure is computed from it), stamps, overview, plan page, statement, chart.
- `s2.css`: dialogs, form parts, the before-and-after panel, Hebrew type overrides, and styles for the parts not yet used.
- `s2.base.js`: shared data and helpers, form parts, badges, shell, loading and error views, dialog handling.
- `s2.money.js`: the money actions (`FLOWS`, one entry per action) and the request approval.
- `s2.kid.js`: kid screens. `s2.router.js`: routes, the screen list, actions.
- `shots.mjs`, `crawl.mjs`: the screenshot audit and the link crawl. They need `playwright-core` and have absolute paths from the machine they were written on.

## Checks and gaps

The audit covers every drawn screen in both languages at 390 and 1440: console errors, external requests, horizontal overflow, and contrast of every text node against WCAG AA. The crawl follows every link for both roles. Not run: screen reader, axe, browsers other than Chromium.
