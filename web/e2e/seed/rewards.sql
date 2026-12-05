-- Reward history for the four project kids, run after history.sql and before the api restart, so the start-up
-- job closes every past month with these rules in force (awards, recaps and streak progress follow from that).
-- Only INSERTs. For each kid:
--   1. an extra pocket-money deposit of 1500 agorot on the 2nd of each of the last 5 months into the 5-month
--      goal plan, which makes 3500 a month together with history.sql's 2000 on the 1st;
--   2. one streak rule "3500 a month for 3 months pays 1000, repeating", limited to that kid and counting
--      from six months back. Five months of 3500 complete it once and leave a run of 2 months.
-- The default monthly bonus limit is 0, so the completed streak's award waits for a parent.
DO $$
DECLARE
  this_month   date := date_trunc('month', (now() AT TIME ZONE 'Asia/Jerusalem'))::date;
  parent_id    bigint;
  kid          RECORD;
  goal_plan_id bigint;
  new_rule_id  bigint;
  month_offset integer;
  is_hebrew    boolean;
BEGIN
  SELECT id INTO STRICT parent_id FROM users WHERE username = 'admin-e2e';

  FOR kid IN
    SELECT id, username, language FROM users
    WHERE role = 'kid' AND username IN ('kid-phone-he', 'kid-phone-en', 'kid-desktop-he', 'kid-desktop-en')
    ORDER BY id
  LOOP
    is_hebrew := kid.language = 'he';

    SELECT id INTO STRICT goal_plan_id FROM plans
    WHERE kid_id = kid.id AND is_goal AND goal_amount_agorot = 90000;

    FOR month_offset IN -5..-1 LOOP
      INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, note, created_by)
      VALUES (goal_plan_id, 'deposit', 1500, 'pocket_money',
          (this_month + make_interval(months => month_offset))::date + 1,
          CASE WHEN is_hebrew THEN 'דמי כיס נוספים' ELSE 'More pocket money' END, parent_id);
    END LOOP;

    INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active,
        counts_from, created_by)
    VALUES (
        CASE WHEN is_hebrew THEN 'רצף חודשי ' ELSE 'Monthly streak ' END || kid.username,
        false, 3500, 3, 1000, true, true, (this_month - interval '6 months')::date, parent_id)
    RETURNING id INTO new_rule_id;
    INSERT INTO streak_rule_kids (rule_id, kid_id) VALUES (new_rule_id, kid.id);
  END LOOP;
END
$$;
