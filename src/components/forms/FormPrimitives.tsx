import React from 'react';

/**
 * Shared form primitives extracted from the Edit Payment Record drawer.
 * These intentionally render the existing global `.form-*` classes so the
 * Expenses module is visually identical to Payments without changing Payments.
 */

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  htmlFor,
  required,
  error,
  hint,
  className = '',
  style,
  children,
}) => (
  <div className={`form-group ${className}`} style={style}>
    <label htmlFor={htmlFor} className="form-label">
      {label} {required && <span className="text-danger">*</span>}
    </label>
    {children}
    {error ? (
      <span className="field-error-text" role="alert">⚠ {error}</span>
    ) : hint ? (
      <span className="form-hint-text">{hint}</span>
    ) : null}
  </div>
);

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

export const TextInput = React.forwardRef<HTMLInputElement, InputProps>(
  ({ invalid, className = '', ...props }, ref) => (
    <input
      ref={ref}
      className={`form-control ${invalid ? 'is-invalid' : ''} ${className}`.trim()}
      {...props}
    />
  )
);
TextInput.displayName = 'TextInput';

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean };

export const SelectInput = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ invalid, className = '', children, ...props }, ref) => (
    <select
      ref={ref}
      className={`form-control ${invalid ? 'is-invalid' : ''} ${className}`.trim()}
      {...props}
    >
      {children}
    </select>
  )
);
SelectInput.displayName = 'SelectInput';

type TextAreaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean };

export const TextArea = React.forwardRef<HTMLTextAreaElement, TextAreaProps>(
  ({ invalid, className = '', ...props }, ref) => (
    <textarea
      ref={ref}
      className={`form-control ${invalid ? 'is-invalid' : ''} ${className}`.trim()}
      {...props}
    />
  )
);
TextArea.displayName = 'TextArea';

export interface ToggleRowProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  helper?: string;
  disabled?: boolean;
}

/** Styled switch inside a rounded row card (replaces the tiny native checkbox). */
export const ToggleRow: React.FC<ToggleRowProps> = ({
  id,
  checked,
  onChange,
  title,
  helper,
  disabled,
}) => (
  <div className="toggle-row-card">
    <div className="toggle-row-text">
      <label htmlFor={id} className="toggle-row-title">{title}</label>
      {helper && <span className="toggle-row-helper">{helper}</span>}
    </div>
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={title}
      disabled={disabled}
      className={`toggle-switch ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-knob" />
    </button>
  </div>
);

export const FormGrid: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => <div className={`form-grid-2col ${className}`}>{children}</div>;
