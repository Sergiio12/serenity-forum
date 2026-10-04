-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Birthdays (XenForo member feature): an optional public birth date used by
-- the profile header, the birthday widget and the who-is-turning-older list.

ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE;

-- Seed the demo accounts so databases created before this version also show
-- the widget: Ana turns 27 today, Carlos turns 21 in three days. The guards
-- keep the statement harmless when the data seeder already set the value.
UPDATE users SET birth_date = CAST((CURRENT_DATE - INTERVAL '27 years') AS DATE)
  WHERE username = 'Ana' AND birth_date IS NULL;

UPDATE users SET birth_date = CAST((CURRENT_DATE - INTERVAL '21 years' + INTERVAL '3 days') AS DATE)
  WHERE username = 'Carlos' AND birth_date IS NULL;
