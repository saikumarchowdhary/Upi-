-- UPI SmartPay – AI Money Manager
-- PostgreSQL Reference Relational Schema (17 Tables)
-- Uses NUMERIC(14,2) for exact decimal-safe monetary calculations (never floats).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. users
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. user_profiles
CREATE TABLE user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  full_name VARCHAR(120) NOT NULL,
  upi_handle VARCHAR(80) NOT NULL UNIQUE,
  avatar_url TEXT,
  demo_wallet_balance NUMERIC(14,2) NOT NULL DEFAULT 25000.00 CHECK (demo_wallet_balance >= 0),
  monthly_income NUMERIC(14,2) NOT NULL DEFAULT 85000.00 CHECK (monthly_income >= 0),
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  privacy_share_analytics BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. transaction_categories
CREATE TABLE transaction_categories (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(32) NOT NULL UNIQUE,
  display_name VARCHAR(64) NOT NULL,
  kind VARCHAR(16) NOT NULL CHECK (kind IN ('expense', 'income', 'transfer'))
);

-- 4. transactions
CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INTEGER REFERENCES transaction_categories(id),
  idempotency_key VARCHAR(128) NOT NULL,
  direction VARCHAR(12) NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  counterparty_name VARCHAR(120) NOT NULL,
  counterparty_upi VARCHAR(80) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('Pending', 'Successful', 'Failed', 'Reversed')),
  reference_id VARCHAR(64) NOT NULL UNIQUE,
  provider_mode VARCHAR(32) NOT NULL DEFAULT 'simulated_sandbox',
  note VARCHAR(240),
  tx_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX idx_transactions_user_date ON transactions(user_id, tx_timestamp DESC);
CREATE INDEX idx_transactions_user_status ON transactions(user_id, status);

-- 5. expenses
CREATE TABLE expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES transaction_categories(id),
  entry_type VARCHAR(16) NOT NULL CHECK (entry_type IN ('expense', 'income')),
  title VARCHAR(120) NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  expense_date DATE NOT NULL,
  notes VARCHAR(240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_expenses_user_date ON expenses(user_id, expense_date DESC);

-- 6. budgets
CREATE TABLE budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES transaction_categories(id),
  month_key CHAR(7) NOT NULL,
  limit_amount NUMERIC(14,2) NOT NULL CHECK (limit_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, category_id, month_key)
);

-- 7. friends
CREATE TABLE friends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_name VARCHAR(80) NOT NULL,
  friend_upi VARCHAR(80) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, friend_upi)
);

-- 8. groups
CREATE TABLE groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_name VARCHAR(80) NOT NULL,
  member_names TEXT[] NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. group_expenses
CREATE TABLE group_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL,
  paid_by VARCHAR(80) NOT NULL,
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount > 0),
  split_mode VARCHAR(16) NOT NULL CHECK (split_mode IN ('equal', 'custom')),
  settled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_group_expenses_group ON group_expenses(group_id, created_at DESC);

-- 10. bill_splits
CREATE TABLE bill_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_expense_id UUID NOT NULL REFERENCES group_expenses(id) ON DELETE CASCADE,
  participant_name VARCHAR(80) NOT NULL,
  share_amount NUMERIC(14,2) NOT NULL CHECK (share_amount >= 0),
  is_settled BOOLEAN NOT NULL DEFAULT FALSE
);

-- 11. settlements
CREATE TABLE settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  from_name VARCHAR(80) NOT NULL,
  to_name VARCHAR(80) NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  status VARCHAR(20) NOT NULL CHECK (status IN ('Pending', 'Verified')),
  reference_id VARCHAR(64) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. savings_goals
CREATE TABLE savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(100) NOT NULL,
  target_amount NUMERIC(14,2) NOT NULL CHECK (target_amount > 0),
  saved_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (saved_amount >= 0),
  target_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. savings_contributions
CREATE TABLE savings_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  note VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. ai_insights
CREATE TABLE ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  summary_text TEXT NOT NULL,
  top_category VARCHAR(32),
  recommended_savings NUMERIC(14,2),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. notifications
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. audit_logs
CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(64) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  resource_id VARCHAR(128),
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_user_time ON audit_logs(user_id, created_at DESC);

-- 17. payment_webhook_events
CREATE TABLE payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_event_id VARCHAR(128) NOT NULL UNIQUE,
  reference_id VARCHAR(64) NOT NULL,
  event_status VARCHAR(24) NOT NULL CHECK (event_status IN ('Successful', 'Failed', 'Reversed')),
  signature_verified BOOLEAN NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
