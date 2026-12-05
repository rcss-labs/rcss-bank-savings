-- Starter achievements for deposit requests, in Hebrew (the default language).
-- Every row applies to all kids, is active and not hidden, and has no author, with bonus 0.
-- With the default monthly bonus limit of 0, nothing here pays money until a parent sets a limit.

INSERT INTO achievements (name, description, icon, kind, threshold_agorot, multiple_percent, target_count,
                          streak_rule_id, bonus_agorot, hidden, active, day_of_month)
VALUES
    ('בקשה ראשונה', 'הגשת בקשת הפקדה ראשונה, וההורה אישר אותה והפקיד את הסכום.', 'gift', 'requests_deposited',
     NULL, NULL, 1, NULL, 0, false, true, NULL),
    ('בזמן ×3', 'הגשת בקשת הפקדה עד ה-20 בחודש, בשלושה חודשים שונים.', 'calendar', 'requests_on_time',
     NULL, NULL, 3, NULL, 0, false, true, 20);
