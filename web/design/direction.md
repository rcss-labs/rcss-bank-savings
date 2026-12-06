# Family Bank: design direction

> Superseded by [redesign/DIRECTION.md](redesign/DIRECTION.md). Kept for history.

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

## Rewards (plan 3)

Mockups: `kid-rewards`, `recap`, `kid-plan-extras`, `parent-rewards-awards`, `-streaks`, `-challenges`, `-achievements`, `-settings`, `form-bonus` and `reward-slots`, all listed in `index.html`. Each shows its screen first and, under "Other states of this screen", the empty, refused, switched-off and dialog states in dashed frames. No token was added: every reward state is drawn with the tokens above. The reward-only CSS sits in a `<style>` block at the top of each of these mockups (the same block in all ten) because this task could not edit `mockup.css`; Task B3 and the screen tasks move it into CSS modules. The app itself still has no inline styles.

### Tone

Real money and real progress, in the same calm bank. A reward is a line in the ledger: a sentence, an amount and a date. No mascots, coins that are not money, confetti, avatars, leaderboards, countdown pressure or streak-loss warnings (spec section 8, Principles). Nothing animates when something is earned; the recap is the one moment the app speaks first. A month that did not count is stated flatly ("November did not count. The count starts again."), never as a warning beforehand and never in red. Kid wording follows the Language section: impersonal or first person in Hebrew, no slash forms. A bonus is called "bonus" everywhere, and its status is always words: "paid into your savings", "waiting for a parent", "not paid", "bonus reversed".

### Streaks

A streak is read as the spec's sentence, built from three messages: "2 of 3 months at 30.00 ₪ or more." (larger, medium weight), then "This month so far: 20.00 ₪." and either "10.00 ₪ more keeps the streak." or "This month already counts." When the run is 0 the third message is "30.00 ₪ more and this month counts." A muted line under it states the bonus ("A full streak pays 10.00 ₪", omitted when the bonus is 0) and how many times it was completed.

Between the rule name and the sentence sits a row of month marks, one 28 px square per required month, in reading order (an `ol` in a flex row, so it runs right to left in Hebrew with no mirrored CSS):

- **Counted:** a solid accent square with a white tick.
- **This month so far:** a white square with a 2 px accent outline that fills from the bottom with the soft accent, to the share of the amount saved so far (fill is in the block direction, so it is the same in both directions). When the month already counts it is fully filled and carries an accent tick.
- **Still to go:** an empty square with a dashed outline.

The three differ by fill, outline style and tick, not by colour. Each mark carries hidden text ("Month 3: this month, not there yet"), and a small key under the streak list names the three marks in words. In the recap a closed month has no "this month" mark.

### Achievement badges and the icon set

A badge is a 48 px tile with the icon, then the name, the description and a status. **Earned:** the tile is solid accent with a white icon, plus a tag with a tick, "Earned", and the date. **Not yet earned:** the tile is an empty dashed outline with a muted icon, plus the tag "Not yet", and a progress bar with "current of target" when the target is above 0. Solid against dashed and the words carry the state; colour only reinforces. A bonus is shown as an amount with its status tag once earned. The small size (36 px tile) is used in the Home strip and the recap. Hidden achievements are not in the kid's data, so nothing is drawn for them; parents see the tag "Hidden until earned" with a lock.

The 16 icons (`sprout`, `coins`, `piggy-bank`, `rocket`, `flag`, `target`, `flame`, `trophy`, `star`, `medal`, `gem`, `mountain`, `calendar`, `lock`, `gift`, `crown`) are single-colour line drawings on a 24 px grid: stroke 1.75, round caps and joins, no fill, `currentColor`, the same recipe as the navigation icons. None mirrors in RTL. The paths are in the mockups (the picker in `parent-rewards-achievements` shows all 16). The picker is a radio group of 16 tiles, four to a row at every width, each at least 64 px tall with the icon and its name; the chosen tile has a 2 px accent border, bold text and a tick in its corner. The Rewards navigation item uses the `medal` drawing.

### Kid Rewards screen

Sections in this order, each only when its feature is on: Streaks, Challenges (open, then "Finished" with "Completed" or "Not completed" in words), Achievements (earned first), What you earned (a DataList: what for, date, bonus, bonus status), Monthly recaps (one row per month, newest first, with an "Open" button). From 1024 px Streaks and Challenges sit beside Achievements and Monthly recaps; the earned list runs full width under them. A challenge card shows the name, days left as a tag with a clock, the description, a progress bar when the kind has a target, and the bonus ("No money, just the challenge" when it is 0). What was earned stays listed after its rule, challenge or achievement is deleted or switched off (ruling R-P10). A section whose feature is off is not rendered at all. With every feature off there is one empty state saying a parent can switch rewards on; the screen has no control that changes money.

### Monthly recap

A Dialog: a full-height sheet below 720 px, a centred 32 rem panel above. Title "Your savings in November 2026", one line of introduction, then five short sections separated by hairlines: **What you put in** (pocket money, other money), **What your money earned by itself** (interest, bonuses paid), **Streaks** (per rule: the marks and one sentence, or "Streak completed"), **Challenges and achievements** (small badges with their bonus), **Distance to your goals** (per goal a progress bar and the amount left, or "Goal reached"). One primary button, "Got it", pinned to the bottom of the sheet on phones; the close control and Escape do the same thing. A section with nothing to say is left out rather than shown empty. When the recap feature is off the dialog does not open and the list of past recaps is hidden.

### Plan extras: earnings, forecast, simulator

They sit on the kid's plan screen between the chart and the entries, full width: the earnings card and the forecast card side by side from 720 px, the simulator under them. Each card loads alone; a card whose feature is off is not rendered.

- **Forecast:** one sentence in the larger size ("At about 80.00 ₪ a month you reach 900.00 ₪ around 18.05.2027"), the tag "Estimate", then "20.00 ₪ more a month gets you there about 3 weeks sooner" (weeks from 14 days, days below, nothing at 0), then a muted line naming the averaging window and the plan's end date. Not reachable, capped and already reached are each one sentence (see the frames).
- **Simulator:** two native `<input type="range">` controls, monthly deposit and time. Each has its label and its current value in words on one line above it ("80.00 ₪ a month", "6 months, until 06/2027"), the slider and a 6 rem numeric input beside it for exact entry, and the two ends of the range in small text under it. The sliders are 44 px tall, take the accent colour through `accent-color`, and follow the page direction (the minimum is at the start edge). The two controls stack on phones and sit side by side from 720 px. The chart is under them (the dashed projection line and the dotted goal line, time left to right as in every chart), then the read-out with its earlier and later buttons, then the result line in a sunken panel: "You would have 963.10 ₪", what was put in, what the bank added, and the after-tax amount for a taxed plan. While a new answer loads the last result stays and is dimmed. The first line of the card says it is only a what-if and nothing is saved.

### Parent Rewards screen

One screen, heading "Rewards", five tabs in this order: **Waiting bonuses, Streak rules, Challenges, Achievements, Settings**. From 720 px they are a tab bar (links in a `nav`, 44 px tall, the current one bold with a 3 px accent underline and `aria-current`); below 720 px they are one labelled `Select` with the same five entries. Each tab is a link, so back and forward work. The Waiting tab carries the number of waiting awards as a filled pill on the tab and as "(2)" in the select; with nothing waiting there is no number.

- **Waiting bonuses:** "Waiting for you" lists kid, what for, bonus, why it waits, with Approve (primary) and Decline (danger outline). A line under the heading says a waiting bonus is never paid on its own and is not tried again. Approve opens a dialog stating kid, reward, amount and the plan; an award waiting with `no_plan` shows a required plan `Select` instead and Approve stays unavailable until one is chosen. Decline asks first and says the reward stays earned. Under it, "History": every award with its status in words (paid, waiting, declined, no bonus, bonus reversed), filtered by kid. An inactive kid's past awards stay in History with an "Inactive" tag.
- **Streak rules, Challenges, Achievements:** a DataList of at most six columns (related figures share a cell: bonus with "repeats", dates with status), "New" as the primary action beside the section heading, Edit and Delete on each row, and the row actions "Mark done" (parent-decided challenges) and "Award" (parent-awarded achievements), which open a dialog with one row per kid. Add and edit happen in a Dialog. Delete asks first and says what kids already earned is kept. When the feature is off for the whole bank a warning notice says the rules are kept but nothing is counted or paid, with a link to Settings; "Mark done" and "Award" are shown unavailable with that reason. An inactive kid is listed in those dialogs without a button.
- **Settings:** one card for the whole bank, then one card per kid in two columns from 720 px. A card holds the eight switches (deposit requests last), each a row with its name, one line saying what the kid stops seeing, and the word On or Off at the end, then its fields and its own Save (unavailable, with "Nothing to save", until something changes). A switch that is off for the whole bank is shown off and unavailable on each kid card with "Off for the whole bank". A limit of 0 is explained under the field: "Every bonus waits for your approval." An inactive kid's card has no switches; it says every reward section is off for an inactive kid and that what was earned is kept (ruling R-P11).

### Record a bonus

A money form like the others: amount, optional note ("The kid sees this on the entry"), the read-only "Recorded today" line, an info notice saying a bonus is the bank's money (profit, taxed when taken out, not counted toward the minimum, streaks, challenges or deposit limits, and counted toward the kid's monthly bonus limit), the preview with the new balance, and the confirm bar "Confirm bonus".

### Slots

- **Kid Home (`kid-home-strip`):** one card between the totals and the plan cards. Up to three short items (closest streak with its marks, the challenge ending soonest, the newest achievement) stacked on phones and in three columns from 720 px, then "Interest this month" and a link "All rewards". With nothing to show it renders nothing.
- **Kid Plan (`kid-plan-extras`):** the plan extras above.
- **Parent Overview (`parent-overview-extras`):** at the end of the screen. A heading "Bonuses waiting for you" with a link "Decide in Rewards" and one row per waiting bonus (kid, what for, bonus, why it waits); it grows by one row per bonus and has no buttons of its own. Nothing waiting, nothing rendered.
- **Parent Liability (`parent-liability-extras`):** after the totals and before the list by plan. A heading "Bonuses", one card with five figures (two per row on phones, five in a row from 1024 px), one sentence about the monthly limits, then a five-column DataList with a row per kid (limit; paid so far and this month; waiting; next month at most and without approval, each figure labelled inside its cell).
- **Parent Plan (`parent-plan-actions`):** one secondary button, "Bonus" with the star icon, last in the action row. It takes the room of one button and is always shown; on a plan that is not active it is unavailable with the reason "only on an active plan".

This replaces the "Plan 3 slots" list above where they differ: the Home strip sits above the plan cards, not under them, and there is no slot on the Parent Kid screen (per-kid reward settings live in Rewards, Settings). The plan 2 mockups still show the reserved dashed boxes and a navigation without Rewards; the reward mockups show the navigation with it (kid: Home, Rewards, Account; parent: Rewards before Account, inside More on phones).

## Requests (plan 4)

Deposit requests and the monthly reminder, in the same calm bank. Slots: `kid-home-reminder` (above `kid-home-strip`), `kid-plan-requests` (above `kid-plan-extras`), `kid-rewards-requests` (the last section of the Rewards screen, shown whatever the other switches say), `parent-overview-requests` (above the kids list) and `parent-plan-requests` (above the entries). The ask form and the approve screen are money-form routes (`/plans/:planId/ask`, `/parent/requests/:requestId/approve`).

- **The reminder card** is a `Card` in the rewards strip style. It never uses the error tone and never says "failed" or "late": nothing is taken away for not asking. The card takes the warning tone only in the last two days (`last`); it is neutral otherwise, `soon` included, and never the error tone.
- **Waiting state:** once a request is pending the card says what is waiting and for how much, in the neutral tone, with no urgency colour.
- **Pending requests** read as a sentence, an amount and a date, like a ledger line, with the status in words ("waiting for a parent", "deposited", "not approved", "cancelled", "expired"). A deposited request whose deposit was reversed says "reversed" next to it.
- **Decline** is a dialog with an optional reason; the kid sees the reason on the declined request.
