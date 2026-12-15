-- How often a plan adds returns. return_bps is the rate for one period ("end" = the whole term).
ALTER TABLE plans ADD COLUMN return_period TEXT NOT NULL DEFAULT 'end' CHECK (return_period IN ('daily','weekly','monthly','end'));
ALTER TABLE investments
  ADD COLUMN periods_paid INTEGER NOT NULL DEFAULT 0,                             -- scheduled returns already added (fixed plans)
  ADD COLUMN held_cents BIGINT NOT NULL DEFAULT 0 CHECK (held_cents >= 0),        -- returns kept in the investment until it ends
  ADD COLUMN final_at TIMESTAMPTZ,                                                -- result is final: the customer can withdraw, end or renew
  ADD COLUMN renewed_from UUID REFERENCES investments(id);
-- Scheduled returns are added by the system, not by a person.
ALTER TABLE investment_returns ALTER COLUMN recorded_by DROP NOT NULL;
