-- A plan's stamp, chosen by a parent or kid. NULL means automatic: the app picks one from the plan's name and goal.
-- The allowed names are the 20 built-in stamps; keep this list in step with service.planEmblems.
ALTER TABLE plans ADD COLUMN emblem text;
ALTER TABLE plans ADD CONSTRAINT plans_emblem_check CHECK (emblem IS NULL OR emblem IN (
    'sprout', 'bike', 'coins', 'tent', 'target', 'plane', 'car', 'scooter', 'ball', 'gamepad',
    'phone', 'laptop', 'headphones', 'camera', 'guitar', 'book', 'palette', 'paw', 'gift', 'rocket'));
