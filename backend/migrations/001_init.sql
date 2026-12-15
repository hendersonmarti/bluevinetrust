-- Bluevine Trust schema. All money is stored as integer cents (BIGINT).

CREATE TABLE files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID,
  purpose TEXT NOT NULL CHECK (purpose IN ('receipt','kyc','plan_image','media')),
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  country TEXT,
  address TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','super_admin','finance','compliance','support','content')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  status_reason TEXT,
  kyc_status TEXT NOT NULL DEFAULT 'none' CHECK (kyc_status IN ('none','pending','approved','rejected')),
  email_notifications BOOLEAN NOT NULL DEFAULT true,
  email_verified_at TIMESTAMPTZ,
  terms_accepted_at TIMESTAMPTZ,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));
ALTER TABLE files ADD FOREIGN KEY (owner_id) REFERENCES users(id);

CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  refresh_hash TEXT NOT NULL UNIQUE,
  previous_hash TEXT,
  rotated_at TIMESTAMPTZ,
  user_agent TEXT,
  ip TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON sessions (user_id);
CREATE INDEX ON sessions (previous_hash);

CREATE TABLE auth_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('verify','reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE kyc_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  legal_name TEXT NOT NULL,
  date_of_birth TEXT NOT NULL,
  address TEXT NOT NULL,
  country TEXT NOT NULL,
  document_type TEXT NOT NULL,
  document_number TEXT NOT NULL,
  document_file_id UUID NOT NULL REFERENCES files(id),
  selfie_file_id UUID NOT NULL REFERENCES files(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  review_note TEXT,
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX kyc_one_pending ON kyc_submissions (user_id) WHERE status = 'pending';

CREATE TABLE plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  min_cents BIGINT NOT NULL CHECK (min_cents > 0),
  max_cents BIGINT NOT NULL,
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  -- variable: staff record actual results (gain or loss) with a stated basis.
  -- fixed: the contractual rate is computed by the system at settlement.
  return_model TEXT NOT NULL CHECK (return_model IN ('variable','fixed')),
  return_bps INTEGER NOT NULL CHECK (return_bps >= 0),
  risk_level TEXT NOT NULL CHECK (risk_level IN ('low','medium','high')),
  risk_note TEXT NOT NULL,
  terms TEXT NOT NULL,
  image_file_id UUID REFERENCES files(id),
  is_active BOOLEAN NOT NULL DEFAULT false,
  is_visible BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (max_cents >= min_cents)
);

CREATE TABLE payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('bank','crypto','other')),
  name TEXT NOT NULL,
  currency TEXT NOT NULL,
  units_per_usd NUMERIC(30,12) CHECK (units_per_usd > 0),
  bank_name TEXT, account_name TEXT, account_number TEXT, routing_info TEXT,
  network TEXT, address TEXT, token_contract TEXT, token_decimals INTEGER,
  instructions TEXT NOT NULL DEFAULT '',
  min_cents BIGINT NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT false,
  verified_only BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE investments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  plan_id UUID NOT NULL REFERENCES plans(id),
  plan_snapshot JSONB NOT NULL,            -- the terms the customer agreed to
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  funding TEXT NOT NULL CHECK (funding IN ('deposit','balance')),
  status TEXT NOT NULL CHECK (status IN ('pending_payment','pending_approval','active','matured','completed','rejected','cancelled')),
  earnings_cents BIGINT NOT NULL DEFAULT 0 CHECK (earnings_cents >= 0),
  loss_cents BIGINT NOT NULL DEFAULT 0 CHECK (loss_cents >= 0),
  status_note TEXT,
  risk_accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  starts_at TIMESTAMPTZ, matures_at TIMESTAMPTZ, completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (loss_cents <= amount_cents)
);
CREATE INDEX ON investments (user_id, created_at DESC);
CREATE INDEX ON investments (status, matures_at);

CREATE TABLE investment_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investment_id UUID NOT NULL REFERENCES investments(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents <> 0),
  basis TEXT NOT NULL,
  request_key TEXT NOT NULL UNIQUE,
  recorded_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE deposits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  method_id UUID NOT NULL REFERENCES payment_methods(id),
  method_snapshot JSONB NOT NULL,
  investment_id UUID UNIQUE REFERENCES investments(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  pay_amount TEXT,
  credited_cents BIGINT,
  status TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment','submitted','approved','rejected','cancelled','reversed')),
  tx_hash TEXT,
  customer_note TEXT,
  receipt_file_id UUID REFERENCES files(id),
  chain_check JSONB,
  payment_reference TEXT,
  review_note TEXT,
  internal_note TEXT,
  reviewed_by UUID REFERENCES users(id),
  submitted_at TIMESTAMPTZ, reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON deposits (user_id, created_at DESC);
CREATE INDEX ON deposits (status);
-- The same payment can never back two live or credited deposits.
CREATE UNIQUE INDEX deposits_tx_hash_once ON deposits (lower(tx_hash)) WHERE tx_hash IS NOT NULL AND status IN ('submitted','approved','reversed');
CREATE UNIQUE INDEX deposits_payment_ref_once ON deposits (method_id, lower(payment_reference)) WHERE payment_reference IS NOT NULL AND status IN ('approved','reversed');

CREATE TABLE destinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('bank','crypto')),
  label TEXT NOT NULL,
  details JSONB NOT NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  destination_id UUID NOT NULL REFERENCES destinations(id),
  destination_snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','completed','rejected','cancelled')),
  payment_reference TEXT UNIQUE,
  review_note TEXT,
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ, completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON withdrawals (user_id, created_at DESC);
CREATE INDEX ON withdrawals (status);

-- ---------------------------------------------------------------- Ledger
-- Double entry. Customer balances are always derived from these rows;
-- there is no editable balance column anywhere in the system.
CREATE TABLE ledger_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  description TEXT NOT NULL,
  source_reference TEXT,
  investment_id UUID REFERENCES investments(id),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON ledger_transactions (user_id, created_at DESC);
CREATE INDEX ON ledger_transactions (kind, created_at);
CREATE INDEX ON ledger_transactions (investment_id);

CREATE TABLE ledger_entries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id UUID NOT NULL REFERENCES ledger_transactions(id),
  account TEXT NOT NULL CHECK (account IN ('available','invested','withdrawal_hold','platform_cash','platform_returns')),
  user_id UUID REFERENCES users(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents <> 0),
  CHECK ((account LIKE 'platform%') = (user_id IS NULL))
);
CREATE INDEX ON ledger_entries (user_id, account);
CREATE INDEX ON ledger_entries (transaction_id);

CREATE FUNCTION ledger_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT sum(amount_cents) FROM ledger_entries WHERE transaction_id = NEW.transaction_id) <> 0 THEN
    RAISE EXCEPTION 'ledger transaction % is not balanced', NEW.transaction_id;
  END IF;
  IF NEW.user_id IS NOT NULL AND
     (SELECT sum(amount_cents) FROM ledger_entries WHERE user_id = NEW.user_id AND account = NEW.account) < 0 THEN
    RAISE EXCEPTION 'ledger account % would go negative', NEW.account;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_check AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_check();

CREATE TABLE audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id UUID REFERENCES users(id),
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}',
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_logs (created_at DESC);

CREATE FUNCTION append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ledger_transactions FOR EACH STATEMENT EXECUTE FUNCTION append_only();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ledger_entries FOR EACH STATEMENT EXECUTE FUNCTION append_only();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_logs FOR EACH STATEMENT EXECUTE FUNCTION append_only();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON investment_returns FOR EACH STATEMENT EXECUTE FUNCTION append_only();

-- ---------------------------------------------------------------- Compliance, comms, config
CREATE TABLE risk_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  source_type TEXT NOT NULL CHECK (source_type IN ('deposit','withdrawal')),
  source_id UUID NOT NULL,
  source_reference TEXT NOT NULL,
  rule TEXT NOT NULL,
  detail TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','cleared','escalated')),
  resolution_note TEXT,
  resolved_by UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_id, rule)
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON notifications (user_id, created_at DESC);

CREATE TABLE announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL, body TEXT NOT NULL,
  recipients INTEGER NOT NULL,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ, last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON email_outbox (next_attempt_at) WHERE sent_at IS NULL;

CREATE TABLE tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  user_id UUID REFERENCES users(id),
  name TEXT NOT NULL, email TEXT NOT NULL, subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id),
  author_id UUID REFERENCES users(id),
  from_staff BOOLEAN NOT NULL DEFAULT false,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON ticket_messages (ticket_id, created_at);

CREATE TABLE site_config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
