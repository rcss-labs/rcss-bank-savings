# Using Family Bank

A guide for the parent who runs the bank and for the kids who use it. Screen names below are the English ones; the
Hebrew screens have the same layout, mirrored.

## For parents

### The first sign-in

Create the first parent from the command line ([Self-hosting](self-hosting.md)), then sign in. The header has Overview,
Plan types, Liability, People, Security, Rewards and Account, with the language buttons and Sign out beside them. On a
narrow screen the menu is a bar at the bottom, with the rest of the screens behind More.

### Add people (People)

Choose "Add a person", pick the role (Parent or Kid), a display name, a username and a temporary password. Easy
usernames are English letters with no spaces. The new person chooses their own password the first time they sign
in. A kid's page (open it from the Overview) also holds their language, their **monthly pocket money** and their
**minimum monthly saving**, which the Overview uses to flag a month that falls short.

You can deactivate an account: that person can no longer sign in, but a kid's plans keep earning interest and stay
visible to parents. You cannot deactivate yourself.

### Password resets

A kid who forgot their password sees "Ask a parent to reset it". Open the kid (or People), choose "Reset password",
type a temporary password that meets the rules shown, and tell it to the kid. At the next sign-in they must choose a
new one. Another parent can do the same for you. There is no command-line reset for a forgotten password, so keep at
least two parent accounts.

Under Security you set one password policy for parents and one for kids: minimum length, required character types,
whether the username may appear in the password, expiry in days (0 means never), the number of failed attempts
before the account is locked, and the lock time in minutes. The defaults are 12 characters with all four character
types for parents and 8 characters with a lowercase letter and a digit for kids, and a lock of 5 minutes after 5
failed attempts. Tightening a policy makes people whose password no longer qualifies choose a new one at their next
sign-in.

### Plan types

A plan type is a template. Under Plan types create the kinds of savings you want to offer. Each has:

- a **yearly rate**, optionally a higher **bonus rate** for the first months, and a **term** in months (the rate is
  yearly and interest compounds monthly);
- **accepted deposit sources**: pocket money, other money such as gifts, and money moved from another plan;
- an optional **monthly cap** and **total cap** on deposits;
- the **early-withdrawal rule**: Locked (nothing out until the plan ends), With a penalty (the last N months of
  interest are forfeited) or Free;
- a **tax rate** on profit when money is taken out;
- a kind: **Goal** (with a target amount) or **Long-term**.

Changing a type never changes plans that already exist. "Stop offering" hides a type from new plans.

### Open a plan

Overview, "Open a plan": choose the kid and the type. You can adjust the terms for this plan only. Give it a name
and, for a goal plan, a goal name and amount. You can also choose its stamp; Automatic picks one from the name and the goal. After it is opened,
only the name, the goal and the stamp can change ("Change stamp" on the plan). The plan starts today and ends after its term.

### Recording money

Every action that records money goes in three steps: **Details**, where you type; **Review** ("Continue to review"),
which shows what will happen and saves nothing; and, after you confirm, a **receipt** with a link back to the plan.

### Record a deposit

On the plan, "Record a deposit". Enter the amount, the source (pocket money or gift money; only those the plan
accepts) and the date, which can be as far back as the start of the plan's current open month and no later than
today. The review step shows the new balance and the caps remaining, and "Confirm deposit" records it. A deposit above
a cap is refused with a message and does not get to the review.

### Deposit requests

Kids can ask to deposit. Requests show on the Overview ("Requests waiting", under "Needs your attention") and on the plan, oldest first, with the
amount, the source and the note, and a hint such as "approve by the 31 so it counts for December". **Approve**
records exactly the deposit that was asked for (there is nothing to edit; if something is wrong, decline and say
why). Approving shows the request on a review step and ends on a receipt. **Decline** can carry a reason the kid sees. The Overview also lists kids who have not asked yet this month.
Approving records the deposit in the bank; handing over the cash is still up to you.

### Taking money out

- **Withdraw early**: on an active plan, unless it is Locked. The review step splits the amount into the penalty, the
  tax and the cash to hand over.
- **Pay out**: once the plan has matured. You can pay out the whole balance (which closes the plan) or part of it.
- **Move to another plan**: once matured, into another active plan that accepts moved money. You choose whether to
  charge the tax or waive it for good.
- **Reverse**: on a mistaken entry. An entry can be reversed once; interest that was already credited is not
  recalculated, and a deposit that came from a rollover has to be reversed by reversing its payout.

### Overview and Liability

The Overview starts with what the bank holds for the kids. "Needs your attention" lists plans ready to collect, waiting
requests, bonuses waiting for you and kids short of their monthly minimum. Below it are each kid's total, pocket money
this month against their minimum and their open plans, and "What the bank owes". **Liability** shows what the bank owes today and what it will owe when every
plan ends, with and without further deposits, before and after tax.

### Rewards

Under Rewards there are five tabs.

- **Streak rules**: "save at least X in each of N months in a row and get a bonus". They can repeat.
- **Challenges**: dated goals with a bonus: deposit a total, make no withdrawals, reach a goal, hold at least a
  balance, make a deposit request by a chosen day every month, or "you decide" (you mark it done).
- **Achievements**: badges with an icon and an optional bonus, for example total interest earned, doubling the money,
  holding plans to the end, or reaching goals. A hidden achievement only appears to the kid once it is earned or
  awarded.
- **Waiting bonuses**: a bonus waits for you when it would go over the month's limit or the kid has no plan to pay
  it into. Approve it (optionally into a different plan) or decline it.
- **Settings**: the **monthly bonus limit** (bank-wide and per kid) and, per kid, switches for streaks, challenges,
  achievements, forecast, simulator, earnings, recap and requests.

**Nothing is paid until you set a monthly limit above 0.** The default is 0, so every automatic bonus waits for your
decision. A fresh database already contains a few starter streak rules and achievements (in Hebrew); edit or delete
them like anything you made. A bonus becomes a `bonus` entry in one of the kid's plans and earns interest like a
deposit. You can also pay a bonus by hand from a plan ("Bonus").

### Account and language

Account shows your details, changes your password and signs you out. You pick the language (Hebrew or English); it is
saved to your account and the screen direction follows it. A kid's language is set on the kid's page.

## For kids

- **Sign in** with the username and the password you chose. If you forget it, ask a parent to reset it.
- **My savings** shows the total you saved, how much your money earned by itself, and your plans. A track of ten steps
  shows progress to a goal. "Ready to collect" means the plan has ended and a parent can pay you.
- **A plan** shows your balance, a chart of how your money grows (and where it is heading), the terms in plain
  words, what you would receive if the plan ended today (after tax), and a statement of every entry, month by month.
- **Change stamp**, on a plan that is still open, lets you choose its picture. It changes nothing else, and a parent can change it too.
- **Ask to deposit**: choose how much, pocket money or gift money, and an optional note, check it on the review step,
  then send it. A parent has to approve it,
  and it counts once it is deposited. You can cancel a request that is still waiting. A declined request shows its
  reason.
- **Goal forecast and What if?** estimate when you will reach your goal and let you try other monthly amounts. They
  never move money.
- **Rewards** shows your streaks, challenges, achievements, what you earned and your monthly recaps. A new recap
  opens the first time you visit after a month closes.

Everything works on a phone, and the screen uses the language saved on your account.
