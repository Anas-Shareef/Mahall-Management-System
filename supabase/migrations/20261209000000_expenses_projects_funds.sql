-- 20261209000000_expenses_projects_funds.sql
-- Additive migration: Funds master, Projects, campaign/expense project links,
-- category colour, and case-insensitive category uniqueness.
--
-- Rollback: supabase/rollback/20261209000000_expenses_projects_funds.down.sql
--
-- IMPORTANT: Existing `expenses.fund_id` TEXT is intentionally preserved. The new
-- `fund_ref_id` column is additive and back-filled from the legacy slug values.
--
-- PREREQUISITE: supabase/migrations/20260915000000_expenses_module.sql must already
-- have been applied, because this migration alters `expenses` and
-- `expense_categories`. If those tables are missing the guard below aborts with a
-- readable message instead of "relation public.expenses does not exist".

BEGIN;

-- Fail fast with an actionable message when the base Expenses module is missing.
DO $$
BEGIN
    IF to_regclass('public.expenses') IS NULL
       OR to_regclass('public.expense_categories') IS NULL THEN
        RAISE EXCEPTION
            'Missing base Expenses tables. Run 20260915000000_expenses_module.sql first, then re-run this migration.';
    END IF;
END
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. FUNDS MASTER
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.funds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    type TEXT NOT NULL DEFAULT 'general' CHECK (type IN ('general', 'restricted')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS funds_name_ci_idx ON public.funds (lower(name));

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. PROJECTS
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    fund_id UUID REFERENCES public.funds(id) ON DELETE SET NULL,
    start_date DATE,
    end_date DATE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS projects_name_ci_idx ON public.projects (lower(name));

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. EXPENSE COLUMNS (additive/nullable first)
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS fund_ref_id UUID REFERENCES public.funds(id) ON DELETE SET NULL;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES public.donation_campaigns(id) ON DELETE SET NULL;

ALTER TABLE public.expense_categories ADD COLUMN IF NOT EXISTS color TEXT;

-- Give existing categories a stable, deterministic colour so the redesigned UI
-- has an immediate visual cue without requiring manual edits.
UPDATE public.expense_categories
SET color = (ARRAY['#00966B', '#0EA5E9', '#6366F1', '#8B5CF6', '#EC4899',
                   '#F97316', '#EAB308', '#DC2626', '#0F766E', '#64748B'])
            [1 + (abs(hashtext(lower(btrim(name)))::bigint) % 10)]
WHERE color IS NULL;

ALTER TABLE public.donation_campaigns ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. SEED FUNDS FROM LEGACY VALUES
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO public.funds (name, description, type, is_active)
SELECT v.name, v.description, v.type, true
FROM (VALUES
    ('General Fund', 'General unrestricted Mahall operations', 'general'),
    ('Mosque Fund', 'Mosque operations and maintenance', 'general'),
    ('Madrasa Fund', 'Madrasa education and teaching expenses', 'general'),
    ('Zakat Fund', 'Restricted Zakat collections and disbursements', 'restricted'),
    ('Welfare Fund', 'Charity and welfare assistance', 'restricted'),
    ('Construction Fund', 'Construction and renovation works', 'general')
) AS v(name, description, type)
WHERE NOT EXISTS (
    SELECT 1 FROM public.funds f WHERE lower(f.name) = lower(v.name)
);

-- Any other legacy free-text fund values become funds so no expense loses its label.
INSERT INTO public.funds (name, description, type, is_active)
SELECT DISTINCT
    initcap(replace(e.fund_id, '_', ' ')),
    'Auto-created from legacy expenses.fund_id value: ' || e.fund_id,
    'general',
    true
FROM public.expenses e
WHERE e.fund_id IS NOT NULL
  AND btrim(e.fund_id) <> ''
  AND NOT EXISTS (
      SELECT 1 FROM public.funds f
      WHERE regexp_replace(lower(f.name), '[^a-z0-9]+', '_', 'g')
          = regexp_replace(lower(e.fund_id), '[^a-z0-9]+', '_', 'g')
  );

-- Back-fill fund_ref_id by slug-matching legacy text -> fund name.
UPDATE public.expenses e
SET fund_ref_id = f.id
FROM public.funds f
WHERE e.fund_ref_id IS NULL
  AND e.fund_id IS NOT NULL
  AND regexp_replace(lower(e.fund_id), '[^a-z0-9]+', '_', 'g')
      = regexp_replace(lower(f.name), '[^a-z0-9]+', '_', 'g');

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. CASE-INSENSITIVE CATEGORY UNIQUENESS
-- ─────────────────────────────────────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS expense_categories_name_ci_idx
    ON public.expense_categories (lower(btrim(name)));

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. REPORTING INDEXES
-- ─────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS expenses_project_status_date_idx
    ON public.expenses (project_id, status, expense_date);
CREATE INDEX IF NOT EXISTS expenses_fund_ref_idx
    ON public.expenses (fund_ref_id);
CREATE INDEX IF NOT EXISTS expenses_campaign_idx
    ON public.expenses (campaign_id);
CREATE INDEX IF NOT EXISTS donation_campaigns_project_idx
    ON public.donation_campaigns (project_id);
CREATE INDEX IF NOT EXISTS donations_campaign_date_idx
    ON public.donations (campaign_id, donation_date);

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. RLS (mirrors the permissive admin policies used by the existing module)
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.funds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read funds" ON public.funds;
CREATE POLICY "Allow read funds" ON public.funds FOR SELECT USING (true);
DROP POLICY IF EXISTS "Allow write funds" ON public.funds;
CREATE POLICY "Allow write funds" ON public.funds FOR ALL USING (true);

DROP POLICY IF EXISTS "Allow read projects" ON public.projects;
CREATE POLICY "Allow read projects" ON public.projects FOR SELECT USING (true);
DROP POLICY IF EXISTS "Allow write projects" ON public.projects;
CREATE POLICY "Allow write projects" ON public.projects FOR ALL USING (true);

-- Keep updated_at fresh for the new masters.
CREATE OR REPLACE FUNCTION public.set_funds_updated_at()
RETURNS trigger AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_funds_updated_at ON public.funds;
CREATE TRIGGER set_funds_updated_at
    BEFORE UPDATE ON public.funds
    FOR EACH ROW EXECUTE FUNCTION public.set_funds_updated_at();

CREATE OR REPLACE FUNCTION public.set_projects_updated_at()
RETURNS trigger AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_projects_updated_at ON public.projects;
CREATE TRIGGER set_projects_updated_at
    BEFORE UPDATE ON public.projects
    FOR EACH ROW EXECUTE FUNCTION public.set_projects_updated_at();

COMMIT;
