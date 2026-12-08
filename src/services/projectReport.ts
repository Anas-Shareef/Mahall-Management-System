import type {
  Donation,
  DonationCampaign,
  Expense,
  ExpenseCategory,
  Fund,
  Project,
} from './db';

/**
 * Shared project income/expense aggregation.
 *
 * Every monetary calculation is performed in integer paise to avoid floating
 * point drift. The screen, PDF and Excel exports all consume this one result.
 */

export type ReportFilters = {
  projectId: string; // project id or 'all'
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
  includePending?: boolean;
};

export type IncomeLine = {
  id: string;
  date: string;
  donor: string;
  receipt: string;
  method: string;
  amount: number;
};

export type ExpenseLine = {
  id: string;
  date: string;
  expenseNumber: string;
  paidTo: string;
  description: string;
  method: string;
  status: string;
  amount: number;
  category: string;
  fund: string;
  projectName?: string;
};

export type IncomeGroup = {
  key: string;
  name: string;
  total: number;
  lines: IncomeLine[];
};

export type ExpenseGroup = {
  key: string;
  name: string;
  total: number;
  lines: ExpenseLine[];
};

export type CampaignComparisonRow = {
  campaignId: string;
  campaignName: string;
  income: number;
  linkedExpense: number;
  net: number;
};

export type MonthlyPoint = {
  month: string; // YYYY-MM
  label: string;
  income: number;
  expense: number;
};

export type ProjectReport = {
  projectId: string;
  projectName: string;
  project: Project | null;
  from: string;
  to: string;
  includePending: boolean;
  generatedAt: string;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  openingBalance: number;
  closingBalance: number;
  incomeGroups: IncomeGroup[];
  expenseGroups: ExpenseGroup[];
  expenseLines: ExpenseLine[];
  campaignComparison: CampaignComparisonRow[];
  monthly: MonthlyPoint[];
  unassignedExpenseCount: number;
  unassignedExpenseTotal: number;
  counts: { donations: number; expenses: number; campaigns: number };
};

const toPaise = (value: number | string | null | undefined): number => {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
  return Math.round(n * 100);
};

const fromPaise = (paise: number): number => paise / 100;

export const inDateRange = (date: string | null | undefined, from?: string, to?: string): boolean => {
  if (!date) return false;
  const d = date.slice(0, 10);
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
};

export const formatMoney = (value: number): string =>
  `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0)}`;

export const formatMoneyPlain = (value: number): string =>
  new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);

export const formatMonthLabel = (month: string): string => {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
};

export const slugifyAscii = (value: string, fallback = 'report'): string => {
  const slug = (value || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return slug || fallback;
};

const MONTH_KEY = (date: string) => (date || '').slice(0, 7);

type BuildInput = {
  filters: ReportFilters;
  projects: Project[];
  campaigns: DonationCampaign[];
  donations: Donation[];
  expenses: Expense[];
  categories: ExpenseCategory[];
  funds: Fund[];
};

export const buildProjectReport = (input: BuildInput): ProjectReport => {
  const { filters, projects, campaigns, donations, expenses, categories, funds } = input;
  const includePending = Boolean(filters.includePending);
  const isAll = filters.projectId === 'all';
  const selectedProject = isAll ? null : projects.find((p) => p.id === filters.projectId) || null;
  const projectId = isAll ? 'all' : selectedProject?.id || filters.projectId;
  const from = filters.from || '';
  const to = filters.to || '';

  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const fundNameById = new Map<string, string>();
  funds.forEach((f) => fundNameById.set(f.id, f.name));

  const projectCampaigns = isAll
    ? campaigns
    : campaigns.filter((c) => c.project_id === projectId);
  const projectCampaignIds = new Set(projectCampaigns.map((c) => c.id));

  const fundLabelForExpense = (expense: Expense): string => {
    if (expense.fund_ref_id && fundNameById.has(expense.fund_ref_id)) {
      return fundNameById.get(expense.fund_ref_id)!;
    }
    if (expense.fund_id && fundNameById.has(expense.fund_id)) {
      return fundNameById.get(expense.fund_id)!;
    }
    return (expense.fund_id || 'Unassigned Fund')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  };

  const categoryLabelForExpense = (expense: Expense): string => {
    if (expense.category_id && categoryById.has(expense.category_id)) {
      return categoryById.get(expense.category_id)!.name;
    }
    return expense.category_name || 'Uncategorized';
  };

  // ── Income ────────────────────────────────────────────────────────────────
  const incomeGroupsMap = new Map<string, IncomeGroup>();
  let totalIncomePaise = 0;
  let incomeBeforePaise = 0;
  let donationCount = 0;

  donations.forEach((donation) => {
    if (!donation.campaign_id || !projectCampaignIds.has(donation.campaign_id)) return;
    const status = donation.status || 'received';
    if (status === 'cancelled' || status === 'refunded') return;
    const campaign = campaignById.get(donation.campaign_id);
    const name = campaign?.campaign_name || 'Unassigned Campaign';
    const amountPaise = toPaise(donation.amount);
    const date = (donation.donation_date || donation.created_at || '').slice(0, 10);

    if (from && date < from) {
      incomeBeforePaise += amountPaise;
      return;
    }
    if (!inDateRange(date, from, to)) return;

    totalIncomePaise += amountPaise;
    donationCount += 1;
    const key = donation.campaign_id;
    if (!incomeGroupsMap.has(key)) {
      incomeGroupsMap.set(key, { key, name, total: 0, lines: [] });
    }
    const group = incomeGroupsMap.get(key)!;
    group.total += amountPaise;
    group.lines.push({
      id: donation.id,
      date,
      donor: donation.is_anonymous
        ? 'Anonymous'
        : donation.donor_name || 'Anonymous Donor',
      receipt: donation.receipt_number || donation.reference_number || '—',
      method: (donation.payment_method || '').replace(/_/g, ' ').toUpperCase() || '—',
      amount: fromPaise(amountPaise),
    });
  });

  // ── Expenses ──────────────────────────────────────────────────────────────
  const expenseGroupsMap = new Map<string, ExpenseGroup>();
  let totalExpensePaise = 0;
  let expenseBeforePaise = 0;
  let expenseCount = 0;
  let unassignedExpenseCount = 0;
  let unassignedExpenseTotalPaise = 0;

  expenses.forEach((expense) => {
    const status = expense.status;
    if (status === 'voided' || status === 'rejected') return;
    if (status === 'pending' && !includePending) return;

    const date = (expense.expense_date || '').slice(0, 10);
    const belongs = isAll ? Boolean(expense.project_id) : expense.project_id === projectId;

    if (!belongs) {
      // Track unlinked expenses for the period so the report can flag them.
      if (isAll && !expense.project_id && status === 'approved' && inDateRange(date, from, to)) {
        unassignedExpenseCount += 1;
        unassignedExpenseTotalPaise += toPaise(expense.amount);
      }
      return;
    }

    const amountPaise = toPaise(expense.amount);
    if (from && date < from) {
      expenseBeforePaise += amountPaise;
      return;
    }
    if (!inDateRange(date, from, to)) return;

    totalExpensePaise += amountPaise;
    expenseCount += 1;
    const categoryName = categoryLabelForExpense(expense);
    const key = expense.category_id || categoryName;
    if (!expenseGroupsMap.has(key)) {
      expenseGroupsMap.set(key, { key, name: categoryName, total: 0, lines: [] });
    }
    const group = expenseGroupsMap.get(key)!;
    group.total += amountPaise;
    group.lines.push({
      id: expense.id,
      date,
      expenseNumber: expense.expense_number,
      paidTo: expense.paid_to,
      description: expense.description,
      method: (expense.payment_method || '').replace(/_/g, ' ').toUpperCase(),
      status,
      amount: fromPaise(amountPaise),
      category: categoryName,
      fund: fundLabelForExpense(expense),
      projectName: projects.find((p) => p.id === expense.project_id)?.name,
    });
  });

  // ── Campaign comparison ───────────────────────────────────────────────────
  const expenseByCampaign = new Map<string, number>();
  expenses.forEach((expense) => {
    if (!expense.campaign_id) return;
    if (expense.status === 'voided' || expense.status === 'rejected') return;
    if (expense.status === 'pending' && !includePending) return;
    const date = (expense.expense_date || '').slice(0, 10);
    if (!inDateRange(date, from, to)) return;
    expenseByCampaign.set(
      expense.campaign_id,
      (expenseByCampaign.get(expense.campaign_id) || 0) + toPaise(expense.amount)
    );
  });

  const campaignComparison: CampaignComparisonRow[] = projectCampaigns
    .map((campaign) => {
      const incomePaise = incomeGroupsMap.get(campaign.id)?.total || 0;
      const expensePaise = expenseByCampaign.get(campaign.id) || 0;
      return {
        campaignId: campaign.id,
        campaignName: campaign.campaign_name,
        income: fromPaise(incomePaise),
        linkedExpense: fromPaise(expensePaise),
        net: fromPaise(incomePaise - expensePaise),
      };
    })
    .sort((a, b) => b.income - a.income);

  // ── Monthly series ────────────────────────────────────────────────────────
  const allDates: string[] = [];
  incomeGroupsMap.forEach((g) => g.lines.forEach((l) => allDates.push(l.date)));
  expenseGroupsMap.forEach((g) => g.lines.forEach((l) => allDates.push(l.date)));
  allDates.sort();
  let months: string[] = [];
  if (allDates.length > 0) {
    const startMonth = MONTH_KEY(from || allDates[0]);
    const endMonth = MONTH_KEY(to || allDates[allDates.length - 1]);
    if (startMonth && endMonth) {
      const [sy, sm] = startMonth.split('-').map(Number);
      const [ey, em] = endMonth.split('-').map(Number);
      let cursor = sy * 12 + (sm - 1);
      const end = ey * 12 + (em - 1);
      let guard = 0;
      while (cursor <= end && guard < 240) {
        const y = Math.floor(cursor / 12);
        const m = (cursor % 12) + 1;
        months.push(`${y}-${String(m).padStart(2, '0')}`);
        cursor += 1;
        guard += 1;
      }
    }
  }
  const monthlyMap = new Map<string, { income: number; expense: number }>();
  months.forEach((m) => monthlyMap.set(m, { income: 0, expense: 0 }));
  incomeGroupsMap.forEach((g) =>
    g.lines.forEach((l) => {
      const key = MONTH_KEY(l.date);
      if (!monthlyMap.has(key)) monthlyMap.set(key, { income: 0, expense: 0 });
      monthlyMap.get(key)!.income += toPaise(l.amount);
    })
  );
  expenseGroupsMap.forEach((g) =>
    g.lines.forEach((l) => {
      const key = MONTH_KEY(l.date);
      if (!monthlyMap.has(key)) monthlyMap.set(key, { income: 0, expense: 0 });
      monthlyMap.get(key)!.expense += toPaise(l.amount);
    })
  );
  const monthly: MonthlyPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, value]) => ({
      month,
      label: formatMonthLabel(month),
      income: fromPaise(value.income),
      expense: fromPaise(value.expense),
    }));

  const incomeGroups = Array.from(incomeGroupsMap.values())
    .map((g) => ({ ...g, total: fromPaise(g.total), lines: g.lines.sort((a, b) => a.date.localeCompare(b.date)) }))
    .sort((a, b) => b.total - a.total);
  const expenseGroups = Array.from(expenseGroupsMap.values())
    .map((g) => ({ ...g, total: fromPaise(g.total), lines: g.lines.sort((a, b) => a.date.localeCompare(b.date)) }))
    .sort((a, b) => b.total - a.total);
  const expenseLines = expenseGroups.flatMap((g) => g.lines);

  const openingBalancePaise = from ? incomeBeforePaise - expenseBeforePaise : 0;
  const balancePaise = totalIncomePaise - totalExpensePaise;
  const closingBalancePaise = openingBalancePaise + balancePaise;

  return {
    projectId,
    projectName: isAll ? 'All Projects (Summary)' : selectedProject?.name || 'Project',
    project: selectedProject,
    from,
    to,
    includePending,
    generatedAt: new Date().toISOString(),
    totalIncome: fromPaise(totalIncomePaise),
    totalExpense: fromPaise(totalExpensePaise),
    balance: fromPaise(balancePaise),
    openingBalance: fromPaise(openingBalancePaise),
    closingBalance: fromPaise(closingBalancePaise),
    incomeGroups,
    expenseGroups,
    expenseLines,
    campaignComparison,
    monthly,
    unassignedExpenseCount,
    unassignedExpenseTotal: fromPaise(unassignedExpenseTotalPaise),
    counts: { donations: donationCount, expenses: expenseCount, campaigns: projectCampaigns.length },
  };
};

export const reportPeriodLabel = (report: Pick<ProjectReport, 'from' | 'to'>): string => {
  if (!report.from && !report.to) return 'Entire project lifetime';
  if (report.from && report.to) return `${report.from} to ${report.to}`;
  if (report.from) return `From ${report.from}`;
  return `Up to ${report.to}`;
};
