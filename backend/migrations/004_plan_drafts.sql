-- Plans can be saved unfinished. Only finished plans can be shown to customers or opened for investment.
ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_check;
ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_min_cents_check;
ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_duration_days_check;
ALTER TABLE plans ALTER COLUMN min_cents DROP NOT NULL, ALTER COLUMN max_cents DROP NOT NULL,
  ALTER COLUMN duration_days DROP NOT NULL, ALTER COLUMN return_bps DROP NOT NULL;
-- Allows fine rates such as 0.125% a day (12.5 basis points).
ALTER TABLE plans ALTER COLUMN return_bps TYPE DOUBLE PRECISION;
ALTER TABLE plans ADD CONSTRAINT plans_ready CHECK (
  NOT (is_visible OR is_active) OR
  coalesce(name <> '' AND terms <> '' AND min_cents > 0 AND max_cents >= min_cents AND duration_days > 0 AND return_bps >= 0, false));
