# Family Bank: design direction

Open `index.html` in a browser to see every screen in the four combinations (Hebrew and English, 360 px and 1280 px). Mockups are static HTML and CSS; the only script is a few lines that read `?lang=he|en` and set `lang`, `dir` and the links. Task 12 copies `tokens.css` into `web/src/styles/tokens.css` unchanged and builds the components below from it. Dark mode is out of scope.

## Character

Family Bank is a real bank for early teens and their parents: precise, calm and trustworthy, never a toy. It looks like a well-kept ledger: warm paper surfaces, ink-coloured text, one deep petrol-blue accent, large tabular figures, hairline borders instead of shadows, and no mascots, coins, avatars, gradients, glows or emoji (spec section 8).

## Typeface

**Heebo**, one variable family that covers Hebrew and Latin, bundled through the npm package `@fontsource-variable/heebo` and imported from `fonts.css` (Task 12). No CDN. The token is `"Heebo Variable", "Heebo", system-ui, …`. Chosen over Rubik (rounder, friendlier than the tone wants) and Assistant (narrower digits). Heebo's figures are already tabular; `font-feature-settings: "tnum", "lnum"` is set on `body` anyway, and every amount sits in `<bdi class="amt">` (`direction: ltr`, `unicode-bidi: isolate`, `white-space: nowrap`, `tabular-nums`) so a Hebrew sentence never reorders a number. The mockups only name the family and fall back to system fonts; nothing is fetched.

## Tokens (all in `tokens.css`)

Type scale (rem on a 16 px root): xs 0.8125, sm 0.875, base 1, md 1.125, lg 1.375, xl 1.75, display 2.5. Weights 400, 500, 700. Line height 1.5 for text, 1.2 for headings and figures. Display size is for the two headline totals only.

Spacing (4 px base): 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 (`--space-1` to `--space-16`).

Radii: 6 (chips, badges), 10 (controls), 16 (cards, sheets), full (progress, switch).

Elevation: cards and tables use a 1 px border and no shadow. Only floating things (the More sheet) use `--elev-2`.

Light-mode colour, with contrast ratios measured against the surface they sit on:

| Token | Value | Used for | Contrast |
|---|---|---|---|
| surface | #F5F2EB | page | text on it 14.2:1 |
| surface-raised | #FFFFFF | cards, inputs, bars | text on it 15.9:1 |
| surface-sunken | #ECE7DB | table header, wells, disabled fill | muted on it 5.3:1 |
| text | #1C2421 | body | see above |
| muted | #566059 | secondary text | 5.9:1 on surface, 6.5:1 on white |
| accent | #174A63 | links, primary button, active nav | 8.6:1 on surface; white on it 9.6:1 |
| accent-soft | #DDE9EF | selected row, selected choice | accent on it 7.7:1 |
| positive | #1B6B3A | gains, "met", active | 5.9:1 on surface; 5.5:1 on its soft fill |
| negative | #A3302B | money out, errors | 6.2:1 on surface; 5.7:1 on its soft fill |
| warning | #7A4F00 | shortfall, matured, "no cap" | 6.4:1 on surface; 6.2:1 on its soft fill |
| border | #D8D2C4 | dividers (decorative only) | 1.35:1, never the only edge of a control |
| border-strong | #7D847C | input and control outlines | 3.8:1 on white (needs 3:1) |
| focus | #9A5200 | focus ring | 5.3:1 on surface, 5.9:1 on white |
| disabled | #8E948D | disabled text only | exempt, paired with a label such as "unavailable" |

All body and label text is at least 4.5:1. Focus is a 3 px ochre ring with a 2 px offset, so it is distinct from the blue accent and visible on every surface.

## Layout and breakpoints

Phone below 720 px: single column, tables become lists, bottom bar. 720 to 1023 px: fluid; two-column grids start, tables are tables again, the bottom bar stays. From 1024 px: side bar (15 rem), content up to 72 rem, the chart and the entry table sit beside the terms. Nothing is hidden at any width; no horizontal page scroll at 360 px. Every interactive target is at least 44 by 44 px (`--target-min: 44px`). Every `:hover` rule sits inside `@media (hover: hover)`.

## Navigation

Same items, same order for each role; only the container changes.

- Kid: Home, (Rewards, reserved: plan 3 inserts it between the two), Account. Two items fit a bottom bar on phones and a side bar on desktop.
- Parent: Overview, Plan types, Liability, People, Security, (Rewards, reserved, before Account), Account.
- Phone: seven parent items do not fit a bottom bar and a scrolling bar hides items off-screen, so the decision is a **More sheet**: the bar shows Overview, Plan types, Liability and a fourth item, More (a `<details>`); the sheet opens above the bar with People, Security, Rewards (when it exists) and Account. Every item is one tap away from a visible control (a bar item, or More then the item); More is highlighted when the current page is inside it. The mockups render the sheet with `<details>`; Task 12 builds it with `useMediaQuery` so the DOM contains only one of the two navs.
- Desktop: the side bar lists all items. The brand and the signed-in name sit at its top and bottom.
- Money forms hide the bottom bar on phones because the confirm bar takes its place; the side bar stays on desktop.
- Sub-screens (kid plan, parent kid, plan, forms, edit, open plan) show a Back link above the title; the chevron mirrors in RTL. The select chevron is a down-pointing icon and does not mirror in either direction.

## Components Task 12 builds

States for every interactive component: default, focus (ochre ring), disabled (sunken fill, `aria-disabled`, plus a stated reason where it matters), error (red 2 px border, message tied with `aria-describedby`, icon plus text), pending (spinner and `aria-busy`, the label changes to "Saving").

AppShell (side bar, top bar, bottom bar, More sheet), PageHeader (title, subtitle, action group, Back link), Card and CardLink, StatBlock (label above a display figure), Button (variants primary, secondary, danger, quiet; with leading icon), TextField and MoneyField (label, hint, error), SelectField, DateField (a native `<input type="date">`, `min` set to the earliest allowed day), Checkbox and RadioCard (a bordered choice that is also the hit area), Switch, SegmentedControl (language), Tag (neutral, accent, positive, warning, negative; always icon or text), Notice (info, warning, error, positive; role `alert` for errors), ProgressBar, DataList (a table from 720 px up, a card list below), KindLabel (icon plus text), Amount (`<bdi>` rule above), UserText (`<bdi dir="auto">`), PreviewPanel (labelled facts with a bold total, `aria-live`; states: current, refreshing = dashed border, dimmed figures, a spinner line and `aria-busy`, Confirm disabled; refused = the API's translated error inside the panel in place of figures, Confirm disabled; see `states.html`), Dialog (full-height sheet below 720 px with a close button and a pinned Save and Cancel row; a centred 32 rem panel from 720 px; focus trapped, Escape closes; used for rename and edit goal on the plan screen), ConfirmBar, Chart, ChartReadout, Slot (empty reserved area), Skeleton, StatePanel (empty, error, session expired, not found), PasswordRules (met and unmet with icon and text).

## Table to list rule

Below 720 px each table row becomes a card. The first cell is the card title, shown without a label; every other cell is a line "label, value" with the label at the start and the value at the end. Every column keeps its data. Action cells go at the bottom of the card as buttons. The label text equals the column header.

| Table | Card title | Labelled lines, in order |
|---|---|---|
| Entries (kid) | Kind (icon and label, plus "Reversed" badge) | Date, Note, Amount, Balance |
| Entries (parent) | Kind | Date, Note, Amount, Balance, Recorded by, Action (Reverse) |
| Kid plans (parent kid) | Plan name (link) | Type, Balance, Rate, Ends, Status |
| Liability | Plan name | Kid, Balance today, After tax today, Matures, At maturity (no more deposits), At maturity (monthly deposits continue, with the "No monthly cap" badge); the total row is its own card |
| People | Name | Username, Role, Language, Last sign-in, Status, then Reset password and Deactivate |
| Plan types | Name | Rates, Term, Caps, Early withdrawal, Tax, Kind, Status, then Edit and Stop offering |
| Ready to collect (overview) | Kid | Plan, Balance, Matured on, then Pay out and Roll over |

## Money forms

Only the deposit form has an effective-date field (the API accepts a date only there). Withdrawal, payout and rollover show a read-only line, "Recorded today, dd.mm.yyyy". Layout, top to bottom: page title and plan context line, then the inputs, then the preview directly under them, then the confirm bar. On phones the confirm bar is fixed to the bottom of the screen with Cancel (secondary) and the confirm button (primary, grows); the page has bottom padding so nothing hides behind it. On desktop (1024 px and up) the inputs and the preview sit side by side (inputs first in reading order), and the confirm bar is a plain row under them. The preview is "what will happen": every figure comes from the API dry run (new balance, penalty, tax, cash to hand over, cap remaining), the total line is bold with a rule above it, and Confirm is disabled until the preview matches the typed inputs.

Rollover: the two tax outcomes ("Charge tax", "Waive the tax") are two radio cards. They sit **side by side from 720 px up and stacked on phones**; each card states what the new plan receives. The preview below follows the selected card.

## Charts

Time runs left to right in both languages: the chart wrapper sets `direction: ltr` and axis labels are numeric month and year. **Text is real size.** The SVG is sized to the measured container width (a `ResizeObserver`; `width`, `height` and `viewBox` all equal the rendered CSS pixels), so axis text is 12 px at every width; nothing scales through the viewBox. On phones the chart uses fewer ticks (three on the time axis; the first label is anchored at its start and the last at its end so none is clipped). The mockups draw a 279 px phone size and a 533 px wide size and switch by media query. The history is a solid 3 px line with dots; the projection is a dashed line of the same colour (the legend names both, so colour is not needed); the goal is a dotted ochre line labelled "Goal". The selected point is a larger ringed dot with a thin vertical guide and is described in a **text read-out under the chart** ("Selected point, 01/11/2026, balance 237.10 ₪, history") with earlier and later buttons (44 px, `dir=ltr`, earlier is always on the left) for touch and keyboard; there is no hover bubble. The SVG `title` and `desc` are plain text in the current language only. The same data is always available as a table under "Show as a table" (a compact table at every width). The chart draws only with the tokens above; the legend sits above it.

## Entry kinds without colour

Every entry shows an icon, a text label and a sign. Deposit: down-arrow into a tray, "Deposit", plus. Interest: percent mark, "Interest", plus. Withdrawal: up-arrow out of a tray, "Withdrawal", minus. Bonus: star, "Bonus", plus. Penalty: triangle, "Penalty", minus. Tax: document, "Tax", minus. Payout: banknote, "Payout", minus. Reversal: undo arrow (mirrors in RTL), "Reversal", the sign of the effect. A reversed entry carries a "Reversed" badge and its label is struck through. Money out is also tinted red and money in is plain text, but the tint is only a reinforcement.

## Open a plan

Accepted deposit sources are fixed by the plan type and are not editable on the open-plan screen (deliberate: they decide what the plan is). Rates, term, caps, early-withdrawal rule and tax can be adjusted for the kid; the opening date is today and cannot be in the past.

## Plan 3 slots (shown empty, dashed border, reserved height)

- Kid Home: "Rewards" strip under the plan cards (and a Rewards nav item later).
- Kid Plan: "Goal forecast" and "What if?" simulator, below the chart.
- Parent Overview: "Bonuses waiting for approval", below the ready-to-collect list.
- Parent Kid: "Rewards settings for this kid".
- Parent Liability: "Bonuses paid so far and the most the active rules could pay next month".
- Navigation: a Rewards item for both roles, reserved.

## Language

Kid screens speak to one person in the second person singular, never with slash forms (no "מקבל/ת"): phrases are impersonal ("אפשר לבקש מהורה") or use first person for the kid's own data ("החיסכון שלי").


Hebrew is the default. Each page carries both languages in the markup only in the mockups (spans with `lang`); the app uses message catalogs. Dates: `dd.mm.yyyy` in Hebrew and `dd/mm/yyyy` in English. Text typed by parents (plan names, goal names, notes, usernames) is never translated and is wrapped in a `bdi` with automatic direction; the mockups mix Hebrew and English plan names and include one 70-character name (it wraps with `overflow-wrap: anywhere`).
