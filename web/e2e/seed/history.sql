-- Past history for the four project kids (kid-phone-he, kid-phone-en, kid-desktop-he, kid-desktop-en).
-- The API opens plans dated today only, so this inserts plan rows and ledger rows directly, copying the
-- Pocket and Gift plan types' terms the way opening a plan does. Only INSERTs: the ledger's append-only
-- trigger stays on. Interest is not written here; the api's start-up job credits every missed month.
-- Every date is computed from today in Jerusalem, so the seed is the same shape on any day of the year.
DO $$
DECLARE
  this_month     date := date_trunc('month', (now() AT TIME ZONE 'Asia/Jerusalem'))::date;
  pocket         plan_types%ROWTYPE;
  gift           plan_types%ROWTYPE;
  parent_id      bigint;
  kid            RECORD;
  opened         date;
  new_plan_id    bigint;
  month_offset   integer;
  is_hebrew      boolean;
BEGIN
  SELECT * INTO STRICT pocket FROM plan_types WHERE name = 'Pocket';
  SELECT * INTO STRICT gift FROM plan_types WHERE name = 'Gift';
  SELECT id INTO STRICT parent_id FROM users WHERE username = 'admin-e2e';

  FOR kid IN
    SELECT id, language FROM users
    WHERE role = 'kid' AND username IN ('kid-phone-he', 'kid-phone-en', 'kid-desktop-he', 'kid-desktop-en')
    ORDER BY id
  LOOP
    is_hebrew := kid.language = 'he';

    -- A Pocket goal plan opened 5 months ago, with 2000 agorot deposited on the 1st of every month since.
    opened := this_month - interval '5 months';
    INSERT INTO plans (kid_id, plan_type_id, name, goal_name, goal_amount_agorot,
        accepts_pocket_money, accepts_external, accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp,
        term_months, monthly_cap_agorot, total_cap_agorot, withdrawal_rule, penalty_months, tax_rate_bp,
        is_goal, opened_on, bonus_until, matures_on, status, created_by)
    VALUES (kid.id, pocket.id,
        CASE WHEN is_hebrew THEN 'חיסכון לאופניים' ELSE 'Bike savings' END,
        CASE WHEN is_hebrew THEN 'אופניים חדשים' ELSE 'A new bike' END, 90000,
        pocket.accepts_pocket_money, pocket.accepts_external, pocket.accepts_rollover, pocket.bonus_rate_bp,
        pocket.bonus_months, pocket.base_rate_bp, pocket.term_months, pocket.monthly_cap_agorot,
        pocket.total_cap_agorot, pocket.withdrawal_rule, pocket.penalty_months, pocket.tax_rate_bp,
        pocket.is_goal, opened, (opened + make_interval(months => pocket.bonus_months))::date,
        (opened + make_interval(months => pocket.term_months))::date, 'active', parent_id)
    RETURNING id INTO new_plan_id;
    FOR month_offset IN 0..5 LOOP
      INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, note, created_by)
      VALUES (new_plan_id, 'deposit', 2000, 'pocket_money', (opened + make_interval(months => month_offset))::date,
          CASE WHEN is_hebrew THEN 'דמי כיס' ELSE 'Pocket money' END, parent_id);
    END LOOP;

    -- A Pocket plan opened 14 months ago: it matured 2 months ago, and the api's start-up job settles it.
    opened := this_month - interval '14 months';
    INSERT INTO plans (kid_id, plan_type_id, name, goal_name, goal_amount_agorot,
        accepts_pocket_money, accepts_external, accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp,
        term_months, monthly_cap_agorot, total_cap_agorot, withdrawal_rule, penalty_months, tax_rate_bp,
        is_goal, opened_on, bonus_until, matures_on, status, created_by)
    VALUES (kid.id, pocket.id,
        CASE WHEN is_hebrew THEN 'החיסכון מהשנה שעברה' ELSE 'Last year''s savings' END, NULL, NULL,
        pocket.accepts_pocket_money, pocket.accepts_external, pocket.accepts_rollover, pocket.bonus_rate_bp,
        pocket.bonus_months, pocket.base_rate_bp, pocket.term_months, pocket.monthly_cap_agorot,
        pocket.total_cap_agorot, pocket.withdrawal_rule, pocket.penalty_months, pocket.tax_rate_bp,
        pocket.is_goal, opened, (opened + make_interval(months => pocket.bonus_months))::date,
        (opened + make_interval(months => pocket.term_months))::date, 'active', parent_id)
    RETURNING id INTO new_plan_id;
    FOR month_offset IN 0..3 LOOP
      INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, note, created_by)
      VALUES (new_plan_id, 'deposit', 5000, 'pocket_money', (opened + make_interval(months => month_offset))::date,
          '', parent_id);
    END LOOP;

    -- A Gift plan opened 2 months ago with 10000 agorot. Its name is 100 characters with no spaces and
    -- mixes Hebrew and Latin letters, to exercise long unbroken names in both directions.
    opened := this_month - interval '2 months';
    INSERT INTO plans (kid_id, plan_type_id, name, goal_name, goal_amount_agorot,
        accepts_pocket_money, accepts_external, accepts_rollover, bonus_rate_bp, bonus_months, base_rate_bp,
        term_months, monthly_cap_agorot, total_cap_agorot, withdrawal_rule, penalty_months, tax_rate_bp,
        is_goal, opened_on, bonus_until, matures_on, status, created_by)
    VALUES (kid.id, gift.id, repeat('אבcd', 25), NULL, NULL,
        gift.accepts_pocket_money, gift.accepts_external, gift.accepts_rollover, gift.bonus_rate_bp,
        gift.bonus_months, gift.base_rate_bp, gift.term_months, gift.monthly_cap_agorot,
        gift.total_cap_agorot, gift.withdrawal_rule, gift.penalty_months, gift.tax_rate_bp,
        gift.is_goal, opened, (opened + make_interval(months => gift.bonus_months))::date,
        (opened + make_interval(months => gift.term_months))::date, 'active', parent_id)
    RETURNING id INTO new_plan_id;
    INSERT INTO ledger_entries (plan_id, kind, amount_agorot, source, effective_date, note, created_by)
    VALUES (new_plan_id, 'deposit', 10000, 'external', opened,
        CASE WHEN is_hebrew THEN 'מתנה מסבתא' ELSE 'A gift from Grandma' END, parent_id);
  END LOOP;
END
$$;
