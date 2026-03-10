-- ============================================================
-- SCHEMA: New fin_* tables (run in Supabase SQL Editor)
-- All tables live in public schema alongside legacy tables.
-- Legacy tables are NOT touched.
-- ============================================================

-- Enable UUID extension (already enabled by default in Supabase)
-- CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------
-- fin_accounts (from: balances + credit_cards)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fin_accounts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name        text NOT NULL,
  type        text NOT NULL CHECK (type IN ('bank', 'credit', 'cash', 'other')),
  initial_value numeric NOT NULL DEFAULT 0,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz
);

-- ------------------------------------------------------------
-- fin_payment_methods (from: form_of_payments)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fin_payment_methods (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id  uuid NOT NULL REFERENCES public.fin_accounts(id) ON DELETE CASCADE,
  name        text NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz
);

-- ------------------------------------------------------------
-- fin_categories (from: expense_categorys, extended for income)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fin_categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name        text NOT NULL,
  type        text NOT NULL CHECK (type IN ('income', 'expense')),
  color       text,
  show        boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz
);

-- ------------------------------------------------------------
-- fin_transactions (from: variable_expenses + monthly_expenses + incomings)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fin_transactions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid           uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date               date NOT NULL,
  description        text NOT NULL,
  amount             numeric NOT NULL CHECK (amount >= 0),
  type               text NOT NULL CHECK (type IN ('income', 'expense')),
  subtype            text CHECK (subtype IN ('fixed', 'variable')),
  status             text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending')),
  place              text,
  category_id        uuid REFERENCES public.fin_categories(id) ON DELETE SET NULL,
  payment_method_id  uuid REFERENCES public.fin_payment_methods(id) ON DELETE SET NULL,
  total_plots        integer,
  current_plot       integer,
  due_date           date,
  source             text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz
);

-- ------------------------------------------------------------
-- fin_budgets (new table — no legacy equivalent)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fin_budgets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id   uuid NOT NULL REFERENCES public.fin_categories(id) ON DELETE CASCADE,
  month         integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  year          integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  amount_limit  numeric NOT NULL CHECK (amount_limit > 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz,
  UNIQUE (auth_uid, category_id, month, year)
);

-- ------------------------------------------------------------
-- Indexes
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS fin_transactions_auth_date ON public.fin_transactions (auth_uid, date DESC);
CREATE INDEX IF NOT EXISTS fin_transactions_status    ON public.fin_transactions (auth_uid, status);
CREATE INDEX IF NOT EXISTS fin_transactions_type      ON public.fin_transactions (auth_uid, type);
CREATE INDEX IF NOT EXISTS fin_categories_auth        ON public.fin_categories (auth_uid);
CREATE INDEX IF NOT EXISTS fin_accounts_auth          ON public.fin_accounts (auth_uid);
CREATE INDEX IF NOT EXISTS fin_budgets_auth_month     ON public.fin_budgets (auth_uid, year, month);

-- ------------------------------------------------------------
-- Row Level Security
-- ------------------------------------------------------------
ALTER TABLE public.fin_accounts         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_payment_methods  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_categories       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_transactions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fin_budgets          ENABLE ROW LEVEL SECURITY;

-- fin_accounts RLS
CREATE POLICY "Users access own accounts"
  ON public.fin_accounts FOR ALL
  USING (auth_uid = auth.uid())
  WITH CHECK (auth_uid = auth.uid());

-- fin_payment_methods RLS
CREATE POLICY "Users access own payment methods"
  ON public.fin_payment_methods FOR ALL
  USING (auth_uid = auth.uid())
  WITH CHECK (auth_uid = auth.uid());

-- fin_categories RLS
CREATE POLICY "Users access own categories"
  ON public.fin_categories FOR ALL
  USING (auth_uid = auth.uid())
  WITH CHECK (auth_uid = auth.uid());

-- fin_transactions RLS
CREATE POLICY "Users access own transactions"
  ON public.fin_transactions FOR ALL
  USING (auth_uid = auth.uid())
  WITH CHECK (auth_uid = auth.uid());

-- fin_budgets RLS
CREATE POLICY "Users access own budgets"
  ON public.fin_budgets FOR ALL
  USING (auth_uid = auth.uid())
  WITH CHECK (auth_uid = auth.uid());
