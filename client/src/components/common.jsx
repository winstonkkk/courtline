/*
 * client/src/components/common.jsx
 * Small shared building blocks: loaders, empty and error states, form
 * fields, segmented controls, dialogs and drawers (with focus handling).
 */
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, LoaderCircle, RefreshCw, X } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

export function Loader({ label, className = '' }) {
  const { t } = useI18n();
  return (
    <div className={`loader ${className}`} role="status">
      <LoaderCircle className="spin" aria-hidden="true" />
      <span>{label || t('common.loading')}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="empty">
      {Icon && <span className="empty__icon" aria-hidden="true"><Icon /></span>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const { t, error: errorText } = useI18n();
  return (
    <EmptyState
      icon={CircleAlert}
      title={t('common.errorTitle')}
      text={errorText(error)}
      action={onRetry && (
        <button type="button" className="btn btn--quiet" onClick={onRetry}>
          <RefreshCw aria-hidden="true" /> {t('common.retry')}
        </button>
      )}
    />
  );
}

/** Label + control + hint + error, wired together with aria attributes. */
export function Field({ label, hint, error, children, id: givenId, className = '' }) {
  const autoId = useId();
  const id = givenId || autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field ${className}`}>
      <label className="field__label" htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? 'true' : undefined })}
      {hint && <span className="field__hint" id={hintId}>{hint}</span>}
      {error && (
        <span className="field__error" id={errorId}>
          <CircleAlert aria-hidden="true" /> {error}
        </span>
      )}
    </div>
  );
}

export function Segmented({ options, value, onChange, label, block = false, className = '' }) {
  return (
    <div className={`segmented ${block ? 'segmented--block' : ''} ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          title={o.title}
        >
          {o.icon && <o.icon aria-hidden="true" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keep keyboard focus inside a dialog, close on Escape, restore focus after. */
export function useFocusTrap(ref, onClose, active = true) {
  useEffect(() => {
    if (!active) return undefined;
    const previous = document.activeElement;
    const node = ref.current;
    const first = node && (node.querySelector('[data-autofocus]') || node.querySelector(FOCUSABLE));
    if (first) first.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !node) return;
      const items = [...node.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (previous && previous.focus) previous.focus();
    };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function ConfirmDialog({ title, text, confirmLabel, cancelLabel, danger = true, busy = false, onConfirm, onCancel }) {
  const ref = useRef(null);
  const titleId = useId();
  const { t } = useI18n();
  useFocusTrap(ref, onCancel);
  return createPortal(
    <>
      <div className="backdrop" onClick={onCancel} aria-hidden="true" />
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <h2 id={titleId}>{title}</h2>
        {text && <p className="muted">{text}</p>}
        <div className="dialog__actions">
          <button type="button" className="btn btn--quiet" onClick={onCancel} data-autofocus>
            {cancelLabel || t('common.cancel')}
          </button>
          <button type="button" className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`} onClick={onConfirm} disabled={busy}>
            {busy && <LoaderCircle className="spin" aria-hidden="true" />}
            {confirmLabel || t('common.delete')}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}

export function Drawer({ title, subtitle, onClose, children, footer, labelledBy }) {
  const ref = useRef(null);
  const titleId = useId();
  const { t } = useI18n();
  useFocusTrap(ref, onClose);
  return createPortal(
    <>
      <div className="backdrop" onClick={onClose} aria-hidden="true" />
      <div className="drawer" role="dialog" aria-modal="true" aria-labelledby={labelledBy || titleId} ref={ref}>
        <div className="drawer__head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p className="muted" style={{ marginTop: 4 }}>{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
            <X />
          </button>
        </div>
        <div className="drawer__body">{children}</div>
        {footer && <div className="drawer__foot">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}

/** Close a popover when clicking outside it or pressing Escape. */
export function useDismiss(ref, open, onClose) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
}
