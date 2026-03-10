-- ============================================================
-- MIGRATION: Legacy tables → fin_* tables
-- Run AFTER 01_schema.sql.
-- Legacy tables are NOT modified or dropped.
--
-- IMPORTANT: Replace YOUR_AUTH_UID below with the actual UUID
-- from auth.users (visible in Supabase → Authentication → Users).
-- This is the auth_uid that already exists in auth_uid columns
-- of the legacy tables (e.g. a62e08f0-c566-4516-8a78-e3ea06109ff8).
-- ============================================================

-- Set your auth UUID here to use throughout the migration:
DO $$
DECLARE
  v_auth_uid uuid := 'a62e08f0-c566-4516-8a78-e3ea06109ff8'; -- CHANGE THIS if needed
  v_user_id  int  := 1; -- legacy integer user_id (some rows have auth_uid = NULL)
BEGIN

-- ----------------------------------------------------------------
-- Helper: normalize Brazilian numeric strings stored as text
-- e.g. "8.516,74" → 8516.74
-- The legacy columns are already numeric type, so no conversion
-- needed for numeric columns. This function handles edge cases.
-- ----------------------------------------------------------------

-- ----------------------------------------------------------------
-- 1. fin_accounts  ←  balances
-- ----------------------------------------------------------------
INSERT INTO public.fin_accounts (id, auth_uid, name, type, initial_value, active, created_at, updated_at)
SELECT
  gen_random_uuid(),
  v_auth_uid,
  description,
  CASE
    WHEN lower(description) LIKE '%crédito%' OR lower(description) LIKE '%credito%' OR lower(description) LIKE '%cartão%' OR lower(description) LIKE '%cartao%' THEN 'credit'
    WHEN lower(description) LIKE '%dinheiro%' OR lower(description) LIKE '%caixa%' OR lower(description) LIKE '%espécie%' THEN 'cash'
    ELSE 'bank'
  END AS type,
  COALESCE(value, 0) AS initial_value,
  CASE WHEN show = 'S' THEN true ELSE false END AS active,
  created_at,
  updated_at
FROM public.balances
WHERE auth_uid = v_auth_uid OR (auth_uid IS NULL AND user_id = v_user_id);

-- ----------------------------------------------------------------
-- 2. fin_payment_methods  ←  form_of_payments
-- Maps each legacy form_of_payment to its parent fin_account
-- via balance_id → balances.id → fin_accounts (matched by name).
-- ----------------------------------------------------------------
INSERT INTO public.fin_payment_methods (id, auth_uid, account_id, name, active, created_at, updated_at)
SELECT
  gen_random_uuid(),
  v_auth_uid,
  fa.id AS account_id,
  fp.description AS name,
  CASE WHEN fp.active = 'S' THEN true ELSE false END AS active,
  fp.created_at,
  fp.updated_at
FROM public.form_of_payments fp
JOIN public.balances b ON b.id = fp.balance_id
JOIN public.fin_accounts fa ON fa.name = b.description AND fa.auth_uid = v_auth_uid
WHERE fp.auth_uid = v_auth_uid OR (fp.auth_uid IS NULL AND fp.user_id = v_user_id);

-- ----------------------------------------------------------------
-- 3. fin_categories  ←  expense_categorys (all as 'expense')
-- ----------------------------------------------------------------
INSERT INTO public.fin_categories (id, auth_uid, name, type, color, show, created_at, updated_at)
SELECT
  gen_random_uuid(),
  v_auth_uid,
  description,
  'expense',
  NULL,
  CASE WHEN show = 'S' THEN true ELSE true END,
  created_at,
  updated_at
FROM public.expense_categorys
WHERE auth_uid = v_auth_uid OR (auth_uid IS NULL AND user_id = v_user_id);

-- Add default income categories (no legacy equivalent)
INSERT INTO public.fin_categories (auth_uid, name, type, color, show)
VALUES
  (v_auth_uid, 'Salário',     'income', '#10b981', true),
  (v_auth_uid, 'Freelance',   'income', '#3b82f6', true),
  (v_auth_uid, 'Investimentos','income','#f59e0b', true),
  (v_auth_uid, 'Benefícios',  'income', '#8b5cf6', true),
  (v_auth_uid, 'Outros',      'income', '#94a3b8', true);

-- ----------------------------------------------------------------
-- 4. fin_transactions  ←  variable_expenses
-- type column contains 'Receita' (income) or 'Despesa' (expense)
-- ----------------------------------------------------------------
INSERT INTO public.fin_transactions (
  auth_uid, date, description, amount, type, subtype, status,
  place, payment_method_id, created_at, updated_at
)
SELECT
  v_auth_uid,
  ve.date::date,
  ve.description,
  ve.amount,
  CASE WHEN ve.type = 'Receita' THEN 'income' ELSE 'expense' END AS type,
  CASE WHEN ve.type = 'Despesa' THEN 'variable' ELSE NULL END AS subtype,
  'paid' AS status,
  ve.place,
  fpm.id AS payment_method_id,
  ve.created_at,
  ve.updated_at
FROM public.variable_expenses ve
LEFT JOIN public.fin_payment_methods fpm
  ON fpm.auth_uid = v_auth_uid
  AND fpm.name = (
    SELECT fp.description FROM public.form_of_payments fp WHERE fp.id = ve.form_of_payment_id LIMIT 1
  )
WHERE (ve.auth_uid = v_auth_uid OR (ve.auth_uid IS NULL AND ve.user_id = v_user_id))
  AND ve.date != '1899-12-30'::date  -- filter out Django null-date artifacts
  AND ve.amount > 0;                -- skip zero-amount rows

-- ----------------------------------------------------------------
-- 5. fin_transactions  ←  monthly_expenses (fixed expenses, installments)
-- ----------------------------------------------------------------
INSERT INTO public.fin_transactions (
  auth_uid, date, description, amount, type, subtype, status,
  place, category_id, payment_method_id,
  total_plots, current_plot, due_date,
  created_at, updated_at
)
SELECT
  v_auth_uid,
  CASE WHEN me.date = '1899-12-30'::date THEN NULL ELSE me.date::date END AS date,
  me.description,
  me.amount,
  'expense' AS type,
  'fixed' AS subtype,
  CASE WHEN lower(me.status) = 'pago' THEN 'paid' ELSE 'pending' END AS status,
  me.place,
  fc.id AS category_id,
  fpm.id AS payment_method_id,
  me.total_plots,
  me.current_plot,
  CASE WHEN me.due_date = '1899-12-30'::date THEN NULL ELSE me.due_date::date END AS due_date,
  me.created_at,
  me.updated_at
FROM public.monthly_expenses me
LEFT JOIN public.fin_categories fc
  ON fc.auth_uid = v_auth_uid
  AND fc.type = 'expense'
  AND fc.id = (
    SELECT fc2.id FROM public.fin_categories fc2
    JOIN public.expense_categorys ec ON ec.description = fc2.name
    WHERE ec.id = me.expense_category_id AND fc2.auth_uid = v_auth_uid
    LIMIT 1
  )
LEFT JOIN public.fin_payment_methods fpm
  ON fpm.auth_uid = v_auth_uid
  AND fpm.name = (
    SELECT fp.description FROM public.form_of_payments fp WHERE fp.id = me.form_of_payment_id LIMIT 1
  )
WHERE (me.auth_uid = v_auth_uid OR (me.auth_uid IS NULL AND me.user_id = v_user_id))
  AND me.date IS NOT NULL
  AND me.date != '1899-12-30'::date
  AND me.amount > 0;

-- ----------------------------------------------------------------
-- 6. fin_transactions  ←  incomings
-- ----------------------------------------------------------------
INSERT INTO public.fin_transactions (
  auth_uid, date, description, amount, type, subtype, status, source,
  created_at, updated_at
)
SELECT
  v_auth_uid,
  i.date::date,
  i.description,
  i.amount,
  'income' AS type,
  NULL AS subtype,
  CASE WHEN lower(i.status) = 'pago' THEN 'paid' ELSE 'pending' END AS status,
  i.source,
  i.created_at,
  i.updated_at
FROM public.incomings i
WHERE (i.auth_uid = v_auth_uid OR (i.auth_uid IS NULL AND i.user_id = v_user_id))
  AND i.date IS NOT NULL
  AND i.amount > 0;

END $$;

-- ----------------------------------------------------------------
-- Validation queries — run these to verify migration
-- ----------------------------------------------------------------
-- SELECT 'fin_accounts'       AS table_name, COUNT(*) FROM public.fin_accounts        WHERE auth_uid = 'a62e08f0-c566-4516-8a78-e3ea06109ff8'
-- UNION ALL
-- SELECT 'fin_payment_methods', COUNT(*) FROM public.fin_payment_methods WHERE auth_uid = 'a62e08f0-c566-4516-8a78-e3ea06109ff8'
-- UNION ALL
-- SELECT 'fin_categories',      COUNT(*) FROM public.fin_categories      WHERE auth_uid = 'a62e08f0-c566-4516-8a78-e3ea06109ff8'
-- UNION ALL
-- SELECT 'fin_transactions',    COUNT(*) FROM public.fin_transactions     WHERE auth_uid = 'a62e08f0-c566-4516-8a78-e3ea06109ff8';

-- Expected fin_transactions count ≈ COUNT(variable_expenses) + COUNT(monthly_expenses) + COUNT(incomings)
-- for that auth_uid.

-- ================================================================
-- DELTA MIGRATION: insert records missing due to auth_uid = NULL
-- Run this in Supabase SQL Editor to backfill rows where the legacy
-- app stopped populating auth_uid (uses user_id = 1 instead).
-- Safe to re-run: uses NOT EXISTS to avoid duplicates.
-- ================================================================
DO $$
DECLARE
  v_auth_uid uuid := 'a62e08f0-c566-4516-8a78-e3ea06109ff8';
  v_user_id  int  := 1;
BEGIN

  -- variable_expenses with auth_uid IS NULL
  INSERT INTO public.fin_transactions (
    auth_uid, date, description, amount, type, subtype, status,
    place, payment_method_id, created_at, updated_at
  )
  SELECT
    v_auth_uid,
    ve.date::date,
    ve.description,
    ve.amount,
    CASE WHEN ve.type = 'Receita' THEN 'income' ELSE 'expense' END,
    CASE WHEN ve.type = 'Despesa' THEN 'variable' ELSE NULL END,
    'paid',
    ve.place,
    fpm.id,
    ve.created_at,
    ve.updated_at
  FROM public.variable_expenses ve
  LEFT JOIN public.fin_payment_methods fpm
    ON fpm.auth_uid = v_auth_uid
    AND fpm.name = (SELECT fp.description FROM public.form_of_payments fp WHERE fp.id = ve.form_of_payment_id LIMIT 1)
  WHERE ve.auth_uid IS NULL
    AND (ve.user_id = v_user_id OR ve.user_id IS NULL)
    AND ve.date != '1899-12-30'::date
    AND ve.amount > 0
    AND NOT EXISTS (
      SELECT 1 FROM public.fin_transactions ft
      WHERE ft.auth_uid = v_auth_uid
        AND ft.date = ve.date::date
        AND ft.description = ve.description
        AND ft.amount = ve.amount
    );

  -- monthly_expenses with auth_uid IS NULL
  INSERT INTO public.fin_transactions (
    auth_uid, date, description, amount, type, subtype, status,
    place, category_id, payment_method_id, total_plots, current_plot, due_date,
    created_at, updated_at
  )
  SELECT
    v_auth_uid,
    me.date::date,
    me.description,
    me.amount,
    'expense',
    'fixed',
    CASE WHEN lower(me.status) = 'pago' THEN 'paid' ELSE 'pending' END,
    me.place,
    fc.id,
    fpm.id,
    me.total_plots,
    me.current_plot,
    CASE WHEN me.due_date = '1899-12-30'::date THEN NULL ELSE me.due_date::date END,
    me.created_at,
    me.updated_at
  FROM public.monthly_expenses me
  LEFT JOIN public.fin_categories fc
    ON fc.auth_uid = v_auth_uid AND fc.type = 'expense'
    AND fc.id = (
      SELECT fc2.id FROM public.fin_categories fc2
      JOIN public.expense_categorys ec ON ec.description = fc2.name
      WHERE ec.id = me.expense_category_id AND fc2.auth_uid = v_auth_uid LIMIT 1
    )
  LEFT JOIN public.fin_payment_methods fpm
    ON fpm.auth_uid = v_auth_uid
    AND fpm.name = (SELECT fp.description FROM public.form_of_payments fp WHERE fp.id = me.form_of_payment_id LIMIT 1)
  WHERE me.auth_uid IS NULL
    AND (me.user_id = v_user_id OR me.user_id IS NULL)
    AND me.date IS NOT NULL
    AND me.date != '1899-12-30'::date
    AND me.amount > 0
    AND NOT EXISTS (
      SELECT 1 FROM public.fin_transactions ft
      WHERE ft.auth_uid = v_auth_uid
        AND ft.date = me.date::date
        AND ft.description = me.description
        AND ft.amount = me.amount
    );

  -- incomings with auth_uid IS NULL
  INSERT INTO public.fin_transactions (
    auth_uid, date, description, amount, type, status, source,
    created_at, updated_at
  )
  SELECT
    v_auth_uid,
    i.date::date,
    i.description,
    i.amount,
    'income',
    CASE WHEN lower(i.status) = 'pago' THEN 'paid' ELSE 'pending' END,
    i.source,
    i.created_at,
    i.updated_at
  FROM public.incomings i
  WHERE i.auth_uid IS NULL
    AND (i.user_id = v_user_id OR i.user_id IS NULL)
    AND i.date IS NOT NULL
    AND i.amount > 0
    AND NOT EXISTS (
      SELECT 1 FROM public.fin_transactions ft
      WHERE ft.auth_uid = v_auth_uid
        AND ft.date = i.date::date
        AND ft.description = i.description
        AND ft.amount = i.amount
    );

  RAISE NOTICE 'Delta migration (auth_uid IS NULL) concluída.';
END $$;
