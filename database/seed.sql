-- UPI SmartPay – Synthetic Development Seed Data
-- Note: Never use real banking information or plaintext passwords in production.

INSERT INTO transaction_categories (slug, display_name, kind) VALUES
  ('food', 'Food', 'expense'),
  ('shopping', 'Shopping', 'expense'),
  ('travel', 'Travel', 'expense'),
  ('entertainment', 'Entertainment', 'expense'),
  ('bills', 'Bills', 'expense'),
  ('healthcare', 'Healthcare', 'expense'),
  ('education', 'Education', 'expense'),
  ('income', 'Income', 'income'),
  ('other', 'Other', 'expense')
ON CONFLICT (slug) DO NOTHING;
