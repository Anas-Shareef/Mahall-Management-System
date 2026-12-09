import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Ban,
  BarChart3,
  CheckCircle,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Edit2,
  Eye,
  FolderKanban,
  Layers,
  PieChart,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  TrendingDown,
  Wallet,
  X,
} from 'lucide-react';
import { db } from '../../services/db';
import type {
  DonationCampaign,
  Expense,
  ExpenseCategory,
  Fund,
  Project,
  SubscriptionYear,
} from '../../services/db';
import { YearFilter } from '../../components/YearFilter';
import { SidePanel } from '../../components/SidePanel';
import { FormField, SelectInput, TextArea } from '../../components/forms/FormPrimitives';
import { ExpenseFormPanel } from './expenses/ExpenseFormPanel';
import { ExpenseDetailPanel } from './expenses/ExpenseDetailPanel';
import { CategoryFormPanel, FundFormPanel, ProjectFormPanel } from './expenses/MasterPanels';
import { useAuth } from '../../contexts/AuthContext';

type Tab = 'overview' | 'expenses' | 'categories' | 'funds' | 'projects';
type MasterKind = 'category' | 'fund' | 'project';

const ITEMS_PER_PAGE = 12;

const money = (value: number) =>
  `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0)}`;

const moneyInt = (value: number) =>
  `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(
    Number.isFinite(value) ? value : 0
  )}`;

const slugifyFund = (name: string): string =>
  (name || 'general_fund')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '_')
    .toLowerCase() || 'general_fund';

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const methodLabel = (method: string) => (method || '').replace(/_/g, ' ');

const CATEGORY_FALLBACK_COLORS = [
  '#00966B',
  '#0EA5E9',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F97316',
  '#EAB308',
  '#DC2626',
  '#0F766E',
  '#64748B',
];

const fallbackCategoryColor = (name: string): string => {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_FALLBACK_COLORS[hash % CATEGORY_FALLBACK_COLORS.length];
};

export const Expenses: React.FC = () => {
  const { user } = useAuth();
  const adminName = user?.name || 'Administrator';
  const todayStr = new Date().toISOString().slice(0, 10);
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab') as Tab | null;
  const initialTab: Tab =
    requestedTab && ['overview', 'expenses', 'categories', 'funds', 'projects'].includes(requestedTab)
      ? requestedTab
      : 'overview';

  const [activeTab, setActiveTab] = useState<Tab>(initialTab);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [funds, setFunds] = useState<Fund[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [campaigns, setCampaigns] = useState<DonationCampaign[]>([]);
  const [years, setYears] = useState<SubscriptionYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState('');
  const yearInitialised = useRef(false);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedMethod, setSelectedMethod] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedFund, setSelectedFund] = useState('all');
  const [selectedProject, setSelectedProject] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  // Master filters
  const [masterSearch, setMasterSearch] = useState('');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [bulkCategoryDeleteOpen, setBulkCategoryDeleteOpen] = useState(false);

  // Selection
  const [selectedExpenseIds, setSelectedExpenseIds] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState<'project' | 'fund' | 'remove'>('project');
  const [bulkProjectId, setBulkProjectId] = useState('');
  const [bulkFundId, setBulkFundId] = useState('');
  const [bulkReason, setBulkReason] = useState('');

  // Panels
  const [expensePanel, setExpensePanel] = useState<{ open: boolean; expense: Expense | null }>({
    open: false,
    expense: null,
  });
  const [detailExpense, setDetailExpense] = useState<Expense | null>(null);
  const [voidingExpense, setVoidingExpense] = useState<Expense | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [deleteExpense, setDeleteExpense] = useState<Expense | null>(null);

  const [categoryPanel, setCategoryPanel] = useState<{ open: boolean; category: ExpenseCategory | null }>({
    open: false,
    category: null,
  });
  const [fundPanel, setFundPanel] = useState<{ open: boolean; fund: Fund | null }>({
    open: false,
    fund: null,
  });
  const [projectPanel, setProjectPanel] = useState<{ open: boolean; project: Project | null }>({
    open: false,
    project: null,
  });
  const [masterDelete, setMasterDelete] = useState<{
    kind: MasterKind;
    id: string;
    name: string;
    usage: number;
  } | null>(null);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3800);
  };

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    []
  );

  const loadData = async (showSpinner = true) => {
    if (showSpinner) setIsLoading(true);
    try {
      const [expenseList, categoryList, fundList, projectList, campaignList, yearList] =
        await Promise.all([
          db.expenses.getAll(),
          db.expenseCategories.getAll(),
          db.funds.get(),
          db.projects.get(),
          db.donationCampaigns.get(),
          db.years.get(),
        ]);
      setExpenses(expenseList || []);
      setCategories(categoryList || []);
      setFunds(fundList || []);
      setProjects(projectList || []);
      setCampaigns(campaignList || []);
      setYears(yearList || []);
      setSelectedYearId((current) => {
        if (yearInitialised.current) return current;
        yearInitialised.current = true;
        const active = (yearList || []).find((year) => year.status === 'active') || (yearList || [])[0];
        return active?.id || '';
      });
    } catch (error) {
      console.error('Failed to load expenses data:', error);
      showToast('error', 'Unable to load expense records. Please refresh and try again.');
    } finally {
      if (showSpinner) setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Never carry a bulk selection across a filter change; hidden rows must not be
  // modified without the administrator seeing them.
  useEffect(() => {
    setSelectedExpenseIds([]);
  }, [
    searchQuery,
    selectedCategory,
    selectedMethod,
    selectedStatus,
    selectedFund,
    selectedProject,
    fromDate,
    toDate,
    selectedYearId,
  ]);

  const selectedYear = years.find((year) => year.id === selectedYearId) || null;
  const targetYear = selectedYear ? selectedYear.year : null;

  const fundById = useMemo(() => new Map(funds.map((fund) => [fund.id, fund])), [funds]);
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories]
  );
  const projectById = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  const campaignById = useMemo(
    () => new Map(campaigns.map((campaign) => [campaign.id, campaign])),
    [campaigns]
  );

  const fundLabelFor = (expense: Expense): string => {
    const fund =
      (expense.fund_ref_id ? fundById.get(expense.fund_ref_id) : undefined) ||
      fundById.get(expense.fund_id);
    if (fund) return fund.name;
    return (expense.fund_id || 'Unassigned fund')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (char) => char.toUpperCase());
  };

  const projectNameFor = (projectId?: string | null): string =>
    (projectId ? projectById.get(projectId)?.name : '') || 'Unassigned';

  const campaignNameFor = (campaignId?: string | null): string =>
    (campaignId ? campaignById.get(campaignId)?.campaign_name : '') || '—';

  const categoryColorFor = (expense: Expense): string =>
    (expense.category_id ? categoryById.get(expense.category_id)?.color : '') ||
    categories.find((category) => category.name === expense.category_name)?.color ||
    fallbackCategoryColor(expense.category_name || 'Uncategorized');

  const categoryNameFor = (expense: Expense): string =>
    (expense.category_id ? categoryById.get(expense.category_id)?.name : '') ||
    expense.category_name ||
    'Uncategorized';

  const filteredExpenses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const selectedCategoryName = categoryById.get(selectedCategory)?.name;
    const selectedFundName = fundById.get(selectedFund)?.name;
    return expenses
      .filter((expense) => {
        const matchSearch =
          !query ||
          expense.expense_number.toLowerCase().includes(query) ||
          expense.description.toLowerCase().includes(query) ||
          expense.paid_to.toLowerCase().includes(query) ||
          (expense.category_name || '').toLowerCase().includes(query) ||
          categoryNameFor(expense).toLowerCase().includes(query) ||
          (expense.reference_number || '').toLowerCase().includes(query) ||
          projectNameFor(expense.project_id).toLowerCase().includes(query) ||
          fundLabelFor(expense).toLowerCase().includes(query);

        const matchYear =
          !targetYear ||
          (expense.expense_date && new Date(expense.expense_date).getFullYear() === targetYear);
        const matchCategory =
          selectedCategory === 'all' ||
          expense.category_id === selectedCategory ||
          expense.category_name === selectedCategory ||
          (Boolean(selectedCategoryName) && expense.category_name === selectedCategoryName);
        const matchMethod = selectedMethod === 'all' || expense.payment_method === selectedMethod;
        const matchStatus = selectedStatus === 'all' || expense.status === selectedStatus;
        const matchFund =
          selectedFund === 'all' ||
          expense.fund_ref_id === selectedFund ||
          expense.fund_id === selectedFund ||
          (selectedFundName ? expense.fund_id === slugifyFund(selectedFundName) : false);
        const matchProject =
          selectedProject === 'all' ||
          (selectedProject === 'unassigned'
            ? !expense.project_id
            : expense.project_id === selectedProject);

        let matchDates = true;
        if (fromDate) matchDates = matchDates && expense.expense_date >= fromDate;
        if (toDate) matchDates = matchDates && expense.expense_date <= toDate;

        return (
          matchSearch &&
          matchYear &&
          matchCategory &&
          matchMethod &&
          matchStatus &&
          matchFund &&
          matchProject &&
          matchDates
        );
      })
      .sort((a, b) => (b.expense_date || '').localeCompare(a.expense_date || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    expenses,
    searchQuery,
    targetYear,
    selectedCategory,
    selectedMethod,
    selectedStatus,
    selectedFund,
    selectedProject,
    fromDate,
    toDate,
    projects,
    funds,
    categories,
  ]);

  const yearExpenses = useMemo(
    () =>
      expenses.filter(
        (expense) =>
          !targetYear ||
          (expense.expense_date && new Date(expense.expense_date).getFullYear() === targetYear)
      ),
    [expenses, targetYear]
  );

  const metrics = useMemo(() => {
    const approved = yearExpenses.filter((expense) => expense.status === 'approved');
    const pending = yearExpenses.filter((expense) => expense.status === 'pending');
    const monthPrefix = new Date().toISOString().slice(0, 7);
    const thisMonth = approved
      .filter((expense) => (expense.expense_date || '').startsWith(monthPrefix))
      .reduce((sum, expense) => sum + (expense.amount || 0), 0);
    const unassigned = approved.filter((expense) => !expense.project_id);
    return {
      approvedTotal: approved.reduce((sum, expense) => sum + (expense.amount || 0), 0),
      approvedCount: approved.length,
      pendingTotal: pending.reduce((sum, expense) => sum + (expense.amount || 0), 0),
      pendingCount: pending.length,
      thisMonth,
      unassignedCount: unassigned.length,
      unassignedTotal: unassigned.reduce((sum, expense) => sum + (expense.amount || 0), 0),
      activeProjects: projects.filter((project) => project.status === 'active').length,
    };
  }, [yearExpenses, projects]);

  const fundDistribution = useMemo(() => {
    const map = new Map<string, { label: string; amount: number; count: number }>();
    yearExpenses
      .filter((expense) => expense.status === 'approved')
      .forEach((expense) => {
        const key = expense.fund_ref_id || expense.fund_id || 'unassigned';
        const label = fundLabelFor(expense);
        const current = map.get(key) || { label, amount: 0, count: 0 };
        current.amount += expense.amount || 0;
        current.count += 1;
        map.set(key, current);
      });
    const total = Array.from(map.values()).reduce((sum, item) => sum + item.amount, 0);
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        percentage: total > 0 ? Math.round((item.amount / total) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearExpenses, funds, categories]);

  const projectSummaries = useMemo(
    () =>
      projects
        .map((project) => {
          const projectExpenses = yearExpenses.filter(
            (expense) => expense.project_id === project.id && expense.status === 'approved'
          );
          return {
            project,
            expenseTotal: projectExpenses.reduce((sum, expense) => sum + (expense.amount || 0), 0),
            expenseCount: projectExpenses.length,
            campaignCount: campaigns.filter((campaign) => campaign.project_id === project.id).length,
          };
        })
        .sort((a, b) => b.expenseTotal - a.expenseTotal),
    [projects, yearExpenses, campaigns]
  );

  const suggestedExpenseNumber = useMemo(() => {
    const max = expenses.reduce((highest, expense) => {
      const match = expense.expense_number?.match(/EXP-(\d+)/i);
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0);
    return `EXP-${String(max + 1).padStart(3, '0')}`;
  }, [expenses]);

  const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / ITEMS_PER_PAGE));
  const page = Math.min(currentPage, totalPages);
  const paginatedExpenses = filteredExpenses.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const allPageSelected =
    paginatedExpenses.length > 0 &&
    paginatedExpenses.every((expense) => selectedExpenseIds.includes(expense.id));

  const selectedExpenses = expenses.filter((expense) => selectedExpenseIds.includes(expense.id));
  const bulkHasApproved = selectedExpenses.some((expense) => expense.status === 'approved');

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedMethod('all');
    setSelectedStatus('all');
    setSelectedFund('all');
    setSelectedProject('all');
    setFromDate('');
    setToDate('');
    setCurrentPage(1);
  };

  const usageForCategory = (category: ExpenseCategory): number =>
    expenses.filter(
      (expense) => expense.category_id === category.id || expense.category_name === category.name
    ).length;

  const usageForFund = (fund: Fund): number =>
    expenses.filter(
      (expense) =>
        expense.fund_ref_id === fund.id ||
        expense.fund_id === fund.id ||
        expense.fund_id === slugifyFund(fund.name)
    ).length + projects.filter((project) => project.fund_id === fund.id).length;

  const usageForProject = (project: Project): number =>
    expenses.filter((expense) => expense.project_id === project.id).length +
    campaigns.filter((campaign) => campaign.project_id === project.id).length;

  const handleQuickAddCategory = async (name: string, color: string): Promise<ExpenseCategory | null> => {
    const key = name.trim().toLowerCase();
    if (
      categories.some(
        (category) => category.name.trim().toLowerCase() === key && category.is_active
      )
    ) {
      showToast('error', `Category “${name.trim()}” already exists.`);
      return null;
    }
    try {
      const created = await db.expenseCategories.create({
        name: name.trim(),
        description: null,
        color,
        is_active: true,
      });
      setCategories((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      );
      showToast('success', `Category “${created.name}” added`);
      return created;
    } catch (error) {
      showToast(
        'error',
        error instanceof Error ? `Unable to add category: ${error.message}` : 'Unable to add category.'
      );
      return null;
    }
  };

  const handleExpenseSaved = (message: string) => {
    showToast('success', message);
    setDetailExpense(null);
    loadData(false);
  };

  const handleApprove = async (expense: Expense) => {
    try {
      const now = new Date().toISOString();
      await db.expenses.update(expense.id, {
        status: 'approved',
        approved_by: adminName,
        approved_at: now,
      });
      await db.expenseAuditLogs.create({
        expense_id: expense.id,
        action: 'APPROVE',
        old_values: { status: expense.status },
        new_values: { status: 'approved', approved_by: adminName, approved_at: now },
        reason: 'Approved by administrator',
        performed_by: adminName,
      });
      showToast('success', `Expense ${expense.expense_number} approved`);
      setDetailExpense(null);
      loadData(false);
    } catch {
      showToast('error', 'Unable to approve this expense.');
    }
  };

  const openVoidOrDelete = (expense: Expense) => {
    if (expense.status === 'approved') {
      setVoidReason('');
      setVoidingExpense(expense);
    } else {
      setDeleteExpense(expense);
    }
  };

  const handleConfirmVoid = async () => {
    if (!voidingExpense) return;
    if (!voidReason.trim()) {
      showToast('error', 'Enter a justification before voiding an approved expense.');
      return;
    }
    try {
      const now = new Date().toISOString();
      await db.expenses.update(voidingExpense.id, {
        status: 'voided',
        voided_by: adminName,
        voided_at: now,
        void_reason: voidReason.trim(),
      });
      await db.expenseAuditLogs.create({
        expense_id: voidingExpense.id,
        action: 'VOID',
        old_values: { status: voidingExpense.status },
        new_values: { status: 'voided', voided_by: adminName, voided_at: now, void_reason: voidReason.trim() },
        reason: voidReason.trim(),
        performed_by: adminName,
      });
      showToast('success', `Expense ${voidingExpense.expense_number} voided`);
      setVoidingExpense(null);
      setDetailExpense(null);
      loadData(false);
    } catch {
      showToast('error', 'Unable to void this expense.');
    }
  };

  const handleConfirmDeleteExpense = async () => {
    if (!deleteExpense) return;
    try {
      await db.expenseAuditLogs.create({
        expense_id: deleteExpense.id,
        action: 'DELETE',
        old_values: deleteExpense,
        new_values: null,
        reason: 'Unapproved expense deleted',
        performed_by: adminName,
      });
      await db.expenses.delete(deleteExpense.id);
      showToast('success', `Expense ${deleteExpense.expense_number} deleted`);
      setDeleteExpense(null);
      setDetailExpense(null);
      loadData(false);
    } catch {
      showToast('error', 'Unable to delete this expense.');
    }
  };

  const toggleExpense = (id: string) => {
    setSelectedExpenseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const togglePage = () => {
    if (allPageSelected) {
      const pageIds = new Set(paginatedExpenses.map((expense) => expense.id));
      setSelectedExpenseIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      setSelectedExpenseIds((prev) => Array.from(new Set([...prev, ...paginatedExpenses.map((expense) => expense.id)])));
    }
  };

  const handleBulkApply = async () => {
    if (selectedExpenses.length === 0) return;
    if (bulkAction === 'remove') {
      if (bulkHasApproved && !bulkReason.trim()) {
        showToast('error', 'A justification is required to void approved expenses.');
        return;
      }
    } else if (bulkHasApproved && !bulkReason.trim()) {
      showToast('error', 'Approved expenses require a justification for any bulk change.');
      return;
    }
    if (bulkAction === 'project' && !bulkProjectId) {
      showToast('error', 'Choose the project to assign.');
      return;
    }
    if (bulkAction === 'fund' && !bulkFundId) {
      showToast('error', 'Choose the fund to assign.');
      return;
    }

    const reason = bulkReason.trim() || 'Bulk classification update';
    try {
      const now = new Date().toISOString();
      const targetFund = funds.find((fund) => fund.id === bulkFundId);
      for (const expense of selectedExpenses) {
        if (bulkAction === 'remove') {
          if (expense.status === 'approved') {
            await db.expenses.update(expense.id, {
              status: 'voided',
              voided_by: adminName,
              voided_at: now,
              void_reason: reason,
            });
            await db.expenseAuditLogs.create({
              expense_id: expense.id,
              action: 'VOID',
              old_values: { status: expense.status },
              new_values: { status: 'voided', void_reason: reason },
              reason,
              performed_by: adminName,
            });
          } else {
            await db.expenseAuditLogs.create({
              expense_id: expense.id,
              action: 'DELETE',
              old_values: expense,
              new_values: null,
              reason: 'Bulk delete of unapproved expense',
              performed_by: adminName,
            });
            await db.expenses.delete(expense.id);
          }
          continue;
        }

        const updates: Partial<Expense> =
          bulkAction === 'project'
            ? {
                project_id: bulkProjectId,
                campaign_id:
                  expense.campaign_id &&
                  campaignById.get(expense.campaign_id)?.project_id &&
                  campaignById.get(expense.campaign_id)?.project_id !== bulkProjectId
                    ? null
                    : expense.campaign_id,
                updated_by: adminName,
              }
            : {
                fund_ref_id: bulkFundId,
                fund_id: slugifyFund(targetFund?.name || bulkFundId),
                updated_by: adminName,
              };
        await db.expenses.update(expense.id, updates);
        await db.expenseAuditLogs.create({
          expense_id: expense.id,
          action: 'UPDATE',
          old_values: {
            project_id: expense.project_id,
            campaign_id: expense.campaign_id,
            fund_ref_id: expense.fund_ref_id,
            fund_id: expense.fund_id,
          },
          new_values: updates,
          reason,
          performed_by: adminName,
        });
      }
      showToast('success', `${selectedExpenses.length} expense record(s) updated`);
      setBulkOpen(false);
      setSelectedExpenseIds([]);
      setBulkReason('');
      loadData(false);
    } catch {
      showToast('error', 'Bulk update failed. No partial changes were intentionally applied.');
    }
  };

  const handleMasterDelete = async () => {
    if (!masterDelete) return;
    try {
      if (masterDelete.kind === 'category') {
        await db.expenseCategories.delete(masterDelete.id);
      } else if (masterDelete.kind === 'fund') {
        await db.funds.delete(masterDelete.id);
      } else {
        await db.projects.delete(masterDelete.id);
      }
      showToast('success', `${masterDelete.name} deleted`);
      setMasterDelete(null);
      loadData(false);
    } catch {
      showToast('error', `Unable to delete ${masterDelete.name}.`);
    }
  };

  const handleExportCsv = () => {
    if (filteredExpenses.length === 0) {
      showToast('error', 'There are no expenses to export for the current filters.');
      return;
    }
    const cell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Expense No',
      'Date',
      'Category',
      'Description',
      'Paid To',
      'Amount (INR)',
      'Payment Method',
      'Fund',
      'Project',
      'Campaign',
      'Status',
      'Reference',
      'Approved By',
    ];
    const rows = filteredExpenses.map((expense) => [
      expense.expense_number,
      expense.expense_date,
      categoryNameFor(expense),
      expense.description,
      expense.paid_to,
      expense.amount,
      methodLabel(expense.payment_method),
      fundLabelFor(expense),
      projectNameFor(expense.project_id),
      campaignNameFor(expense.campaign_id),
      expense.status,
      expense.reference_number || '',
      expense.approved_by || '',
    ]);
    const csv =
      '\ufeff' +
      [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mahall-expenses-${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    showToast('success', 'Expense ledger exported to CSV');
  };

  const handlePrintPdf = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast('error', 'Allow popups to generate the expense statement.');
      return;
    }
    const approved = filteredExpenses.filter((expense) => expense.status === 'approved');
    const total = approved.reduce((sum, expense) => sum + (expense.amount || 0), 0);
    const byCategory = new Map<string, number>();
    approved.forEach((expense) => {
      const categoryLabel = categoryNameFor(expense);
      byCategory.set(categoryLabel, (byCategory.get(categoryLabel) || 0) + expense.amount);
    });
    const categoryRows = Array.from(byCategory.entries())
      .sort((a, b) => b[1] - a[1])
      .map(
        ([category, amount]) => `<tr><td>${escapeHtml(category)}</td><td class="num">${money(amount)}</td><td class="num">${
          total > 0 ? Math.round((amount / total) * 100) : 0
        }%</td></tr>`
      )
      .join('');
    const detailRows = filteredExpenses
      .map(
        (expense) => `<tr class="${expense.status === 'voided' ? 'voided' : ''}">
          <td>${escapeHtml(expense.expense_number)}</td>
          <td>${escapeHtml(expense.expense_date)}</td>
          <td>${escapeHtml(categoryNameFor(expense))}</td>
          <td>${escapeHtml(expense.description)}</td>
          <td>${escapeHtml(expense.paid_to)}</td>
          <td>${escapeHtml(fundLabelFor(expense))}</td>
          <td>${escapeHtml(projectNameFor(expense.project_id))}</td>
          <td class="num">${money(expense.amount)}</td>
          <td>${escapeHtml(expense.status)}</td>
        </tr>`
      )
      .join('');

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" />
<title>Mahall Expense Statement ${targetYear || 'All years'}</title>
<style>
  @font-face { font-family: 'NotoSansMalayalam'; src: url('${window.location.origin}/fonts/NotoSansMalayalam-Regular.woff2') format('woff2'); }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, 'NotoSansMalayalam', sans-serif; margin: 0; padding: 24px; color: #0f172a; font-size: 11.5px; }
  h1, h2, h3, p { margin: 0; }
  .header { border-bottom: 2px solid #00966b; padding-bottom: 12px; display: flex; justify-content: space-between; gap: 20px; }
  .header h1 { font-size: 16px; text-transform: uppercase; letter-spacing: .04em; }
  .header p { color: #64748b; font-size: 10.5px; margin-top: 4px; }
  .meta { display: flex; flex-wrap: wrap; gap: 18px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin: 14px 0 18px; color: #475569; }
  .meta strong { color: #0f172a; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .05em; margin: 18px 0 8px; border-left: 3px solid #00966b; padding-left: 8px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #f1f5f9; color: #475569; font-size: 9.5px; text-transform: uppercase; text-align: left; padding: 6px 7px; border-bottom: 1.5px solid #cbd5e1; }
  td { padding: 5.5px 7px; border-bottom: 1px solid #eef2f7; vertical-align: top; }
  td.num { text-align: right; white-space: nowrap; }
  tr.voided td { color: #94a3b8; text-decoration: line-through; }
  .footer { margin-top: 20px; display: flex; justify-content: space-between; color: #64748b; font-size: 9.5px; border-top: 1px solid #e2e8f0; padding-top: 8px; }
  @page { size: A4 landscape; margin: 10mm; }
  @media print { body { padding: 0; } }
</style></head><body>
  <div class="header">
    <div><h1>Mahall Expenses &amp; Disbursement Statement</h1><p>Official committee accounting record</p></div>
    <div><p>Period: <strong>${escapeHtml(targetYear ? String(targetYear) : 'All years')}</strong></p><p>Generated: ${escapeHtml(new Date().toLocaleString('en-IN'))}</p></div>
  </div>
  <div class="meta">
    <span>Approved total: <strong>${money(total)}</strong></span>
    <span>Approved transactions: <strong>${approved.length}</strong></span>
    <span>All filtered rows: <strong>${filteredExpenses.length}</strong></span>
    <span>Generated by: <strong>${escapeHtml(adminName)}</strong></span>
  </div>
  <h2>Category Breakdown (Approved)</h2>
  <table><thead><tr><th>Category</th><th class="num">Amount</th><th class="num">Share</th></tr></thead><tbody>${categoryRows || '<tr><td colspan="3">No approved expenses in this view.</td></tr>'}</tbody></table>
  <h2>Detailed Expense Ledger</h2>
  <table><thead><tr><th>No</th><th>Date</th><th>Category</th><th>Description</th><th>Paid To</th><th>Fund</th><th>Project</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>${detailRows || '<tr><td colspan="9">No records.</td></tr>'}</tbody></table>
  <div class="footer"><span>VM One – Mahall Management Portal</span><span>Voided expenses are excluded from all totals.</span></div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };</script>
</body></html>`;
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  };

  const masterCategories = useMemo(() => {
    const query = masterSearch.trim().toLowerCase();
    return categories
      .filter(
        (category) =>
          !query ||
          category.name.toLowerCase().includes(query) ||
          (category.description || '').toLowerCase().includes(query)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [categories, masterSearch]);

  const selectedCategories = categories.filter((category) =>
    selectedCategoryIds.includes(category.id)
  );
  const bulkDeletableCategories = selectedCategories.filter(
    (category) => usageForCategory(category) === 0
  );
  const bulkBlockedCategories = selectedCategories.filter(
    (category) => usageForCategory(category) > 0
  );

  // Never let a selection survive a filter or tab change: hidden rows must not be
  // deleted without the administrator seeing them.
  useEffect(() => {
    setSelectedCategoryIds([]);
  }, [activeTab, masterSearch]);

  const masterFunds = useMemo(() => {
    const query = masterSearch.trim().toLowerCase();
    return funds
      .filter(
        (fund) =>
          !query ||
          fund.name.toLowerCase().includes(query) ||
          (fund.description || '').toLowerCase().includes(query)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [funds, masterSearch]);

  const masterProjects = useMemo(() => {
    const query = masterSearch.trim().toLowerCase();
    return projects
      .filter(
        (project) =>
          !query ||
          project.name.toLowerCase().includes(query) ||
          (project.description || '').toLowerCase().includes(query)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [projects, masterSearch]);

  const toggleCategorySelection = (id: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkCategoryDelete = async () => {
    if (bulkDeletableCategories.length === 0) {
      setBulkCategoryDeleteOpen(false);
      return;
    }
    try {
      for (const category of bulkDeletableCategories) {
        await db.expenseCategories.delete(category.id);
      }
      const removed = new Set(bulkDeletableCategories.map((category) => category.id));
      setCategories((prev) => prev.filter((category) => !removed.has(category.id)));
      setSelectedCategoryIds((prev) => prev.filter((id) => !removed.has(id)));
      setBulkCategoryDeleteOpen(false);
      showToast(
        'success',
        `${removed.size} categor${removed.size === 1 ? 'y' : 'ies'} deleted`
      );
    } catch {
      showToast('error', 'Unable to delete the selected categories.');
    }
  };

  const handleToggleMaster = async (
    kind: MasterKind,
    id: string,
    isActive: boolean,
    name: string
  ) => {
    try {
      if (kind === 'category') {
        await db.expenseCategories.update(id, { is_active: !isActive });
      } else if (kind === 'fund') {
        await db.funds.update(id, { is_active: !isActive });
      }
      showToast('success', `${name} ${isActive ? 'deactivated' : 'activated'}`);
      loadData(false);
    } catch {
      showToast('error', `Unable to update ${name}.`);
    }
  };

  const handleToggleProjectStatus = async (project: Project) => {
    const nextStatus: Project['status'] = project.status === 'active' ? 'closed' : 'active';
    try {
      await db.projects.update(project.id, { status: nextStatus });
      showToast(
        'success',
        `Project “${project.name}” ${nextStatus === 'active' ? 'reopened' : 'closed'}`
      );
      loadData(false);
    } catch {
      showToast('error', `Unable to update project “${project.name}”.`);
    }
  };

  const openMasterDelete = (kind: MasterKind, id: string, name: string, usage: number) => {
    if (usage > 0) {
      showToast(
        'error',
        `${name} is in use by ${usage} record(s). Deactivate it instead of deleting.`
      );
      return;
    }
    setMasterDelete({ kind, id, name, usage });
  };

  return (
    <div className="expenses-page-container animate-fade-in">
      {toast && (
        <div
          className={`toast-notification ${toast.type} animate-bounce-in`}
          style={{ position: 'fixed', top: 20, right: 20, zIndex: 100000 }}
          role="status"
        >
          {toast.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
        </div>
      )}

      <div className="page-header-actions">
        <div>
          <h3 className="font-xl font-weight-800 color-heading">Expenses</h3>
          <p className="page-subtitle font-sm color-subtle">
            Record, classify and audit every disbursement across funds and projects.
          </p>
        </div>

        <div className="header-cta-group">
          <YearFilter
            selectedYearId={selectedYearId}
            onChange={setSelectedYearId}
            years={years}
            showAllOption
            allOptionLabel="All Years"
          />
          <Link to="/admin/reports" className="btn btn-ghost font-xs flex-center gap-2xs">
            <BarChart3 size={15} />
            <span>Project Report</span>
          </Link>
          <button className="btn btn-ghost font-xs flex-center gap-2xs" onClick={handlePrintPdf}>
            <Printer size={15} />
            <span>Print</span>
          </button>
          <button className="btn btn-ghost font-xs flex-center gap-2xs" onClick={handleExportCsv}>
            <Download size={15} />
            <span>CSV</span>
          </button>
          <button
            className="btn btn-primary font-xs flex-center gap-2xs"
            onClick={() => setExpensePanel({ open: true, expense: null })}
          >
            <Plus size={16} />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      <div className="mobile-only-view-select margin-bottom-md">
        <label htmlFor="expense-mobile-tab" className="font-xs font-weight-700 color-subtle display-block margin-bottom-xs">
          Select view
        </label>
        <select
          id="expense-mobile-tab"
          className="form-control"
          value={activeTab}
          onChange={(e) => setActiveTab(e.target.value as Tab)}
        >
          <option value="overview">Overview</option>
          <option value="expenses">Expense Transactions ({filteredExpenses.length})</option>
          <option value="categories">Categories ({categories.length})</option>
          <option value="funds">Funds ({funds.length})</option>
          <option value="projects">Projects ({projects.length})</option>
        </select>
      </div>

      <div className="desktop-tab-pills-bar margin-bottom-lg">
        <button className={`tab-pill-btn ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}>
          <Layers size={16} /> Overview
        </button>
        <button className={`tab-pill-btn ${activeTab === 'expenses' ? 'active' : ''}`} onClick={() => setActiveTab('expenses')}>
          <TrendingDown size={16} /> Expense Transactions ({filteredExpenses.length})
        </button>
        <button className={`tab-pill-btn ${activeTab === 'categories' ? 'active' : ''}`} onClick={() => setActiveTab('categories')}>
          <Tag size={16} /> Categories ({categories.length})
        </button>
        <button className={`tab-pill-btn ${activeTab === 'funds' ? 'active' : ''}`} onClick={() => setActiveTab('funds')}>
          <Wallet size={16} /> Funds ({funds.length})
        </button>
        <button className={`tab-pill-btn ${activeTab === 'projects' ? 'active' : ''}`} onClick={() => setActiveTab('projects')}>
          <FolderKanban size={16} /> Projects ({projects.length})
        </button>
      </div>

      {activeTab === 'overview' && (
        <div className="animate-fade-in">
          <div className="stats-dashboard-grid">
            <div className="stat-metric-card glass-card shadow-sm padding-md">
              <div className="metric-icon-box emerald">
                <TrendingDown size={22} />
              </div>
              <div className="metric-info">
                <span className="metric-label font-2xs text-uppercase color-subtle font-weight-700 display-block margin-bottom-3xs">
                  Approved expenses
                </span>
                <h3 className="metric-value font-xl font-weight-800 text-success margin-none">
                  {moneyInt(metrics.approvedTotal)}
                </h3>
                <span className="metric-sub font-3xs color-subtle display-block margin-top-3xs">
                  {metrics.approvedCount} transactions {targetYear ? `in ${targetYear}` : 'all time'}
                </span>
              </div>
            </div>

            <div className="stat-metric-card glass-card shadow-sm padding-md">
              <div className="metric-icon-box primary">
                <CreditCard size={22} />
              </div>
              <div className="metric-info">
                <span className="metric-label font-2xs text-uppercase color-subtle font-weight-700 display-block margin-bottom-3xs">
                  This month
                </span>
                <h3 className="metric-value font-xl font-weight-800 color-heading margin-none">
                  {moneyInt(metrics.thisMonth)}
                </h3>
                <span className="metric-sub font-3xs color-subtle display-block margin-top-3xs">
                  Approved disbursements this month
                </span>
              </div>
            </div>

            <div className="stat-metric-card glass-card shadow-sm padding-md">
              <div className="metric-icon-box amber">
                <Clock size={22} />
              </div>
              <div className="metric-info">
                <span className="metric-label font-2xs text-uppercase color-subtle font-weight-700 display-block margin-bottom-3xs">
                  Pending approval
                </span>
                <h3 className="metric-value font-xl font-weight-800 text-warning margin-none">
                  {moneyInt(metrics.pendingTotal)}
                </h3>
                <span className="metric-sub font-3xs color-subtle display-block margin-top-3xs">
                  {metrics.pendingCount} expenses awaiting review
                </span>
              </div>
            </div>

            <div className="stat-metric-card glass-card shadow-sm padding-md">
              <div className="metric-icon-box purple">
                <FolderKanban size={22} />
              </div>
              <div className="metric-info">
                <span className="metric-label font-2xs text-uppercase color-subtle font-weight-700 display-block margin-bottom-3xs">
                  Active projects
                </span>
                <h3 className="metric-value font-xl font-weight-800 color-heading margin-none">
                  {metrics.activeProjects}
                </h3>
                <span className="metric-sub font-3xs color-subtle display-block margin-top-3xs">
                  {funds.length} funds · {categories.length} categories
                </span>
              </div>
            </div>
          </div>

          {metrics.unassignedCount > 0 && (
            <div className="form-alert warning margin-bottom-lg">
              <AlertCircle size={16} />
              <span>
                <strong>{metrics.unassignedCount} approved expense(s)</strong> totalling{' '}
                {money(metrics.unassignedTotal)} are not linked to any project, so they are excluded from
                project reports.
              </span>
              <button
                type="button"
                className="pill-btn-ghost"
                onClick={() => {
                  setActiveTab('expenses');
                  setSelectedProject('unassigned');
                  setSelectedStatus('approved');
                }}
              >
                Review now
              </button>
            </div>
          )}

          <div className="grid-layout cols-2 gap-lg margin-bottom-lg">
            <div className="glass-card padding-lg">
              <div className="flex-between margin-bottom-md border-bottom padding-bottom-xs">
                <h4 className="font-md font-weight-700 color-heading flex-center gap-xs">
                  <PieChart size={18} className="text-success" /> Spending by fund
                </h4>
                <span className="font-xs color-subtle font-weight-600">
                  {targetYear ? `Year ${targetYear}` : 'All time'}
                </span>
              </div>

              {fundDistribution.length === 0 ? (
                <div className="padding-lg text-center color-subtle font-sm">
                  No approved expenses recorded for this period yet.
                </div>
              ) : (
                <div className="category-progress-list">
                  {fundDistribution.slice(0, 8).map((item) => (
                    <div key={item.label} className="margin-bottom-md">
                      <div className="flex-between font-xs margin-bottom-2xs">
                        <span className="font-weight-600 color-heading flex-center gap-2xs">
                          {item.label} <span className="badge badge-subtle font-3xs">{item.count}</span>
                        </span>
                        <span className="font-weight-700 text-success flex-center gap-2xs">
                          {moneyInt(item.amount)} <span className="badge badge-success font-3xs">{item.percentage}%</span>
                        </span>
                      </div>
                      <div className="progress-bar-bg" style={{ height: 10, background: '#f1f5f9', borderRadius: 6, overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${item.percentage}%`,
                            background: 'linear-gradient(90deg, #00966b 0%, #34d399 100%)',
                            borderRadius: 6,
                            transition: 'width 0.5s ease',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-card padding-lg">
              <div className="flex-between margin-bottom-md border-bottom padding-bottom-xs">
                <h4 className="font-md font-weight-700 color-heading flex-center gap-xs">
                  <FolderKanban size={18} className="text-success" /> Project portfolio
                </h4>
                <button className="btn btn-ghost btn-xs" onClick={() => setActiveTab('projects')}>
                  Manage <ChevronRight size={14} />
                </button>
              </div>

              {projectSummaries.length === 0 ? (
                <div className="padding-lg text-center color-subtle font-sm">
                  No projects yet. Create one to link campaigns, donations and expenses.
                </div>
              ) : (
                <div className="expense-project-summary-list">
                  {projectSummaries.slice(0, 5).map(({ project, expenseTotal, expenseCount, campaignCount }) => (
                    <div key={project.id} className="expense-project-summary-row">
                      <div>
                        <strong>{project.name}</strong>
                        <span className="sub">
                          {campaignCount} campaign{campaignCount === 1 ? '' : 's'} · {expenseCount} expense
                          {expenseCount === 1 ? '' : 's'}
                        </span>
                      </div>
                      <span className={`amount ${expenseTotal === 0 ? 'muted' : ''}`}>{moneyInt(expenseTotal)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="glass-card padding-lg">
            <div className="flex-between margin-bottom-md border-bottom padding-bottom-xs">
              <h4 className="font-md font-weight-700 color-heading flex-center gap-xs">
                <ShieldCheck size={18} className="text-success" /> Governance &amp; audit rules
              </h4>
              <Link to="/admin/reports" className="btn btn-ghost btn-xs flex-center gap-2xs">
                <BarChart3 size={14} /> Project Report
              </Link>
            </div>
            <div className="expense-governance-grid">
              <p>
                <CheckCircle size={16} className="text-success" />
                <span><strong>Only approved expenses</strong> reduce the cashbook and appear in project reports.</span>
              </p>
              <p>
                <CheckCircle size={16} className="text-success" />
                <span><strong>Edits to approved records</strong> require a written justification and are written to an immutable audit log.</span>
              </p>
              <p>
                <CheckCircle size={16} className="text-success" />
                <span><strong>Approved records are voided, never deleted,</strong> so historic accounting can always be reconstructed.</span>
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'expenses' && (
        <div className="animate-fade-in">
          <div className="glass-card padding-md margin-bottom-lg">
            <div className="expense-filter-grid">
              <div className="search-input-wrapper">
                <Search className="search-icon" size={18} />
                <input
                  type="text"
                  className="search-input"
                  placeholder="Search expense no., vendor, description, project..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>

              <select
                className="styled-select-input"
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setCurrentPage(1);
                }}
              >
                <option value="all">All categories</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>

              <select
                className="styled-select-input"
                value={selectedMethod}
                onChange={(e) => {
                  setSelectedMethod(e.target.value);
                  setCurrentPage(1);
                }}
              >
                <option value="all">All methods</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="other">Other</option>
              </select>

              <select
                className="styled-select-input"
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value);
                  setCurrentPage(1);
                }}
              >
                <option value="all">All statuses</option>
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
                <option value="voided">Voided</option>
              </select>

              <button className="btn btn-ghost btn-xs text-danger flex-center gap-2xs" onClick={clearFilters}>
                <X size={14} /> Clear
              </button>
            </div>

            <div className="expense-filter-grid secondary margin-top-sm">
              <label className="expense-inline-field">
                <span>From</span>
                <input
                  type="date"
                  className="styled-date-input"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </label>
              <label className="expense-inline-field">
                <span>To</span>
                <input
                  type="date"
                  className="styled-date-input"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </label>
              <label className="expense-inline-field">
                <span>Fund</span>
                <select
                  className="styled-select-input"
                  value={selectedFund}
                  onChange={(e) => {
                    setSelectedFund(e.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All funds</option>
                  {funds.map((fund) => (
                    <option key={fund.id} value={fund.id}>
                      {fund.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="expense-inline-field">
                <span>Project</span>
                <select
                  className="styled-select-input"
                  value={selectedProject}
                  onChange={(e) => {
                    setSelectedProject(e.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All projects</option>
                  <option value="unassigned">Unassigned</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {selectedExpenseIds.length > 0 && (
            <div className="bulk-actions-toolbar glass-card padding-sm margin-bottom-md animate-bounce-in flex-between">
              <div className="flex-center gap-xs font-xs font-weight-700 text-success">
                <CheckCircle size={16} />
                <span>{selectedExpenseIds.length} expense record(s) selected</span>
              </div>
              <div className="flex-center gap-xs flex-wrap">
                <button className="btn btn-ghost btn-xs" onClick={() => setSelectedExpenseIds([])}>
                  Deselect all
                </button>
                <button
                  className="btn btn-primary btn-xs flex-center gap-2xs"
                  onClick={() => {
                    setBulkAction('project');
                    setBulkProjectId(projects[0]?.id || '');
                    setBulkFundId(funds[0]?.id || '');
                    setBulkReason('');
                    setBulkOpen(true);
                  }}
                >
                  <FolderKanban size={14} /> Bulk assign / void
                </button>
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="glass-card padding-xl text-center">
              <RefreshCw size={28} className="animate-spin text-success margin-bottom-sm" />
              <p className="color-subtle">Loading expense records…</p>
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="glass-card padding-xl text-center">
              <TrendingDown size={44} className="color-subtle margin-bottom-sm opacity-40" />
              <h3 className="font-lg font-weight-600 color-heading">No expenses found</h3>
              <p className="color-subtle font-sm margin-top-xs">
                No records match the current filters. Clear the filters or record a new expense.
              </p>
              <div className="flex-center gap-sm margin-top-md justify-center">
                <button className="btn btn-ghost" onClick={clearFilters}>Clear filters</button>
                <button className="btn btn-primary" onClick={() => setExpensePanel({ open: true, expense: null })}>
                  <Plus size={15} /> Add expense
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="table-responsive glass-card margin-bottom-md expense-ledger-table-wrap">
                <table className="custom-table expense-ledger-table">
                  <thead>
                    <tr>
                      <th style={{ width: 40, textAlign: 'center' }}>
                        <input type="checkbox" checked={allPageSelected} onChange={togglePage} aria-label="Select page" />
                      </th>
                      <th>Expense / paid to</th>
                      <th>Category / fund</th>
                      <th>Description</th>
                      <th>Project</th>
                      <th>Amount</th>
                      <th>Method &amp; date</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedExpenses.map((expense) => {
                      const voided = expense.status === 'voided';
                      const statusClass =
                        expense.status === 'approved'
                          ? 'badge-success'
                          : expense.status === 'pending'
                          ? 'badge-warning'
                          : expense.status === 'rejected'
                          ? 'badge-danger'
                          : 'badge-subtle';
                      return (
                        <tr
                          key={expense.id}
                          className={`cursor-pointer ${voided ? 'expense-row-voided' : 'hover-bg-subtle'}`}
                          onClick={() => setDetailExpense(expense)}
                        >
                          <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selectedExpenseIds.includes(expense.id)}
                              onChange={() => toggleExpense(expense.id)}
                              aria-label={`Select ${expense.expense_number}`}
                            />
                          </td>
                          <td>
                            <div className="expense-ledger-primary">
                              <strong>{expense.paid_to}</strong>
                              <span className="expense-number-chip">{expense.expense_number}</span>
                            </div>
                          </td>
                          <td>
                            <div className="expense-ledger-category">
                              <span
                                className="expense-category-badge"
                                style={{
                                  background: `${categoryColorFor(expense)}18`,
                                  color: categoryColorFor(expense),
                                  borderColor: `${categoryColorFor(expense)}33`,
                                }}
                              >
                                {categoryNameFor(expense)}
                              </span>
                              <span className="expense-ledger-sub">{fundLabelFor(expense)}</span>
                            </div>
                          </td>
                          <td>
                            <div className="expense-ledger-description" title={expense.description}>
                              {expense.description}
                            </div>
                          </td>
                          <td>
                            <div className="expense-ledger-category">
                              <span className="font-xs font-weight-600 color-heading">
                                {projectNameFor(expense.project_id)}
                              </span>
                              {expense.campaign_id && (
                                <span className="expense-ledger-sub">{campaignNameFor(expense.campaign_id)}</span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className="expense-ledger-amount">{money(expense.amount)}</span>
                          </td>
                          <td>
                            <div className="expense-ledger-category">
                              <span className="font-2xs font-weight-700 text-uppercase color-heading">
                                {methodLabel(expense.payment_method)}
                              </span>
                              <span className="expense-ledger-sub">{expense.expense_date}</span>
                            </div>
                          </td>
                          <td>
                            <span className={`badge ${statusClass}`}>{expense.status}</span>
                          </td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <div className="action-buttons-group">
                              <button
                                className="action-icon-btn primary"
                                title="View details"
                                onClick={() => setDetailExpense(expense)}
                              >
                                <Eye size={15} />
                              </button>
                              {expense.status === 'pending' && (
                                <button
                                  className="action-icon-btn success"
                                  title="Approve expense"
                                  onClick={() => handleApprove(expense)}
                                >
                                  <CheckCircle size={15} />
                                </button>
                              )}
                              {!voided && expense.status !== 'rejected' && (
                                <button
                                  className="action-icon-btn primary"
                                  title="Edit expense"
                                  onClick={() => setExpensePanel({ open: true, expense })}
                                >
                                  <Edit2 size={15} />
                                </button>
                              )}
                              {!voided && (
                                <button
                                  className="action-icon-btn danger"
                                  title={expense.status === 'approved' ? 'Void expense' : 'Delete expense'}
                                  onClick={() => openVoidOrDelete(expense)}
                                >
                                  {expense.status === 'approved' ? <Ban size={15} /> : <Trash2 size={15} />}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="expense-mobile-list">
                {paginatedExpenses.map((expense) => (
                  <button
                    type="button"
                    key={expense.id}
                    className={`expense-mobile-card ${expense.status === 'voided' ? 'voided' : ''}`}
                    onClick={() => setDetailExpense(expense)}
                  >
                    <div className="flex-between gap-sm">
                      <strong>{expense.paid_to}</strong>
                      <span className={`badge ${
                        expense.status === 'approved'
                          ? 'badge-success'
                          : expense.status === 'pending'
                          ? 'badge-warning'
                          : expense.status === 'rejected'
                          ? 'badge-danger'
                          : 'badge-subtle'
                      }`}>
                        {expense.status}
                      </span>
                    </div>
                    <span className="expense-mobile-desc">{expense.description}</span>
                    <div className="expense-mobile-meta">
                      <span>{expense.expense_number}</span>
                      <span>{expense.expense_date}</span>
                      <span>{projectNameFor(expense.project_id)}</span>
                    </div>
                    <div className="flex-between margin-top-xs">
                      <span className="expense-category-badge" style={{ background: `${categoryColorFor(expense)}18`, color: categoryColorFor(expense) }}>
                        {categoryNameFor(expense)}
                      </span>
                      <strong className="expense-ledger-amount">{money(expense.amount)}</strong>
                    </div>
                  </button>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex-between margin-top-md font-sm color-subtle flex-wrap gap-sm">
                  <span>
                    Showing {(page - 1) * ITEMS_PER_PAGE + 1}–{Math.min(page * ITEMS_PER_PAGE, filteredExpenses.length)} of{' '}
                    {filteredExpenses.length}
                  </span>
                  <div className="flex-center gap-xs">
                    <button className="btn btn-ghost btn-xs" disabled={page === 1} onClick={() => setCurrentPage(page - 1)}>
                      Previous
                    </button>
                    <span className="font-xs font-weight-700">Page {page} of {totalPages}</span>
                    <button className="btn btn-ghost btn-xs" disabled={page === totalPages} onClick={() => setCurrentPage(page + 1)}>
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'categories' && (
        <div className="animate-fade-in">
          <div className="glass-card padding-md margin-bottom-lg">
            <div className="flex-between flex-wrap gap-md">
              <div className="search-input-wrapper flex-grow" style={{ minWidth: 260 }}>
                <Search className="search-icon" size={18} />
                <input
                  type="text"
                  className="search-input"
                  placeholder="Search category name or description..."
                  value={masterSearch}
                  onChange={(e) => setMasterSearch(e.target.value)}
                />
              </div>
              <div className="flex-center gap-sm flex-wrap">
                <label className="flex-center gap-xs font-xs font-weight-600 color-subtle" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={
                      masterCategories.length > 0 &&
                      masterCategories.every((category) => selectedCategoryIds.includes(category.id))
                    }
                    onChange={() => {
                      const allSelected =
                        masterCategories.length > 0 &&
                        masterCategories.every((category) => selectedCategoryIds.includes(category.id));
                      setSelectedCategoryIds(allSelected ? [] : masterCategories.map((category) => category.id));
                    }}
                  />
                  Select all
                </label>
                <button
                  className="btn btn-primary font-xs flex-center gap-2xs"
                  onClick={() => setCategoryPanel({ open: true, category: null })}
                >
                  <Plus size={16} /> Add Category
                </button>
              </div>
            </div>
          </div>

          {selectedCategoryIds.length > 0 && (
            <div className="bulk-actions-toolbar glass-card padding-sm margin-bottom-md animate-bounce-in flex-between">
              <div className="flex-center gap-xs font-xs font-weight-700 text-success">
                <CheckCircle size={16} />
                <span>
                  {selectedCategoryIds.length} categor
                  {selectedCategoryIds.length === 1 ? 'y' : 'ies'} selected
                  {bulkBlockedCategories.length > 0
                    ? ` · ${bulkBlockedCategories.length} in use will be skipped`
                    : ''}
                </span>
              </div>
              <div className="flex-center gap-xs flex-wrap">
                <button className="btn btn-ghost btn-xs" onClick={() => setSelectedCategoryIds([])}>
                  Deselect all
                </button>
                <button
                  className="btn btn-primary btn-xs flex-center gap-2xs danger"
                  onClick={() => setBulkCategoryDeleteOpen(true)}
                >
                  <Trash2 size={14} /> Delete selected
                </button>
              </div>
            </div>
          )}

          {masterCategories.length === 0 ? (
            <div className="glass-card padding-xl text-center">
              <Tag size={40} className="color-subtle opacity-40 margin-bottom-sm" />
              <h3 className="font-lg font-weight-600 color-heading">No categories found</h3>
              <p className="color-subtle font-sm margin-top-xs">
                Categories classify every disbursement and drive the spending breakdown.
              </p>
              <button
                className="btn btn-primary margin-top-md"
                onClick={() => setCategoryPanel({ open: true, category: null })}
              >
                <Plus size={15} /> Add your first category
              </button>
            </div>
          ) : (
            <div className="master-card-grid">
              {masterCategories.map((category) => {
                const approvedExpenses = expenses.filter(
                  (expense) =>
                    expense.status === 'approved' &&
                    (expense.category_id === category.id || expense.category_name === category.name)
                );
                const approvedTotal = approvedExpenses.reduce(
                  (sum, expense) => sum + (expense.amount || 0),
                  0
                );
                const usage = usageForCategory(category);
                return (
                  <div
                    key={category.id}
                    className={`master-card glass-card ${selectedCategoryIds.includes(category.id) ? 'is-selected' : ''}`}
                  >
                    <div className="master-card-head">
                      <input
                        type="checkbox"
                        className="master-card-check"
                        checked={selectedCategoryIds.includes(category.id)}
                        onChange={() => toggleCategorySelection(category.id)}
                        aria-label={`Select ${category.name}`}
                      />
                      <span
                        className="master-color-dot"
                        style={{ background: category.color || fallbackCategoryColor(category.name) }}
                      />
                      <div className="master-card-title">
                        <strong>{category.name}</strong>
                        <span className={`badge ${category.is_active ? 'badge-success' : 'badge-subtle'}`}>
                          {category.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                    <p className="master-card-desc">
                      {category.description || 'No description provided.'}
                    </p>
                    <div className="master-stat-row">
                      <div>
                        <span className="label">Approved spend</span>
                        <strong className="text-success">{moneyInt(approvedTotal)}</strong>
                      </div>
                      <div>
                        <span className="label">Records</span>
                        <strong>{usage}</strong>
                      </div>
                    </div>
                    <div className="master-card-actions">
                      <button
                        className="pill-btn-ghost"
                        onClick={() => setCategoryPanel({ open: true, category })}
                      >
                        <Edit2 size={14} /> Edit
                      </button>
                      <button
                        className="pill-btn-ghost"
                        onClick={() => handleToggleMaster('category', category.id, category.is_active, category.name)}
                      >
                        {category.is_active ? <Ban size={14} /> : <CheckCircle size={14} />}
                        {category.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        className="pill-btn-ghost danger"
                        title={usage > 0 ? 'In use — deactivate instead' : 'Delete category'}
                        onClick={() => openMasterDelete('category', category.id, category.name, usage)}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'funds' && (
        <div className="animate-fade-in">
          <div className="glass-card padding-md margin-bottom-lg">
            <div className="flex-between flex-wrap gap-md">
              <div className="search-input-wrapper flex-grow" style={{ minWidth: 260 }}>
                <Search className="search-icon" size={18} />
                <input
                  type="text"
                  className="search-input"
                  placeholder="Search fund name or description..."
                  value={masterSearch}
                  onChange={(e) => setMasterSearch(e.target.value)}
                />
              </div>
              <button
                className="btn btn-primary font-xs flex-center gap-2xs"
                onClick={() => setFundPanel({ open: true, fund: null })}
              >
                <Plus size={16} /> Add Fund
              </button>
            </div>
          </div>

          {masterFunds.length === 0 ? (
            <div className="glass-card padding-xl text-center">
              <Wallet size={40} className="color-subtle opacity-40 margin-bottom-sm" />
              <h3 className="font-lg font-weight-600 color-heading">No funds found</h3>
              <p className="color-subtle font-sm margin-top-xs">
                Funds group money by purpose and restriction, and every expense is paid from one.
              </p>
              <button
                className="btn btn-primary margin-top-md"
                onClick={() => setFundPanel({ open: true, fund: null })}
              >
                <Plus size={15} /> Add your first fund
              </button>
            </div>
          ) : (
            <div className="master-card-grid">
              {masterFunds.map((fund) => {
                const fundExpenses = expenses.filter(
                  (expense) =>
                    expense.status === 'approved' &&
                    (expense.fund_ref_id === fund.id ||
                      expense.fund_id === fund.id ||
                      expense.fund_id === slugifyFund(fund.name))
                );
                const approvedTotal = fundExpenses.reduce(
                  (sum, expense) => sum + (expense.amount || 0),
                  0
                );
                const linkedProjects = projects.filter((project) => project.fund_id === fund.id);
                const usage = usageForFund(fund);
                return (
                  <div key={fund.id} className="master-card glass-card">
                    <div className="master-card-head">
                      <span className="master-icon-dot">
                        <Wallet size={16} />
                      </span>
                      <div className="master-card-title">
                        <strong>{fund.name}</strong>
                        <span className={`badge ${fund.is_active ? 'badge-success' : 'badge-subtle'}`}>
                          {fund.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                    <p className="master-card-desc">
                      {fund.description || 'No description provided.'}
                    </p>
                    <div className="master-card-tags">
                      <span className="expense-category-badge neutral">
                        {fund.type === 'restricted' ? 'Restricted' : 'General'}
                      </span>
                      <span className="expense-category-badge neutral">
                        {linkedProjects.length} project{linkedProjects.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="master-stat-row">
                      <div>
                        <span className="label">Approved spend</span>
                        <strong className="text-success">{moneyInt(approvedTotal)}</strong>
                      </div>
                      <div>
                        <span className="label">Records</span>
                        <strong>{usage}</strong>
                      </div>
                    </div>
                    <div className="master-card-actions">
                      <button
                        className="pill-btn-ghost"
                        onClick={() => setFundPanel({ open: true, fund })}
                      >
                        <Edit2 size={14} /> Edit
                      </button>
                      <button
                        className="pill-btn-ghost"
                        onClick={() => handleToggleMaster('fund', fund.id, fund.is_active, fund.name)}
                      >
                        {fund.is_active ? <Ban size={14} /> : <CheckCircle size={14} />}
                        {fund.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        className="pill-btn-ghost danger"
                        title={usage > 0 ? 'In use — deactivate instead' : 'Delete fund'}
                        onClick={() => openMasterDelete('fund', fund.id, fund.name, usage)}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'projects' && (
        <div className="animate-fade-in">
          <div className="glass-card padding-md margin-bottom-lg">
            <div className="flex-between flex-wrap gap-md">
              <div className="search-input-wrapper flex-grow" style={{ minWidth: 260 }}>
                <Search className="search-icon" size={18} />
                <input
                  type="text"
                  className="search-input"
                  placeholder="Search project name or description..."
                  value={masterSearch}
                  onChange={(e) => setMasterSearch(e.target.value)}
                />
              </div>
              <div className="flex-center gap-sm flex-wrap">
                <Link to="/admin/reports" className="btn btn-ghost font-xs flex-center gap-2xs">
                  <BarChart3 size={15} /> Project Report
                </Link>
                <button
                  className="btn btn-primary font-xs flex-center gap-2xs"
                  onClick={() => setProjectPanel({ open: true, project: null })}
                >
                  <Plus size={16} /> Add Project
                </button>
              </div>
            </div>
          </div>

          {masterProjects.length === 0 ? (
            <div className="glass-card padding-xl text-center">
              <FolderKanban size={40} className="color-subtle opacity-40 margin-bottom-sm" />
              <h3 className="font-lg font-weight-600 color-heading">No projects found</h3>
              <p className="color-subtle font-sm margin-top-xs">
                Projects link campaigns, donations and expenses into one financial report.
              </p>
              <button
                className="btn btn-primary margin-top-md"
                onClick={() => setProjectPanel({ open: true, project: null })}
              >
                <Plus size={15} /> Add your first project
              </button>
            </div>
          ) : (
            <div className="master-card-grid">
              {masterProjects.map((project) => {
                const summary = projectSummaries.find((item) => item.project.id === project.id);
                const fund = project.fund_id ? fundById.get(project.fund_id) : null;
                const campaignCount = campaigns.filter(
                  (campaign) => campaign.project_id === project.id
                ).length;
                const usage = usageForProject(project);
                return (
                  <div key={project.id} className="master-card glass-card">
                    <div className="master-card-head">
                      <span className="master-icon-dot">
                        <FolderKanban size={16} />
                      </span>
                      <div className="master-card-title">
                        <strong>{project.name}</strong>
                        <span className={`badge ${project.status === 'active' ? 'badge-success' : 'badge-subtle'}`}>
                          {project.status === 'active' ? 'Active' : 'Closed'}
                        </span>
                      </div>
                    </div>
                    <p className="master-card-desc">
                      {project.description || 'No description provided.'}
                    </p>
                    <div className="master-card-tags">
                      <span className="expense-category-badge neutral">
                        {fund ? fund.name : 'No linked fund'}
                      </span>
                      <span className="expense-category-badge neutral">
                        {campaignCount} campaign{campaignCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    {(project.start_date || project.end_date) && (
                      <p className="master-card-dates">
                        {project.start_date || 'Open start'} → {project.end_date || 'Ongoing'}
                      </p>
                    )}
                    <div className="master-stat-row">
                      <div>
                        <span className="label">Expenses</span>
                        <strong className="text-danger">
                          {moneyInt(summary?.expenseTotal || 0)}
                        </strong>
                      </div>
                      <div>
                        <span className="label">Records</span>
                        <strong>{summary?.expenseCount || 0}</strong>
                      </div>
                      <div>
                        <span className="label">Links</span>
                        <strong>{usage}</strong>
                      </div>
                    </div>
                    <div className="master-card-actions">
                      <button
                        className="pill-btn-ghost"
                        onClick={() => setProjectPanel({ open: true, project })}
                      >
                        <Edit2 size={14} /> Edit
                      </button>
                      <Link
                        to={`/admin/reports?tab=project&project=${encodeURIComponent(project.id)}`}
                        className="pill-btn-ghost"
                      >
                        <BarChart3 size={14} /> Report
                      </Link>
                      <button
                        className="pill-btn-ghost"
                        onClick={() => handleToggleProjectStatus(project)}
                      >
                        {project.status === 'active' ? <Ban size={14} /> : <CheckCircle size={14} />}
                        {project.status === 'active' ? 'Close' : 'Reopen'}
                      </button>
                      <button
                        className="pill-btn-ghost danger"
                        title={usage > 0 ? 'In use — close instead' : 'Delete project'}
                        onClick={() => openMasterDelete('project', project.id, project.name, usage)}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ExpenseFormPanel
        open={expensePanel.open}
        expense={expensePanel.expense}
        categories={categories}
        funds={funds}
        projects={projects}
        campaigns={campaigns}
        adminName={adminName}
        suggestedNumber={suggestedExpenseNumber}
        onClose={() => setExpensePanel({ open: false, expense: null })}
        onSaved={handleExpenseSaved}
        onError={(message) => showToast('error', message)}
        onQuickAddCategory={handleQuickAddCategory}
      />

      <ExpenseDetailPanel
        open={Boolean(detailExpense)}
        expense={detailExpense}
        categories={categories}
        funds={funds}
        projects={projects}
        campaigns={campaigns}
        onClose={() => setDetailExpense(null)}
        onEdit={(expense) => setExpensePanel({ open: true, expense })}
        onApprove={handleApprove}
        onVoidOrDelete={openVoidOrDelete}
      />

      <CategoryFormPanel
        open={categoryPanel.open}
        category={categoryPanel.category}
        categories={categories}
        usageCount={
          categoryPanel.category ? usageForCategory(categoryPanel.category) : 0
        }
        onClose={() => setCategoryPanel({ open: false, category: null })}
        onSaved={(message) => {
          showToast('success', message);
          loadData(false);
        }}
      />

      <FundFormPanel
        open={fundPanel.open}
        fund={fundPanel.fund}
        funds={funds}
        usageCount={fundPanel.fund ? usageForFund(fundPanel.fund) : 0}
        onClose={() => setFundPanel({ open: false, fund: null })}
        onSaved={(message) => {
          showToast('success', message);
          loadData(false);
        }}
      />

      <ProjectFormPanel
        open={projectPanel.open}
        project={projectPanel.project}
        projects={projects}
        funds={funds}
        campaigns={campaigns}
        onClose={() => setProjectPanel({ open: false, project: null })}
        onSaved={(message) => {
          showToast('success', message);
          loadData(false);
        }}
      />

      <SidePanel
        isOpen={Boolean(voidingExpense)}
        onClose={() => {
          setVoidingExpense(null);
          setVoidReason('');
        }}
        title="Void approved expense"
        subtitle={
          voidingExpense
            ? `${voidingExpense.expense_number} · ${voidingExpense.paid_to} · ${money(voidingExpense.amount)}`
            : ''
        }
        icon={<Ban size={20} />}
        size="sm"
        footer={
          <>
            <button
              type="button"
              className="pill-btn-ghost"
              onClick={() => {
                setVoidingExpense(null);
                setVoidReason('');
              }}
            >
              Cancel
            </button>
            <button type="button" className="pill-btn-primary danger" onClick={handleConfirmVoid}>
              <Ban size={15} /> Void expense
            </button>
          </>
        }
      >
        <div className="form-alert error">
          <AlertCircle size={16} />
          <span>
            Approved expenses are never deleted. Voiding removes this record from all cashbook and
            project report totals while preserving it for audit.
          </span>
        </div>
        <FormField
          label="Justification"
          htmlFor="void-reason"
          required
          hint="This reason is stored permanently in the expense audit trail."
        >
          <TextArea
            id="void-reason"
            rows={4}
            value={voidReason}
            placeholder="e.g. Duplicate entry, payment cancelled by committee…"
            onChange={(e) => setVoidReason(e.target.value)}
          />
        </FormField>
      </SidePanel>

      <SidePanel
        isOpen={Boolean(deleteExpense)}
        onClose={() => setDeleteExpense(null)}
        title="Delete expense"
        subtitle={
          deleteExpense
            ? `${deleteExpense.expense_number} · ${deleteExpense.paid_to}`
            : ''
        }
        icon={<Trash2 size={20} />}
        size="sm"
        footer={
          <>
            <button type="button" className="pill-btn-ghost" onClick={() => setDeleteExpense(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="pill-btn-primary danger"
              onClick={handleConfirmDeleteExpense}
            >
              <Trash2 size={15} /> Delete permanently
            </button>
          </>
        }
      >
        <div className="form-alert warning">
          <AlertCircle size={16} />
          <span>
            This <strong>{deleteExpense?.status || 'unapproved'}</strong> expense will be permanently
            removed. The full record is written to the audit log first, so the deletion remains
            traceable.
          </span>
        </div>
        {deleteExpense && (
          <div className="confirm-summary-card">
            <div>
              <span className="label">Amount</span>
              <strong>{money(deleteExpense.amount)}</strong>
            </div>
            <div>
              <span className="label">Date</span>
              <strong>{deleteExpense.expense_date}</strong>
            </div>
            <div>
              <span className="label">Category</span>
              <strong>{categoryNameFor(deleteExpense)}</strong>
            </div>
          </div>
        )}
      </SidePanel>

      <SidePanel
        isOpen={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk classification & voiding"
        subtitle={`${selectedExpenses.length} selected expense record(s)`}
        icon={<FolderKanban size={20} />}
        size="md"
        footer={
          <>
            <button type="button" className="pill-btn-ghost" onClick={() => setBulkOpen(false)}>
              Cancel
            </button>
            <button type="button" className="pill-btn-primary" onClick={handleBulkApply}>
              Apply to {selectedExpenses.length} record(s)
            </button>
          </>
        }
      >
        <FormField label="Action" htmlFor="bulk-action">
          <SelectInput
            id="bulk-action"
            value={bulkAction}
            onChange={(e) => setBulkAction(e.target.value as 'project' | 'fund' | 'remove')}
          >
            <option value="project">Assign to a project</option>
            <option value="fund">Assign to a fund</option>
            <option value="remove">Void approved / delete unapproved</option>
          </SelectInput>
        </FormField>

        {bulkAction === 'project' && (
          <FormField label="Project" htmlFor="bulk-project" required>
            <SelectInput
              id="bulk-project"
              value={bulkProjectId}
              onChange={(e) => setBulkProjectId(e.target.value)}
            >
              <option value="">Choose a project…</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </SelectInput>
          </FormField>
        )}

        {bulkAction === 'fund' && (
          <FormField label="Fund" htmlFor="bulk-fund" required>
            <SelectInput
              id="bulk-fund"
              value={bulkFundId}
              onChange={(e) => setBulkFundId(e.target.value)}
            >
              <option value="">Choose a fund…</option>
              {funds.map((fund) => (
                <option key={fund.id} value={fund.id}>
                  {fund.name}
                </option>
              ))}
            </SelectInput>
          </FormField>
        )}

        <FormField
          label="Justification"
          htmlFor="bulk-reason"
          required={bulkHasApproved}
          hint={
            bulkHasApproved
              ? 'Approved records are included in this selection, so a justification is mandatory.'
              : 'Optional for unapproved records; stored in the audit trail.'
          }
        >
          <TextArea
            id="bulk-reason"
            rows={3}
            value={bulkReason}
            placeholder="Reason for this bulk change…"
            onChange={(e) => setBulkReason(e.target.value)}
          />
        </FormField>

        {bulkAction === 'remove' && bulkHasApproved && (
          <div className="form-alert warning">
            <AlertCircle size={16} />
            <span>
              <strong>{selectedExpenses.filter((expense) => expense.status === 'approved').length}</strong>{' '}
              approved record(s) will be voided, not deleted. The remaining unapproved records will be
              permanently deleted.
            </span>
          </div>
        )}
      </SidePanel>

      <SidePanel
        isOpen={Boolean(masterDelete)}
        onClose={() => setMasterDelete(null)}
        title={`Delete ${masterDelete?.kind || 'record'}`}
        subtitle={masterDelete?.name}
        icon={<Trash2 size={20} />}
        size="sm"
        footer={
          <>
            <button type="button" className="pill-btn-ghost" onClick={() => setMasterDelete(null)}>
              Cancel
            </button>
            <button type="button" className="pill-btn-primary danger" onClick={handleMasterDelete}>
              <Trash2 size={15} /> Delete
            </button>
          </>
        }
      >
        <div className="form-alert error">
          <AlertCircle size={16} />
          <span>
            <strong>{masterDelete?.name}</strong> is not used by any expense, campaign or project and
            can be safely deleted. This action cannot be undone.
          </span>
        </div>
      </SidePanel>

      <SidePanel
        isOpen={bulkCategoryDeleteOpen}
        onClose={() => setBulkCategoryDeleteOpen(false)}
        title="Delete categories"
        subtitle={`${bulkDeletableCategories.length} of ${selectedCategoryIds.length} selected can be deleted`}
        icon={<Trash2 size={20} />}
        size="sm"
        footer={
          <>
            <button type="button" className="pill-btn-ghost" onClick={() => setBulkCategoryDeleteOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="pill-btn-primary danger"
              disabled={bulkDeletableCategories.length === 0}
              onClick={handleBulkCategoryDelete}
            >
              <Trash2 size={15} /> Delete {bulkDeletableCategories.length}
            </button>
          </>
        }
      >
        {bulkDeletableCategories.length > 0 ? (
          <div className="form-alert error">
            <AlertCircle size={16} />
            <span>
              <strong>
                {bulkDeletableCategories.length} categor
                {bulkDeletableCategories.length === 1 ? 'y' : 'ies'}
              </strong>{' '}
              with no expense records will be permanently deleted: {bulkDeletableCategories.map((category) => category.name).join(', ')}.
            </span>
          </div>
        ) : (
          <div className="form-alert warning">
            <AlertCircle size={16} />
            <span>
              None of the selected categories can be deleted because they are still used by expense
              records. Deactivate them instead.
            </span>
          </div>
        )}
        {bulkBlockedCategories.length > 0 && (
          <p className="form-hint-text margin-top-sm">
            Skipped (in use): {bulkBlockedCategories.map((category) => category.name).join(', ')}.
          </p>
        )}
      </SidePanel>
    </div>
  );
};

export default Expenses;
