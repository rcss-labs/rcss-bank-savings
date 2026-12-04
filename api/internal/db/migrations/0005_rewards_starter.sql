-- Starter set of streak rules and achievements, in Hebrew (the default language).
-- Every row applies to all kids, is active and not hidden, and has no author.
-- Parents edit or delete them like any other rows. With the default monthly bonus limit of 0,
-- nothing here pays money until a parent sets a limit.

INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from)
VALUES
    ('חוסך גדול', true, 5000, 6, 4000, true, true, date_trunc('month', now() AT TIME ZONE 'Asia/Jerusalem')::date);

-- The Steady saver id feeds the "three streaks" achievement in the same statement, so no name lookup is needed.
WITH steady AS (
    INSERT INTO streak_rules (name, applies_to_all, amount_agorot, months, bonus_agorot, repeats, active, counts_from)
    VALUES ('חוסך מתמיד', true, 3000, 3, 1000, true, true, date_trunc('month', now() AT TIME ZONE 'Asia/Jerusalem')::date)
    RETURNING id
)
INSERT INTO achievements (name, description, icon, kind, threshold_agorot, multiple_percent, target_count,
                          streak_rule_id, bonus_agorot, hidden, active)
VALUES
    ('ריבית ראשונה', 'צברת ריבית של שקל אחד לפחות בסך הכול.', 'sprout', 'interest_total', 100, NULL, NULL,
     NULL, 0, false, true),
    ('100 ₪ מריבית', 'צברת ריבית של 100 ₪ לפחות בסך הכול.', 'coins', 'interest_total', 10000, NULL, NULL,
     NULL, 0, false, true),
    ('הכסף הוכפל', 'היתרה בחיסכון הגיעה לפחות לכפול ממה שהפקדת בו.', 'rocket', 'balance_multiple', NULL, 200, NULL,
     NULL, 0, false, true),
    ('עד הסוף', 'הגעת עד סוף תקופת חיסכון בלי לסגור אותה לפני הזמן.', 'flag', 'plans_held_to_end', NULL, NULL, 1,
     NULL, 0, false, true),
    ('יעד הושג', 'הגעת ליעד חיסכון שקבעת והשלמת אותו.', 'target', 'goals_reached', NULL, NULL, 1,
     NULL, 0, false, true),
    ('שלושה רצפים', 'השלמת שלושה רצפים של חיסכון מתמיד.', 'flame', 'streak_completed', NULL, NULL, 3,
     (SELECT id FROM steady), 0, false, true),
    ('שלושה אתגרים', 'השלמת שלושה אתגרים.', 'trophy', 'challenges_completed', NULL, NULL, 3,
     NULL, 0, false, true);
