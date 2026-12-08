import React, { useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import { X } from 'lucide-react';

export interface SidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  quickActions?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'full';
  children: React.ReactNode;
  footer?: React.ReactNode;
  showCloseButton?: boolean;
  className?: string;
  closeOnOverlayClick?: boolean;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const getFocusable = (container: HTMLElement | null): HTMLElement[] => {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
};

export const SidePanel: React.FC<SidePanelProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  quickActions,
  size = 'lg',
  children,
  footer,
  showCloseButton = true,
  className = '',
  closeOnOverlayClick = true,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Lock body scroll, trap focus, close on Escape and restore focus on unmount.
  useEffect(() => {
    if (!isOpen) return undefined;

    previouslyFocused.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusFirst = () => {
      const focusable = getFocusable(panelRef.current);
      if (focusable.length > 0) {
        focusable[0].focus();
      } else {
        panelRef.current?.focus();
      }
    };
    // Wait for the portal contents to paint before moving focus.
    const focusTimer = window.setTimeout(focusFirst, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;

      const focusable = getFocusable(panelRef.current);
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (active === first || !panelRef.current?.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !panelRef.current?.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused.current?.focus?.();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && closeOnOverlayClick) {
      onClose();
    }
  };

  const getSizeClass = () => {
    switch (size) {
      case 'sm':
        return 'side-panel-size-sm';
      case 'md':
        return 'side-panel-size-md';
      case 'lg':
        return 'side-panel-size-lg';
      case 'full':
        return 'side-panel-size-full';
      default:
        return 'side-panel-size-lg';
    }
  };

  const panelJSX = (
    <div
      className="global-side-panel-overlay"
      onClick={handleOverlayClick}
      role="dialog"
      aria-modal="true"
    >
      <div
        ref={panelRef}
        className={`global-side-panel-container ${getSizeClass()} ${className}`}
        tabIndex={-1}
      >
        {/* STICKY HEADER */}
        <div className="side-panel-header">
          <div className="side-panel-header-main">
            {icon && <div className="modal-header-icon-box">{icon}</div>}
            <div className="side-panel-header-titles">
              <h3 className="modal-title-text">{title}</h3>
              {subtitle && <p className="modal-subtitle-text">{subtitle}</p>}
            </div>
          </div>

          <div className="side-panel-header-actions">
            {quickActions && <div className="side-panel-quick-actions">{quickActions}</div>}
            {showCloseButton && (
              <button
                type="button"
                className="modal-close-icon-btn"
                onClick={onClose}
                aria-label="Close Panel"
              >
                <X size={18} />
              </button>
            )}
          </div>
        </div>

        {/* SCROLLABLE INDEPENDENT BODY */}
        <div className="side-panel-body">{children}</div>

        {/* STICKY FOOTER (FOR FORMS & ACTIONS) */}
        {footer && <div className="side-panel-footer">{footer}</div>}
      </div>
    </div>
  );

  return ReactDOM.createPortal(panelJSX, document.body);
};

export default SidePanel;
