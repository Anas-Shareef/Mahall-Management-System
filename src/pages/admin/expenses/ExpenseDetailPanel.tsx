import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle,
  Clock,
  Edit2,
  FileText,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import { db } from '../../../services/db';
import type {
  DonationCampaign,
  Expense,
  ExpenseAuditLog,
  ExpenseCategory,
  Fund,
  Project,
} from '../../../services/db';
import { SidePanel } from '../../../components/SidePanel';

const STATUS_META: Record<
  Expense['status'],
  { label: string; className: string; icon: React.ReactNode }
> = {
  approved: { label: 'Approved', className: 'badge-success', icon: <CheckCircle size={13} /> },
  pending: { label: 'Pending approval', className: 'badge-warning', icon: <Clock size={13} /> },
  rejected: { label: 'Rejected', className: 'badge-danger', icon: <AlertCircle size={13} /> },
  voided: { label: 'Voided', className: 'badge-subtle', icon: <Ban size={13} /> },
};

const methodLabel = (method: string) => (method || '').replace(/_/g, ' ');

const money = (value: number) =>
  `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0)}`;

export interface ExpenseDetailPanelProps {
  open: boolean;
  expense: Expense | null;
  categories: ExpenseCategory[];
  funds: Fund[];
  projects: Project[];
  campaigns: DonationCampaign[];
  onClose: () => void;
  onEdit: (expense: Expense) => void;
  onApprove: (expense: Expense) => void;
  onVoidOrDelete: (expense: Expense) => void;
}

export const ExpenseDetailPanel: React.FC<ExpenseDetailPanelProps> = ({
  open,
  expense,
  categories,
  funds,
  projects,
  campaigns,
  onClose,
  onEdit,
  onApprove,
  onVoidOrDelete,
}) => {
  const [logs, setLogs] = useState<ExpenseAuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!open || !expense) {
      setLogs([]);
      return () => {
        cancelled = true;
      };
    }
    setLoadingLogs(true);
    db.expenseAuditLogs
      .getByExpenseId(expense.id)
      .then((result) => {
        if (!cancelled) setLogs(result || []);
      })
      .catch(() => {
        if (!cancelled) setLogs([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingLogs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, expense]);

  if (!expense) return null;

  const status = STATUS_META[expense.status] || STATUS_META.pending;
  const category = categories.find((c) => c.id === expense.category_id);
  const fund =
    funds.find((f) => f.id === expense.fund_ref_id) ||
    funds.find((f) => f.id === expense.fund_id) ||
    null;
  const project = projects.find((p) => p.id === expense.project_id) || null;
  const campaign = campaigns.find((c) => c.id === expense.campaign_id) || null;
  const isVoided = expense.status === 'voided';
  const canApprove = expense.status === 'pending';
  const canEdit = !isVoided && expense.status !== 'rejected';
  const canRemove = expense.status !== 'approved' && !isVoided;

  const fundLabel = fund?.name || (expense.fund_id || 'Unassigned fund').replace(/_/g, ' ');

  return (
    <SidePanel
      isOpen={open}
      onClose={onClose}
      title={`Expense ${expense.expense_number}`}
      subtitle={expense.description}
      icon={<TrendingDown size={20} />}
      size="md"
      quickActions={
        <span className={`badge ${status.className}`} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          {status.icon} {status.label}
        </span>
      }
      footer={
        <>
          <button type="button" className="pill-btn-ghost" onClick={onClose}>
            Close
          </button>
          {canApprove && (
            <button type="button" className="pill-btn-primary" onClick={() => onApprove(expense)}>
              <CheckCircle size={15} /> Approve
            </button>
          )}
          {canEdit && (
            <button type="button" className="pill-btn-ghost" onClick={() => onEdit(expense)}>
              <Edit2 size={15} /> Edit
            </button>
          )}
          {(canRemove || expense.status === 'approved') && !isVoided && (
            <button
              type="button"
              className="pill-btn-ghost"
              style={{ color: '#b91c1c', borderColor: '#fecaca' }}
              onClick={() => onVoidOrDelete(expense)}
            >
              {expense.status === 'approved' ? <Ban size={15} /> : <Trash2 size={15} />}
              {expense.status === 'approved' ? 'Void' : 'Delete'}
            </button>
          )}
        </>
      }
    >
      <div className="expense-detail-amount-card">
        <span className="label">Amount</span>
        <strong>{money(expense.amount)}</strong>
        <span className="sub">
          {methodLabel(expense.payment_method)} · {expense.expense_date}
        </span>
      </div>

      <div className="expense-detail-grid">
        <div>
          <span className="label">Category</span>
          <strong style={{ color: category?.color || '#0f172a' }}>
            {category?.name || expense.category_name}
          </strong>
        </div>
        <div>
          <span className="label">Fund / account</span>
          <strong>{fundLabel}</strong>
        </div>
        <div>
          <span className="label">Paid to</span>
          <strong>{expense.paid_to}</strong>
        </div>
        <div>
          <span className="label">Payment method</span>
          <strong className="text-capitalize">{methodLabel(expense.payment_method)}</strong>
        </div>
        <div>
          <span className="label">Project</span>
          <strong>{project?.name || 'Unassigned'}</strong>
        </div>
        <div>
          <span className="label">Campaign</span>
          <strong>{campaign?.campaign_name || 'Not linked'}</strong>
        </div>
        <div>
          <span className="label">Reference</span>
          <strong>{expense.reference_number || '—'}</strong>
        </div>
        <div>
          <span className="label">Recorded by</span>
          <strong>{expense.created_by || '—'}</strong>
        </div>
      </div>

      {expense.description && (
        <div className="expense-detail-block">
          <span className="label">Description</span>
          <p>{expense.description}</p>
        </div>
      )}

      {expense.notes && (
        <div className="expense-detail-block">
          <span className="label">Internal notes</span>
          <p>{expense.notes}</p>
        </div>
      )}

      {expense.attachment_url && (
        <div className="expense-detail-block">
          <span className="label">Attachment</span>
          <p className="flex-center gap-2xs">
            <FileText size={14} /> {expense.attachment_url}
          </p>
        </div>
      )}

      {expense.status === 'voided' && (
        <div className="form-alert error">
          <Ban size={16} />
          <span>
            Voided {expense.voided_at ? new Date(expense.voided_at).toLocaleString('en-IN') : ''}
            {expense.voided_by ? ` by ${expense.voided_by}` : ''}
            {expense.void_reason ? ` — ${expense.void_reason}` : ''}
          </span>
        </div>
      )}

      {expense.status === 'rejected' && expense.rejection_reason && (
        <div className="form-alert error">
          <AlertCircle size={16} />
          <span>{expense.rejection_reason}</span>
        </div>
      )}

      <div className="expense-detail-block">
        <span className="label">Audit history</span>
        {loadingLogs ? (
          <p className="font-xs color-subtle">Loading audit trail…</p>
        ) : logs.length === 0 ? (
          <p className="font-xs color-subtle">No audit entries recorded yet.</p>
        ) : (
          <div className="expense-audit-list">
            {logs.map((log) => (
              <div key={log.id} className="expense-audit-entry">
                <div className="flex-between gap-sm">
                  <strong className="font-2xs">{log.action}</strong>
                  <span>{new Date(log.performed_at).toLocaleString('en-IN')}</span>
                </div>
                <div>
                  {log.performed_by || 'Administrator'}
                  {log.reason ? ` — ${log.reason}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </SidePanel>
  );
};

export default ExpenseDetailPanel;
