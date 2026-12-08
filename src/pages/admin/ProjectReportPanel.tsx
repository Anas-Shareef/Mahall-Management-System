import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Loader2,
  Printer,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { db } from '../../services/db';
import type {
  Donation,
  DonationCampaign,
  Expense,
  ExpenseCategory,
  Fund,
  Project,
} from '../../services/db';
import {
  buildProjectReport,
  formatMoney,
  reportPeriodLabel,
  type ProjectReport,
} from '../../services/projectReport';
import {
  downloadProjectReportCsv,
  exportProjectReportExcel,
  openProjectReportPdf,
} from '../../services/projectReportExport';
import { useAuth } from '../../contexts/AuthContext';
import { useOrganization } from '../../contexts/OrganizationContext';

type PeriodMode = 'year' | 'custom' | 'lifetime';

const currentYear = new Date().getFullYear();

const yearBounds = (year: number) => ({
  from: `${year}-01-01`,
  to: `${year}-12-31`,
});

export interface ProjectReportPanelProps {
  initialProjectId?: string;
}

export const ProjectReportPanel: React.FC<ProjectReportPanelProps> = ({ initialProjectId }) => {
  const { user } = useAuth();
  const { branding } = useOrganization();

  const [projects, setProjects] = useState<Project[]>([]);
  const [campaigns, setCampaigns] = useState<DonationCampaign[]>([]);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [funds, setFunds] = useState<Fund[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isExporting, setIsExporting] = useState<'excel' | 'pdf' | 'csv' | null>(null);

  const [projectId, setProjectId] = useState(initialProjectId || 'all');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('year');
  const [year, setYear] = useState(currentYear);
  const [from, setFrom] = useState(`${currentYear}-01-01`);
  const [to, setTo] = useState(`${currentYear}-12-31`);
  const [includePending, setIncludePending] = useState(false);

  const [applied, setApplied] = useState({
    projectId: initialProjectId || 'all',
    from: `${currentYear}-01-01`,
    to: `${currentYear}-12-31`,
    includePending: false,
  });

  const [expandedIncome, setExpandedIncome] = useState<Set<string>>(new Set());
  const [expandedExpense, setExpandedExpense] = useState<Set<string>>(new Set());

  const loadData = async () => {
    setIsLoading(true);
    setError('');
    try {
      const [projectList, campaignList, donationList, expenseList, categoryList, fundList] =
        await Promise.all([
          db.projects.get(),
          db.donationCampaigns.get(),
          db.donations.get(),
          db.expenses.getAll(),
          db.expenseCategories.getAll(),
          db.funds.get(),
        ]);
      setProjects(projectList || []);
      setCampaigns(campaignList || []);
      setDonations(donationList || []);
      setExpenses(expenseList || []);
      setCategories(categoryList || []);
      setFunds(fundList || []);
      if (projectList && projectList.length > 0) {
        setProjectId((current) => (current === 'all' ? projectList[0].id : current));
        setApplied((current) =>
          current.projectId === 'all' ? { ...current, projectId: projectList[0].id } : current
        );
      }
    } catch (err) {
      console.error('Failed to load project report data:', err);
      setError('Unable to load project report datasets. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const setPeriod = (mode: PeriodMode) => {
    setPeriodMode(mode);
    if (mode === 'year') {
      const bounds = yearBounds(year);
      setFrom(bounds.from);
      setTo(bounds.to);
    }
    if (mode === 'lifetime') {
      setFrom('');
      setTo('');
    }
  };

  const handleGenerate = () => {
    setApplied({ projectId, from, to, includePending });
    setExpandedIncome(new Set());
    setExpandedExpense(new Set());
  };

  const report: ProjectReport = useMemo(
    () =>
      buildProjectReport({
        filters: applied,
        projects,
        campaigns,
        donations,
        expenses,
        categories,
        funds,
      }),
    [applied, projects, campaigns, donations, expenses, categories, funds]
  );

  const selectedProject = projects.find((p) => p.id === applied.projectId) || null;

  const maxMonthly = Math.max(
    1,
    ...report.monthly.map((m) => Math.max(m.income, m.expense))
  );

  const toggleIncomeGroup = (key: string) => {
    setExpandedIncome((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleExpenseGroup = (key: string) => {
    setExpandedExpense((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExportExcel = async () => {
    setIsExporting('excel');
    try {
      await exportProjectReportExcel(report);
    } catch (err) {
      console.error('Excel export failed:', err);
      setError('Excel export failed. Please try again or use CSV.');
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportPdf = () => {
    setIsExporting('pdf');
    try {
      const ok = openProjectReportPdf(report, {
        organizationName: branding.organizationName,
        organizationNameMalayalam: branding.organizationNameMalayalam,
        logoUrl: branding.logoUrl,
        address: branding.address,
        adminDisplayName: user?.name || branding.adminDisplayName,
      });
      if (!ok) {
        setError('Popup blocked. Please allow popups to generate the PDF statement.');
      }
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportCsv = () => {
    setIsExporting('csv');
    try {
      downloadProjectReportCsv(report);
    } finally {
      setIsExporting(null);
    }
  };

  const periodOptions = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1, currentYear - 2]);
    donations.forEach((d) => {
      const y = Number((d.donation_date || '').slice(0, 4));
      if (y) years.add(y);
    });
    expenses.forEach((e) => {
      const y = Number((e.expense_date || '').slice(0, 4));
      if (y) years.add(y);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [donations, expenses]);

  const hasData = report.totalIncome > 0 || report.totalExpense > 0 || report.expenseLines.length > 0;

  return (
    <div className="project-report-shell">
      {error && (
        <div className="form-alert error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* FILTERS */}
      <div className="project-report-filter-card">
        <div className="project-report-filter-grid">
          <div className="form-group">
            <label className="form-label">Project <span className="text-danger">*</span></label>
            <select
              className="form-control"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="all">All projects (summary)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Period</label>
            <select
              className="form-control"
              value={periodMode}
              onChange={(e) => setPeriod(e.target.value as PeriodMode)}
            >
              <option value="year">Year</option>
              <option value="custom">Custom range</option>
              <option value="lifetime">Entire project lifetime</option>
            </select>
          </div>

          {periodMode === 'year' && (
            <div className="form-group">
              <label className="form-label">Year</label>
              <select
                className="form-control"
                value={year}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setYear(next);
                  const bounds = yearBounds(next);
                  setFrom(bounds.from);
                  setTo(bounds.to);
                }}
              >
                {periodOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {periodMode === 'custom' && (
            <>
              <div className="form-group">
                <label className="form-label">From</label>
                <input
                  type="date"
                  className="form-control"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">To</label>
                <input
                  type="date"
                  className="form-control"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="form-group">
            <label className="form-label">Include pending expenses?</label>
            <select
              className="form-control"
              value={includePending ? 'yes' : 'no'}
              onChange={(e) => setIncludePending(e.target.value === 'yes')}
            >
              <option value="no">No – approved only (recommended)</option>
              <option value="yes">Yes – include pending (flagged)</option>
            </select>
          </div>
        </div>

        <div className="flex-between flex-wrap gap-sm margin-top-md">
          <p className="font-xs color-subtle margin-none">
            {selectedProject
              ? `Fund: ${funds.find((f) => f.id === selectedProject.fund_id)?.name || 'Not linked'}`
              : 'Summary across every project. Only approved expenses reduce the cashbook.'}
          </p>
          <div className="project-report-actions">
            <button className="pill-btn-ghost" type="button" onClick={loadData} disabled={isLoading}>
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} /> Refresh
            </button>
            <button className="pill-btn-ghost" type="button" onClick={handleExportPdf} disabled={isLoading}>
              {isExporting === 'pdf' ? <Loader2 size={15} className="spinner" /> : <FileText size={15} />}
              Export PDF
            </button>
            <button className="pill-btn-ghost" type="button" onClick={handleExportExcel} disabled={isLoading || isExporting === 'excel'}>
              {isExporting === 'excel' ? <Loader2 size={15} className="spinner" /> : <FileSpreadsheet size={15} />}
              Export Excel
            </button>
            <button className="pill-btn-ghost" type="button" onClick={handleExportCsv} disabled={isLoading}>
              <Download size={15} /> CSV
            </button>
            <button className="pill-btn-primary" type="button" onClick={handleGenerate} disabled={isLoading}>
              <BarChart3 size={15} /> Generate
            </button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="project-report-section">
          <div className="project-report-empty">
            <Loader2 size={26} className="animate-spin text-success" />
            <div className="margin-top-sm">Loading project report…</div>
          </div>
        </div>
      ) : (
        <>
          {/* SUMMARY */}
          <div className="project-report-summary-grid">
            <div className="project-report-summary-card income">
              <div className="label">Total Income</div>
              <div className="value">{formatMoney(report.totalIncome)}</div>
              <div className="sub">{report.counts.donations} donation line(s)</div>
            </div>
            <div className="project-report-summary-card expense">
              <div className="label">Total Expense</div>
              <div className="value">{formatMoney(report.totalExpense)}</div>
              <div className="sub">{report.counts.expenses} approved line(s)</div>
            </div>
            <div className={`project-report-summary-card balance ${report.balance < 0 ? 'negative' : ''}`}>
              <div className="label">Balance (Income − Expense)</div>
              <div className="value">{formatMoney(report.balance)}</div>
              <div className="sub">{report.projectName}</div>
            </div>
            <div className="project-report-summary-card">
              <div className="label">Opening Balance</div>
              <div className="value">{formatMoney(report.openingBalance)}</div>
              <div className="sub">{report.from ? `Before ${report.from}` : 'Lifetime report'}</div>
            </div>
            <div className="project-report-summary-card">
              <div className="label">Closing Balance</div>
              <div className="value">{formatMoney(report.closingBalance)}</div>
              <div className="sub">{reportPeriodLabel(report)}</div>
            </div>
          </div>

          {!hasData && (
            <div className="project-report-section">
              <div className="project-report-empty">
                <FolderKanban size={34} className="color-subtle" />
                <div className="margin-top-sm font-weight-700 color-heading">No transactions in this period</div>
                <div className="margin-top-xs">
                  Link campaigns and expenses to this project, or widen the period, then generate again.
                </div>
              </div>
            </div>
          )}

          {/* INCOME */}
          <div className="project-report-section">
            <div className="project-report-section-header">
              <h4><TrendingUp size={16} className="text-success" /> Income by Campaign</h4>
              <span className="badge badge-success">{formatMoney(report.totalIncome)}</span>
            </div>
            {report.incomeGroups.length === 0 ? (
              <div className="project-report-empty">No income transactions in this period.</div>
            ) : (
              <>
                {report.incomeGroups.map((group) => {
                  const open = expandedIncome.has(group.key);
                  return (
                    <div key={group.key}>
                      <div className="project-report-group-row" onClick={() => toggleIncomeGroup(group.key)}>
                        <strong className="flex-center gap-2xs">
                          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          {group.name}
                          <span className="badge badge-subtle font-3xs">{group.lines.length} lines</span>
                        </strong>
                        <span className="amount">{formatMoney(group.total)}</span>
                      </div>
                      {open && (
                        <div className="project-report-lines">
                          {group.lines.map((line) => (
                            <div key={line.id} className="project-report-line">
                              <span>{line.date}</span>
                              <span className="font-weight-600 color-heading">{line.donor}</span>
                              <span className="hide-sm">{line.receipt}</span>
                              <span className="hide-sm">{line.method}</span>
                              <span className="money">{formatMoney(line.amount)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="project-report-totals-row">
                  <span>Grand Total Income</span>
                  <span>{formatMoney(report.totalIncome)}</span>
                </div>
              </>
            )}
          </div>

          {/* EXPENSE */}
          <div className="project-report-section">
            <div className="project-report-section-header">
              <h4><TrendingDown size={16} className="text-danger" /> Expense by Category</h4>
              <span className="badge badge-danger">{formatMoney(report.totalExpense)}</span>
            </div>
            {report.expenseGroups.length === 0 ? (
              <div className="project-report-empty">No expense transactions in this period.</div>
            ) : (
              <>
                {report.expenseGroups.map((group) => {
                  const open = expandedExpense.has(group.key);
                  return (
                    <div key={group.key}>
                      <div className="project-report-group-row expense" onClick={() => toggleExpenseGroup(group.key)}>
                        <strong className="flex-center gap-2xs">
                          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          {group.name}
                          <span className="badge badge-subtle font-3xs">{group.lines.length} lines</span>
                        </strong>
                        <span className="amount">{formatMoney(group.total)}</span>
                      </div>
                      {open && (
                        <div className="project-report-lines">
                          {group.lines.map((line) => (
                            <div key={line.id} className="project-report-line">
                              <span>{line.date}</span>
                              <span className="font-weight-600 color-heading">
                                {line.expenseNumber} · {line.paidTo}
                              </span>
                              <span className="hide-sm">{line.description}</span>
                              <span className="hide-sm">
                                {line.method}
                                {line.status === 'pending' && <span className="badge badge-warning margin-left-xs">Pending</span>}
                              </span>
                              <span className="money">{formatMoney(line.amount)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="project-report-totals-row expense">
                  <span>Grand Total Expense</span>
                  <span>{formatMoney(report.totalExpense)}</span>
                </div>
              </>
            )}
          </div>

          {/* COMPARISON */}
          <div className="project-report-section">
            <div className="project-report-section-header">
              <h4><FolderKanban size={16} className="text-primary" /> Campaign-wise Comparison</h4>
            </div>
            {report.campaignComparison.length === 0 ? (
              <div className="project-report-empty">No campaigns linked to this project.</div>
            ) : (
              <div className="table-responsive">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Campaign</th>
                      <th className="text-right">Income</th>
                      <th className="text-right">Linked Expense</th>
                      <th className="text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.campaignComparison.map((row) => (
                      <tr key={row.campaignId}>
                        <td className="font-weight-700 color-heading">{row.campaignName}</td>
                        <td className="text-right">{formatMoney(row.income)}</td>
                        <td className="text-right">{formatMoney(row.linkedExpense)}</td>
                        <td className={`text-right font-weight-800 ${row.net < 0 ? 'text-danger' : 'text-success'}`}>
                          {formatMoney(row.net)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* MONTHLY CHART */}
          <div className="project-report-section">
            <div className="project-report-section-header">
              <h4><BarChart3 size={16} className="text-primary" /> Income vs Expense by Month</h4>
              <div className="project-report-legend">
                <span><span className="dot" style={{ background: '#059669' }} />Income</span>
                <span><span className="dot" style={{ background: '#dc2626' }} />Expense</span>
              </div>
            </div>
            {report.monthly.length === 0 ? (
              <div className="project-report-empty">No monthly activity in this period.</div>
            ) : (
              <div className="project-month-bars">
                {report.monthly.map((point) => (
                  <div key={point.month} className="project-month-bar-group" title={`${point.label}: income ${formatMoney(point.income)}, expense ${formatMoney(point.expense)}`}>
                    <div className="project-month-bar-pair">
                      <div
                        className="project-month-bar income"
                        style={{ height: `${Math.max(2, (point.income / maxMonthly) * 100)}%` }}
                      />
                      <div
                        className="project-month-bar expense"
                        style={{ height: `${Math.max(2, (point.expense / maxMonthly) * 100)}%` }}
                      />
                    </div>
                    <span className="project-month-bar-label">{point.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {report.unassignedExpenseCount > 0 && (
            <div className="form-alert error">
              <AlertCircle size={16} />
              <span>
                {report.unassignedExpenseCount} approved expense(s) totalling{' '}
                {formatMoney(report.unassignedExpenseTotal)} are not linked to any project and are excluded.
                Use the bulk “Assign to project” action on the Expenses page to classify them.
              </span>
            </div>
          )}

          <div className="flex-between flex-wrap gap-sm">
            <span className="font-xs color-subtle">
              Generated {new Date(report.generatedAt).toLocaleString('en-IN')} · Voided expenses always excluded.
            </span>
            <button className="pill-btn-ghost" type="button" onClick={handleExportPdf}>
              <Printer size={15} /> Print / Save as PDF
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default ProjectReportPanel;
