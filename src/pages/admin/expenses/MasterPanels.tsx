import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, FolderKanban, Save, Tag, Wallet } from 'lucide-react';
import { db } from '../../../services/db';
import type { ExpenseCategory, Fund, Project } from '../../../services/db';
import { SidePanel } from '../../../components/SidePanel';
import {
  FormField,
  FormGrid,
  SelectInput,
  TextArea,
  TextInput,
  ToggleRow,
} from '../../../components/forms/FormPrimitives';
import { CATEGORY_COLORS } from './constants';

const normalise = (value: string) => value.trim().toLowerCase();

export interface CategoryFormPanelProps {
  open: boolean;
  category: ExpenseCategory | null;
  categories: ExpenseCategory[];
  usageCount: number;
  onClose: () => void;
  onSaved: (message: string, created?: ExpenseCategory) => void;
}

export const CategoryFormPanel: React.FC<CategoryFormPanelProps> = ({
  open,
  category,
  categories,
  usageCount,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(CATEGORY_COLORS[0]);
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(category?.name || '');
    setDescription(category?.description || '');
    setColor(category?.color || CATEGORY_COLORS[0]);
    setIsActive(category?.is_active ?? true);
    setError('');
  }, [open, category]);

  const duplicate = useMemo(() => {
    const key = normalise(name);
    if (!key) return null;
    return (
      categories.find(
        (item) => item.id !== category?.id && normalise(item.name) === key
      ) || null
    );
  }, [categories, name, category?.id]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Category name is required.');
      return;
    }
    if (duplicate) {
      setError(`A category named “${duplicate.name}” already exists.`);
      return;
    }
    setIsSaving(true);
    try {
      if (category) {
        const updated = await db.expenseCategories.update(category.id, {
          name: name.trim(),
          description: description.trim() || null,
          color,
          is_active: isActive,
        });
        onSaved(`Category “${updated?.name || name.trim()}” updated`, updated || undefined);
      } else {
        const created = await db.expenseCategories.create({
          name: name.trim(),
          description: description.trim() || null,
          color,
          is_active: isActive,
        });
        onSaved(`Category “${created.name}” created`, created);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SidePanel
      isOpen={open}
      onClose={onClose}
      title={category ? 'Edit Expense Category' : 'Add Expense Category'}
      subtitle="Categories classify every disbursement and drive the spending breakdown."
      icon={<Tag size={20} />}
      size="md"
      footer={
        <>
          <button type="button" className="pill-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="category-form" className="pill-btn-primary" disabled={isSaving}>
            <Save size={15} /> {isSaving ? 'Saving…' : category ? 'Update Category' : 'Create Category'}
          </button>
        </>
      }
    >
      <form id="category-form" onSubmit={handleSubmit}>
        {error && (
          <div className="form-alert error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <FormField label="Category name" htmlFor="category-name" required error={duplicate ? 'Name already in use.' : ''}>
          <TextInput
            id="category-name"
            value={name}
            placeholder="e.g. Maintenance, Electricity"
            invalid={Boolean(duplicate)}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
          />
        </FormField>

        <FormField label="Description" htmlFor="category-description">
          <TextArea
            id="category-description"
            rows={3}
            placeholder="What kinds of expenses belong here?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </FormField>

        <FormField label="Colour" hint="Used as the category dot in tables, forms and exports.">
          <div className="color-swatch-grid">
            {CATEGORY_COLORS.map((option) => (
              <button
                key={option}
                type="button"
                className={`color-swatch ${color === option ? 'selected' : ''}`}
                style={{ background: option }}
                aria-label={`Select colour ${option}`}
                onClick={() => setColor(option)}
              />
            ))}
          </div>
        </FormField>

        <ToggleRow
          id="category-active"
          checked={isActive}
          onChange={setIsActive}
          title="Active category"
          helper="Inactive categories stay on historic records but cannot be chosen for new expenses."
        />

        {category && (
          <p className="form-hint-text margin-top-sm">
            {usageCount > 0
              ? `Used by ${usageCount} expense record(s). Categories with expenses cannot be deleted; deactivate instead.`
              : 'Not used yet — this category can still be deleted safely.'}
          </p>
        )}
      </form>
    </SidePanel>
  );
};

export interface FundFormPanelProps {
  open: boolean;
  fund: Fund | null;
  funds: Fund[];
  usageCount: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const FundFormPanel: React.FC<FundFormPanelProps> = ({
  open,
  fund,
  funds,
  usageCount,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<Fund['type']>('general');
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(fund?.name || '');
    setDescription(fund?.description || '');
    setType(fund?.type || 'general');
    setIsActive(fund?.is_active ?? true);
    setError('');
  }, [open, fund]);

  const duplicate = useMemo(() => {
    const key = normalise(name);
    if (!key) return null;
    return funds.find((item) => item.id !== fund?.id && normalise(item.name) === key) || null;
  }, [funds, name, fund?.id]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Fund name is required.');
      return;
    }
    if (duplicate) {
      setError(`A fund named “${duplicate.name}” already exists.`);
      return;
    }
    setIsSaving(true);
    try {
      if (fund) {
        await db.funds.update(fund.id, {
          name: name.trim(),
          description: description.trim() || null,
          type,
          is_active: isActive,
        });
        onSaved(`Fund “${name.trim()}” updated`);
      } else {
        await db.funds.create({
          name: name.trim(),
          description: description.trim() || null,
          type,
          is_active: isActive,
        });
        onSaved(`Fund “${name.trim()}” created`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save fund.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SidePanel
      isOpen={open}
      onClose={onClose}
      title={fund ? 'Edit Fund' : 'Add Fund'}
      subtitle="Funds group the Mahall’s money by purpose and restriction."
      icon={<Wallet size={20} />}
      size="md"
      footer={
        <>
          <button type="button" className="pill-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="fund-form" className="pill-btn-primary" disabled={isSaving}>
            <Save size={15} /> {isSaving ? 'Saving…' : fund ? 'Update Fund' : 'Create Fund'}
          </button>
        </>
      }
    >
      <form id="fund-form" onSubmit={handleSubmit}>
        {error && (
          <div className="form-alert error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
        <FormField label="Fund name" htmlFor="fund-name" required error={duplicate ? 'Name already in use.' : ''}>
          <TextInput
            id="fund-name"
            value={name}
            placeholder="e.g. Mosque Fund"
            invalid={Boolean(duplicate)}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
          />
        </FormField>
        <FormField label="Description" htmlFor="fund-description">
          <TextArea
            id="fund-description"
            rows={3}
            value={description}
            placeholder="What is this fund used for?"
            onChange={(e) => setDescription(e.target.value)}
          />
        </FormField>
        <FormGrid>
          <FormField label="Fund type" htmlFor="fund-type">
            <SelectInput id="fund-type" value={type} onChange={(e) => setType(e.target.value as Fund['type'])}>
              <option value="general">General</option>
              <option value="restricted">Restricted</option>
            </SelectInput>
          </FormField>
        </FormGrid>
        <ToggleRow
          id="fund-active"
          checked={isActive}
          onChange={setIsActive}
          title="Active fund"
          helper="Inactive funds remain on historic records but cannot be selected for new expenses."
        />
        {fund && (
          <p className="form-hint-text margin-top-sm">
            {usageCount > 0
              ? `Used by ${usageCount} expense record(s). Funds with expenses cannot be deleted; deactivate instead.`
              : 'Not used by any expense yet — this fund can be deleted safely.'}
          </p>
        )}
      </form>
    </SidePanel>
  );
};

export interface ProjectFormPanelProps {
  open: boolean;
  project: Project | null;
  projects: Project[];
  funds: Fund[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const ProjectFormPanel: React.FC<ProjectFormPanelProps> = ({
  open,
  project,
  projects,
  funds,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [fundId, setFundId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<Project['status']>('active');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(project?.name || '');
    setDescription(project?.description || '');
    setFundId(project?.fund_id || '');
    setStartDate(project?.start_date || '');
    setEndDate(project?.end_date || '');
    setStatus(project?.status || 'active');
    setError('');
  }, [open, project]);

  const duplicate = useMemo(() => {
    const key = normalise(name);
    if (!key) return null;
    return projects.find((item) => item.id !== project?.id && normalise(item.name) === key) || null;
  }, [projects, name, project?.id]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Project name is required.');
      return;
    }
    if (duplicate) {
      setError(`A project named “${duplicate.name}” already exists.`);
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setError('End date cannot be earlier than the start date.');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        fund_id: fundId || null,
        start_date: startDate || null,
        end_date: endDate || null,
        status,
      };
      if (project) {
        await db.projects.update(project.id, payload);
        onSaved(`Project “${payload.name}” updated`);
      } else {
        await db.projects.create(payload);
        onSaved(`Project “${payload.name}” created`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save project.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SidePanel
      isOpen={open}
      onClose={onClose}
      title={project ? 'Edit Project' : 'Add Project'}
      subtitle="Projects link campaigns, donations and expenses into one financial report."
      icon={<FolderKanban size={20} />}
      size="md"
      footer={
        <>
          <button type="button" className="pill-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="project-form" className="pill-btn-primary" disabled={isSaving}>
            <Save size={15} /> {isSaving ? 'Saving…' : project ? 'Update Project' : 'Create Project'}
          </button>
        </>
      }
    >
      <form id="project-form" onSubmit={handleSubmit}>
        {error && (
          <div className="form-alert error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
        <FormField label="Project name" htmlFor="project-name" required error={duplicate ? 'Name already in use.' : ''}>
          <TextInput
            id="project-name"
            value={name}
            placeholder="e.g. Mosque Renovation"
            invalid={Boolean(duplicate)}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
          />
        </FormField>
        <FormField label="Description" htmlFor="project-description">
          <TextArea
            id="project-description"
            rows={3}
            value={description}
            placeholder="Scope, purpose and expected outcome"
            onChange={(e) => setDescription(e.target.value)}
          />
        </FormField>
        <FormGrid>
          <FormField label="Linked fund" htmlFor="project-fund" hint="Used to describe the project in reports.">
            <SelectInput id="project-fund" value={fundId} onChange={(e) => setFundId(e.target.value)}>
              <option value="">No linked fund</option>
              {funds.map((fund) => (
                <option key={fund.id} value={fund.id}>
                  {fund.name}
                  {fund.type === 'restricted' ? ' (restricted)' : ''}
                </option>
              ))}
            </SelectInput>
          </FormField>
          <FormField label="Status" htmlFor="project-status">
            <SelectInput
              id="project-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as Project['status'])}
            >
              <option value="active">Active</option>
              <option value="closed">Closed</option>
            </SelectInput>
          </FormField>
        </FormGrid>
        <FormGrid>
          <FormField label="Start date" htmlFor="project-start">
            <TextInput
              id="project-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </FormField>
          <FormField label="End date" htmlFor="project-end">
            <TextInput id="project-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </FormField>
        </FormGrid>
      </form>
    </SidePanel>
  );
};
