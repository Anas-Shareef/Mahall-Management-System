import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Plus, Save, Tag, TrendingDown } from 'lucide-react';
import { db } from '../../../services/db';
import type {
  DonationCampaign,
  Expense,
  ExpenseCategory,
  Fund,
  Project,
} from '../../../services/db';
import { SidePanel } from '../../../components/SidePanel';
import {
  FormField,
  FormGrid,
  SelectInput,
  TextArea,
  TextInput,
} from '../../../components/forms/FormPrimitives';
import { CATEGORY_COLORS } from './constants';

const PAYMENT_METHODS: Array<{ value: Expense['payment_method']; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'upi', label: 'UPI' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

const slugifyFund = (name: string): string =>
  (name || 'general_fund')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '_')
    .toLowerCase() || 'general_fund';

type FormState = {
  expense_date: string;
  category_id: string;
  description: string;
  paid_to: string;
  amount: string;
  payment_method: Expense['payment_method'];
  fund_id: string;
  project_id: string;
  campaign_id: string;
  reference_number: string;
  bank_account: string;
  transaction_reference: string;
  cheque_number: string;
  bank_name: string;
  upi_reference_id: string;
  notes: string;
  attachment_url: string;
  status: 'pending' | 'approved';
  justification: string;
};

const today = () => new Date().toISOString().slice(0, 10);

const emptyState = (categories: ExpenseCategory[], funds: Fund[]): FormState => ({
  expense_date: today(),
  category_id: categories.find((c) => c.is_active)?.id || categories[0]?.id || '',
  description: '',
  paid_to: '',
  amount: '',
  payment_method: 'cash',
  fund_id: funds.find((f) => f.is_active)?.id || funds[0]?.id || '',
  project_id: '',
  campaign_id: '',
  reference_number: '',
  bank_account: '',
  transaction_reference: '',
  cheque_number: '',
  bank_name: '',
  upi_reference_id: '',
  notes: '',
  attachment_url: '',
  status: 'approved',
  justification: '',
});

export interface ExpenseFormPanelProps {
  open: boolean;
  expense: Expense | null;
  categories: ExpenseCategory[];
  funds: Fund[];
  projects: Project[];
  campaigns: DonationCampaign[];
  adminName: string;
  suggestedNumber: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
  onQuickAddCategory: (name: string, color: string) => Promise<ExpenseCategory | null>;
}

export const ExpenseFormPanel: React.FC<ExpenseFormPanelProps> = ({
  open,
  expense,
  categories,
  funds,
  projects,
  campaigns,
  adminName,
  suggestedNumber,
  onClose,
  onSaved,
  onError,
  onQuickAddCategory,
}) => {
  const [form, setForm] = useState<FormState>(() => emptyState(categories, funds));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickColor, setQuickColor] = useState(CATEGORY_COLORS[0]);
  const [isQuickSaving, setIsQuickSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (expense) {
      setForm({
        expense_date: expense.expense_date || today(),
        category_id: expense.category_id || '',
        description: expense.description || '',
        paid_to: expense.paid_to || '',
        amount: String(expense.amount ?? ''),
        payment_method: expense.payment_method || 'cash',
        fund_id: expense.fund_ref_id || expense.fund_id || '',
        project_id: expense.project_id || '',
        campaign_id: expense.campaign_id || '',
        reference_number: expense.reference_number || '',
        bank_account: expense.bank_account || '',
        transaction_reference: expense.transaction_reference || '',
        cheque_number: expense.cheque_number || '',
        bank_name: expense.bank_name || '',
        upi_reference_id: expense.upi_reference_id || '',
        notes: expense.notes || '',
        attachment_url: expense.attachment_url || '',
        status: expense.status === 'approved' ? 'approved' : 'pending',
        justification: '',
      });
    } else {
      setForm(emptyState(categories, funds));
    }
    setErrors({});
    setQuickOpen(false);
    setQuickName('');
    setQuickColor(CATEGORY_COLORS[0]);
    // Intentionally reset only when the drawer opens or the edited expense changes;
    // adding a category inline must not overwrite the in-progress form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense]);

  const isEditingApproved = Boolean(expense && expense.status === 'approved');
  const isReadOnly = Boolean(expense && (expense.status === 'voided' || expense.status === 'rejected'));
  const selectedFund = funds.find((f) => f.id === form.fund_id) || null;
  const filteredCampaigns = useMemo(() => {
    if (!form.project_id) return campaigns;
    return campaigns.filter((c) => !c.project_id || c.project_id === form.project_id);
  }, [campaigns, form.project_id]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleQuickAdd = async () => {
    const name = quickName.trim();
    if (!name) return;
    setIsQuickSaving(true);
    try {
      const created = await onQuickAddCategory(name, quickColor);
      if (!created) return;
      set('category_id', created.id);
      clearError('category_id');
      setQuickOpen(false);
      setQuickName('');
    } finally {
      setIsQuickSaving(false);
    }
  };

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    const amount = Number(form.amount);
    if (!form.expense_date) next.expense_date = 'Expense date is required.';
    if (!form.category_id) next.category_id = 'Select an expense category.';
    if (!form.description.trim()) next.description = 'Description is required.';
    if (!form.paid_to.trim()) next.paid_to = 'Paid to is required.';
    if (!Number.isFinite(amount) || amount <= 0) next.amount = 'Amount must be greater than zero.';
    if (!form.fund_id) next.fund_id = 'Select the fund this expense is paid from.';
    if (isEditingApproved && !form.justification.trim()) {
      next.justification = 'A justification is required when editing an approved expense.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isReadOnly) return;
    if (!validate()) return;

    const amount = Number(form.amount);
    const selectedCategory = categories.find((c) => c.id === form.category_id);
    const categoryName = selectedCategory?.name || 'General';
    const fund = funds.find((f) => f.id === form.fund_id);
    const legacyFund = slugifyFund(fund?.name || form.fund_id);
    const projectId = form.project_id || null;
    const campaignId = form.campaign_id || null;

    setIsSubmitting(true);
    try {
      if (expense) {
        const oldValues = { ...expense };
        const updates: Partial<Expense> = {
          expense_date: form.expense_date,
          category_id: form.category_id,
          category_name: categoryName,
          description: form.description.trim(),
          paid_to: form.paid_to.trim(),
          amount,
          payment_method: form.payment_method,
          fund_id: legacyFund,
          fund_ref_id: form.fund_id,
          project_id: projectId,
          campaign_id: campaignId,
          reference_number: form.reference_number.trim() || null,
          bank_account: form.bank_account.trim() || null,
          transaction_reference: form.transaction_reference.trim() || null,
          cheque_number: form.cheque_number.trim() || null,
          bank_name: form.bank_name.trim() || null,
          upi_reference_id: form.upi_reference_id.trim() || null,
          notes: form.notes.trim() || null,
          attachment_url: form.attachment_url.trim() || null,
          updated_by: adminName,
        };

        if (expense.status !== 'approved') {
          updates.status = form.status;
        }
        if (expense.status === 'pending' && form.status === 'approved') {
          updates.approved_by = adminName;
          updates.approved_at = new Date().toISOString();
        }

        await db.expenses.update(expense.id, updates);
        await db.expenseAuditLogs.create({
          expense_id: expense.id,
          action: 'UPDATE',
          old_values: oldValues,
          new_values: updates,
          reason: form.justification.trim() || 'Expense details updated',
          performed_by: adminName,
        });
        onSaved(`Expense ${expense.expense_number} updated successfully`);
      } else {
        const created = await db.expenses.create({
          expense_number: suggestedNumber,
          expense_date: form.expense_date,
          category_id: form.category_id,
          category_name: categoryName,
          description: form.description.trim(),
          paid_to: form.paid_to.trim(),
          amount,
          payment_method: form.payment_method,
          fund_id: legacyFund,
          fund_ref_id: form.fund_id,
          project_id: projectId,
          campaign_id: campaignId,
          reference_number: form.reference_number.trim() || null,
          bank_account: form.bank_account.trim() || null,
          transaction_reference: form.transaction_reference.trim() || null,
          cheque_number: form.cheque_number.trim() || null,
          bank_name: form.bank_name.trim() || null,
          upi_reference_id: form.upi_reference_id.trim() || null,
          notes: form.notes.trim() || null,
          attachment_url: form.attachment_url.trim() || null,
          status: form.status,
          approved_by: form.status === 'approved' ? adminName : null,
          approved_at: form.status === 'approved' ? new Date().toISOString() : null,
          created_by: adminName,
        });
        await db.expenseAuditLogs.create({
          expense_id: created.id,
          action: 'CREATE',
          new_values: created,
          reason: 'Initial expense entry recorded',
          performed_by: adminName,
        });
        onSaved(`Expense ${created.expense_number} recorded successfully`);
      }
      onClose();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      onError(`Unable to save expense: ${message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SidePanel
      isOpen={open}
      onClose={onClose}
      title={expense ? `Edit Expense ${expense.expense_number}` : 'Add New Expense'}
      subtitle={
        expense
          ? 'Update the disbursement record and preserve a complete audit trail.'
          : 'Record an approved or pending disbursement for the Mahall accounts.'
      }
      icon={<TrendingDown size={20} />}
      size="lg"
      footer={
        <>
          <button type="button" className="pill-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form="expense-record-form"
            className="pill-btn-primary"
            disabled={isSubmitting || isReadOnly}
          >
            <Save size={15} />
            {isSubmitting
              ? 'Saving…'
              : expense
              ? 'Update Expense'
              : 'Record Expense'}
          </button>
        </>
      }
    >
      <form id="expense-record-form" onSubmit={handleSubmit} className="expense-form">
        {isEditingApproved && (
          <div className="form-alert warning" role="alert">
            <AlertCircle size={16} />
            <span>
              This expense is already approved. Any change below requires a justification and
              will be written to the audit log.
            </span>
          </div>
        )}
        {isReadOnly && (
          <div className="form-alert error" role="alert">
            <AlertCircle size={16} />
            <span>
              {expense?.status === 'voided'
                ? 'Voided expenses are preserved for audit and cannot be edited.'
                : 'Rejected expenses cannot be edited. Create a fresh record instead.'}
            </span>
          </div>
        )}

        <div className="expense-form-section-title">Expense details</div>
        <FormGrid>
          <FormField label="Expense date" htmlFor="expense-date" required error={errors.expense_date}>
            <TextInput
              id="expense-date"
              type="date"
              value={form.expense_date}
              invalid={Boolean(errors.expense_date)}
              onChange={(e) => {
                set('expense_date', e.target.value);
                clearError('expense_date');
              }}
            />
          </FormField>

          <FormField
            label="Category"
            htmlFor="expense-category"
            required
            error={errors.category_id}
            hint="Manage categories from the Categories tab."
          >
            <div className="flex-center gap-xs">
              <SelectInput
                id="expense-category"
                value={form.category_id}
                invalid={Boolean(errors.category_id)}
                onChange={(e) => {
                  set('category_id', e.target.value);
                  clearError('category_id');
                }}
              >
                <option value="">Select category</option>
                {categories.map((category) => (
                  <option
                    key={category.id}
                    value={category.id}
                    disabled={!category.is_active && category.id !== expense?.category_id}
                  >
                    {category.name}
                    {!category.is_active ? ' (inactive)' : ''}
                  </option>
                ))}
              </SelectInput>
              <button
                type="button"
                className="pill-btn-ghost"
                style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}
                onClick={() => setQuickOpen((prev) => !prev)}
                title="Add a new category without leaving this form"
              >
                <Plus size={14} /> New
              </button>
            </div>
          </FormField>
        </FormGrid>

        {quickOpen && (
          <div className="quick-category-card">
            <div className="flex-between gap-sm">
              <strong className="font-xs">Quick add category</strong>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setQuickOpen(false)}>
                Close
              </button>
            </div>
            <div className="flex-center gap-xs margin-top-xs">
              <TextInput
                placeholder="Category name"
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
              />
              <button
                type="button"
                className="pill-btn-primary"
                disabled={isQuickSaving || !quickName.trim()}
                onClick={handleQuickAdd}
              >
                Add
              </button>
            </div>
            <div className="color-swatch-grid margin-top-xs">
              {CATEGORY_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`color-swatch ${quickColor === color ? 'selected' : ''}`}
                  style={{ background: color }}
                  aria-label={`Use colour ${color}`}
                  onClick={() => setQuickColor(color)}
                />
              ))}
            </div>
          </div>
        )}

        <FormField label="Description" htmlFor="expense-description" required error={errors.description}>
          <TextInput
            id="expense-description"
            placeholder="e.g. Mosque electricity bill for August 2026"
            value={form.description}
            invalid={Boolean(errors.description)}
            onChange={(e) => {
              set('description', e.target.value);
              clearError('description');
            }}
          />
        </FormField>

        <FormGrid>
          <FormField label="Paid to" htmlFor="expense-paid-to" required error={errors.paid_to}>
            <TextInput
              id="expense-paid-to"
              placeholder="Vendor, contractor or person"
              value={form.paid_to}
              invalid={Boolean(errors.paid_to)}
              onChange={(e) => {
                set('paid_to', e.target.value);
                clearError('paid_to');
              }}
            />
          </FormField>
          <FormField label="Amount (₹)" htmlFor="expense-amount" required error={errors.amount}>
            <TextInput
              id="expense-amount"
              type="number"
              min="0.01"
              step="0.01"
              placeholder="0.00"
              value={form.amount}
              invalid={Boolean(errors.amount)}
              onChange={(e) => {
                set('amount', e.target.value);
                clearError('amount');
              }}
            />
          </FormField>
        </FormGrid>

        <FormGrid>
          <FormField label="Invoice / reference no." htmlFor="expense-reference">
            <TextInput
              id="expense-reference"
              placeholder="e.g. INV-2026-084"
              value={form.reference_number}
              onChange={(e) => set('reference_number', e.target.value)}
            />
          </FormField>
          <FormField label="Payment method" htmlFor="expense-method">
            <SelectInput
              id="expense-method"
              value={form.payment_method}
              onChange={(e) => set('payment_method', e.target.value as Expense['payment_method'])}
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method.value} value={method.value}>
                  {method.label}
                </option>
              ))}
            </SelectInput>
          </FormField>
        </FormGrid>

        {form.payment_method === 'bank_transfer' && (
          <FormGrid>
            <FormField label="Bank account" htmlFor="expense-bank-account">
              <TextInput
                id="expense-bank-account"
                placeholder="e.g. SBI A/C 39847291"
                value={form.bank_account}
                onChange={(e) => set('bank_account', e.target.value)}
              />
            </FormField>
            <FormField label="Transaction reference" htmlFor="expense-transaction">
              <TextInput
                id="expense-transaction"
                placeholder="e.g. TXN9827364"
                value={form.transaction_reference}
                onChange={(e) => set('transaction_reference', e.target.value)}
              />
            </FormField>
          </FormGrid>
        )}

        {form.payment_method === 'upi' && (
          <FormField label="UPI reference ID" htmlFor="expense-upi">
            <TextInput
              id="expense-upi"
              placeholder="e.g. UPI9847291823"
              value={form.upi_reference_id}
              onChange={(e) => set('upi_reference_id', e.target.value)}
            />
          </FormField>
        )}

        {form.payment_method === 'cheque' && (
          <FormGrid>
            <FormField label="Cheque number" htmlFor="expense-cheque">
              <TextInput
                id="expense-cheque"
                placeholder="e.g. CHQ-98273"
                value={form.cheque_number}
                onChange={(e) => set('cheque_number', e.target.value)}
              />
            </FormField>
            <FormField label="Bank name" htmlFor="expense-bank-name">
              <TextInput
                id="expense-bank-name"
                placeholder="e.g. Federal Bank"
                value={form.bank_name}
                onChange={(e) => set('bank_name', e.target.value)}
              />
            </FormField>
          </FormGrid>
        )}

        <div className="expense-form-section-title">Fund, project &amp; approval</div>
        <FormGrid>
          <FormField
            label="Fund / account"
            htmlFor="expense-fund"
            required
            error={errors.fund_id}
            hint={selectedFund?.type === 'restricted' ? 'Restricted fund – use only for its stated purpose.' : undefined}
          >
            <SelectInput
              id="expense-fund"
              value={form.fund_id}
              invalid={Boolean(errors.fund_id)}
              onChange={(e) => {
                set('fund_id', e.target.value);
                clearError('fund_id');
              }}
            >
              <option value="">Select fund</option>
              {funds.map((fund) => (
                <option key={fund.id} value={fund.id} disabled={!fund.is_active && fund.id !== expense?.fund_ref_id}>
                  {fund.name}
                  {fund.type === 'restricted' ? ' (restricted)' : ''}
                  {!fund.is_active ? ' (inactive)' : ''}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField label="Project" htmlFor="expense-project" hint="Optional – links this expense to project reporting.">
            <SelectInput
              id="expense-project"
              value={form.project_id}
              onChange={(e) => {
                set('project_id', e.target.value);
                if (!e.target.value) set('campaign_id', '');
              }}
            >
              <option value="">Unassigned project</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                  {project.status === 'closed' ? ' (closed)' : ''}
                </option>
              ))}
            </SelectInput>
          </FormField>
        </FormGrid>

        <FormGrid>
          <FormField label="Campaign" htmlFor="expense-campaign" hint="Optional – enables campaign-wise expense comparison.">
            <SelectInput
              id="expense-campaign"
              value={form.campaign_id}
              onChange={(e) => set('campaign_id', e.target.value)}
            >
              <option value="">No campaign</option>
              {filteredCampaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.campaign_name}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField
            label="Status"
            htmlFor="expense-status"
            hint={isEditingApproved ? 'Approved records stay approved; edits are audited.' : undefined}
          >
            <SelectInput
              id="expense-status"
              value={form.status}
              disabled={isEditingApproved}
              onChange={(e) => set('status', e.target.value as 'pending' | 'approved')}
            >
              <option value="approved">Approved (counts in cashbook)</option>
              <option value="pending">Pending approval</option>
            </SelectInput>
          </FormField>
        </FormGrid>

        <FormField label="Attachment (receipt / bill URL or filename)" htmlFor="expense-attachment">
          <TextInput
            id="expense-attachment"
            placeholder="e.g. electricity-bill-august.pdf"
            value={form.attachment_url}
            onChange={(e) => set('attachment_url', e.target.value)}
          />
        </FormField>

        <FormField label="Notes / internal comments" htmlFor="expense-notes">
          <TextArea
            id="expense-notes"
            rows={3}
            placeholder="Optional context for the treasurer or auditor"
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        </FormField>

        {isEditingApproved && (
          <FormField
            label="Audit justification"
            htmlFor="expense-justification"
            required
            error={errors.justification}
            hint="Stored permanently in the audit log with your admin name."
          >
            <TextArea
              id="expense-justification"
              rows={3}
              placeholder="Why is this approved record being changed?"
              value={form.justification}
              invalid={Boolean(errors.justification)}
              onChange={(e) => {
                set('justification', e.target.value);
                clearError('justification');
              }}
            />
          </FormField>
        )}

        <div className="expense-form-tip">
          <Tag size={14} />
          <span>
            Expense number <strong>{expense?.expense_number || suggestedNumber}</strong> is assigned
            automatically. Only approved expenses affect the cashbook and project report.
          </span>
        </div>
      </form>
    </SidePanel>
  );
};

export default ExpenseFormPanel;
