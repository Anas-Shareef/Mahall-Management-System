# Expenses Redesign – Discovery Notes (Phase 0)

## Stack (verified)

- **Framework:** Vite + React 19 + TypeScript SPA (`npm run build` = `tsc -b && vite build`).
  This is **not** Next.js App Router. There is no `/api` route layer; all data access is in
  `src/services/db.ts`. Vercel deployment is static (`vercel.json`).
- **Routing:** `react-router-dom` v7, declared in `src/App.tsx`.
  - `/admin/expenses` → `src/pages/admin/Expenses.tsx`
  - `/admin/reports` → `src/pages/admin/Reports.tsx`
  - legacy `/admin/settings/expense-categories` → `src/pages/admin/ExpenseCategories.tsx`
- **UI kit:** no Tailwind/shadcn. Hand-written global CSS in `src/index.css` plus per-page
  inline `<style>` blocks. Icons from `lucide-react`.
- **Data layer:** Supabase when `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` are set,
  otherwise a localStorage mock fallback. Every service has a Supabase path and a local path.
  Migrations live in `supabase/migrations/`.
- **Auth/roles:** `src/contexts/AuthContext.tsx`; admin routes wrap with
  `ProtectedRoute allowedRole="admin"`. The visible admin session carries `user.name`.
- **Organization branding:** `src/contexts/OrganizationContext.tsx` (mahall name, logo,
  admin display name) is used for report headers.

## Design reference – Payment drawer

`src/pages/admin/Payments.tsx` is the reference implementation:

- Shared `SidePanel` component: `src/components/SidePanel.tsx` (portal, right-aligned,
  560/480/420px by breakpoint, full width <768px, sticky header/body/footer, Escape + backdrop close).
- Form markup: `.form-grid-2col` → `.form-group` → `.form-label` + `.form-control`,
  with `.field-error-text` inline errors.
- Footer: `.pill-btn-ghost` (cancel) + `.pill-btn-primary` (submit) inside the SidePanel footer.
- Shared styles already exist in `src/index.css`: `.form-control` (50px, 14px radius,
  slate-50 fill, green focus ring), `.side-panel-*`, `.pill-btn-*`.

`src/pages/admin/Expenses.tsx` currently uses a bespoke `.side-drawer-*` implementation
instead of `SidePanel` and native-ish `.form-input` / `.select-input` classes. This is what
we replace.

## Page header pattern

`Subscriptions`/`Payments` use:

```tsx
<div className="page-header-actions">
  <div>
    <h3>Title</h3>
    <p className="page-subtitle">Subtitle</p>
  </div>
  <div className="header-cta-group">…</div>
</div>
```

The Expenses header wraps the H3 in `.flex-center` (`justify-content:center`) while its
container is full width, which pushes the title right relative to the subtitle. Fix: render a
plain left-aligned H3 (no icon inside the heading) exactly like Payments/Subscriptions.
The top-bar duplicate title comes from `DashboardLayout.getCleanPageTitle()`, which returns
`'Expenses Management'`; change to `'Expenses'`.

## Expense domain (existing schema)

`supabase/migrations/20260915000000_expenses_module.sql`:

- `expense_categories (id, name UNIQUE, description, is_active, …)` – 20 seeded rows, no colour.
- `expenses (id, expense_number, expense_date, category_id, category_name, description,
  paid_to, amount NUMERIC, payment_method, fund_id TEXT default 'general_fund', …,
  status pending|approved|rejected|voided, attachment_url, …)`
- `expense_audit_logs (expense_id, action, old_values, new_values, reason, performed_by, …)`
- `fund_id` is a **hard-coded TEXT** (`general_fund`, `mosque_fund`, …). No funds table.

Donations/campaigns (`20260729180000_donations_schema_fix.sql`, `db.ts`):

- `donation_campaigns` is a real entity; `donations.campaign_id` references it.
- Campaign display names include Malayalam data (e.g. ടൈൽസ് സംഭാവന).
- Campaign create/edit already uses a `Modal` (not SidePanel) in `Donations.tsx`.

## Assumptions / adaptations

1. **No server API layer.** The PRD's `/api/admin/reports/project` endpoints are implemented
   as a shared client-side aggregation module (`src/services/projectReport.ts`) so the screen,
   PDF and Excel always consume the same numbers. Access is still admin-guarded by routing.
2. **Fund migration is additive.** We keep the legacy `expenses.fund_id TEXT` for backward
   compatibility and add `expenses.fund_ref_id UUID NULL` referencing the new `funds` table.
   The UI prefers `fund_ref_id` and falls back to the legacy text label. Backfill maps the old
   slugs to seeded funds.
3. **Existing rows remain unlinked.** `expenses.project_id` / `campaign_id` and
   `donation_campaigns.project_id` are nullable. Reports show unlinked expenses as
   "Unassigned".
4. **PDF:** Vite static hosting has no headless Chromium runtime. Export uses a dedicated
   print-optimised HTML document with a locally bundled Noto Sans Malayalam font and the
   browser print/save-as-PDF dialog (documented fallback in §7.4 of the PRD).
5. **Excel:** implemented with `exceljs` in the browser, real numeric cells + SUM formulas.
6. Attachments are stored as an optional URL/filename (`attachment_url` already exists);
   no new storage bucket is introduced.
7. Accent colour: the application-wide primary is green (`#00966B`); tabs in Expenses are
   switched from purple to that same green for consistency.
