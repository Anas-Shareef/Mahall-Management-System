-- Rollback for 20261209000000_expenses_projects_funds.sql
-- Reverses the additive migration. It deliberately does NOT drop the legacy
-- expenses.fund_id text column or any pre-existing expense/category/donation rows.
BEGIN;

DROP TRIGGER IF EXISTS set_projects_updated_at ON public.projects;
DROP TRIGGER IF EXISTS set_funds_updated_at ON public.funds;
DROP FUNCTION IF EXISTS public.set_projects_updated_at();
DROP FUNCTION IF EXISTS public.set_funds_updated_at();

DROP INDEX IF EXISTS public.donations_campaign_date_idx;
DROP INDEX IF EXISTS public.donation_campaigns_project_idx;
DROP INDEX IF EXISTS public.expenses_campaign_idx;
DROP INDEX IF EXISTS public.expenses_fund_ref_idx;
DROP INDEX IF EXISTS public.expenses_project_status_date_idx;
DROP INDEX IF EXISTS public.expense_categories_name_ci_idx;

ALTER TABLE public.expenses DROP COLUMN IF EXISTS fund_ref_id;
ALTER TABLE public.expenses DROP COLUMN IF EXISTS project_id;
ALTER TABLE public.expenses DROP COLUMN IF EXISTS campaign_id;
ALTER TABLE public.expense_categories DROP COLUMN IF EXISTS color;
ALTER TABLE public.donation_campaigns DROP COLUMN IF EXISTS project_id;

DROP TABLE IF EXISTS public.projects;
DROP TABLE IF EXISTS public.funds;

COMMIT;
