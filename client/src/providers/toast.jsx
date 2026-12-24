/*
 * client/src/providers/toast.jsx
 * Short confirmation messages ("Comment posted", live updates). They are
 * announced to screen readers through an aria-live region.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CircleCheck, Info, Radio, TriangleAlert, X } from 'lucide-react';

const ToastContext = createContext(null);
const ICONS = { success: CircleCheck, error: TriangleAlert, info: Info, live: Radio };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const counter = useRef(0);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback((toast) => {
    counter.current += 1;
    const id = counter.current;
    const item = { id, kind: 'success', duration: 4200, ...toast };
    setToasts((list) => [...list.slice(-3), item]);
    if (item.duration) setTimeout(() => dismiss(id), item.duration);
    return id;
  }, [dismiss]);

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICONS[t.kind] || Info;
          return (
            <div key={t.id} className={`toast toast--${t.kind}`}>
              <span className="toast__icon" aria-hidden="true"><Icon /></span>
              <div>
                <div className="toast__title">{t.title}</div>
                {t.text && <div className="toast__text">{t.text}</div>}
                {t.action}
              </div>
              <button type="button" className="icon-btn icon-btn--sm" onClick={() => dismiss(t.id)} aria-label="Dismiss">
                <X />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
