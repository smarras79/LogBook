import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, AlertCircle, Check, CheckCircle, Info, Trash2 } from 'lucide-react';

// Site-styled replacement for the browser's alert() and confirm() boxes.
//
//   showAlert('Saved.', { tone: 'success' });
//   if (await showConfirm('This cannot be undone.', { title: 'Delete this flight?', danger: true })) …
//
//   showToast('Flight added', { detail: 'VCE → FRA · Dec 27, 2026' });
//
// <AppDialogHost /> is mounted once (src/index.jsx) and shows them one at a time.

let nextId = 1;
let queue = [];
const listeners = new Set();
const publish = () => listeners.forEach(fn => fn(queue));

const open = (dialog) => new Promise((resolve) => {
  queue = [...queue, { ...dialog, id: nextId++, resolve }];
  publish();
});

const TONES = {
  error:   { Icon: AlertCircle,   color: 'var(--danger-text)', bg: 'hsla(0, 80%, 60%, 0.12)', title: 'Something went wrong' },
  warning: { Icon: AlertTriangle, color: 'var(--warn-text)', bg: 'hsla(47, 75%, 55%, 0.10)', title: 'Please check' },
  success: { Icon: CheckCircle,   color: 'var(--accent-text)', bg: 'hsla(138, 75%, 55%, 0.10)', title: 'Done' },
  info:    { Icon: Info,          color: 'var(--cyan-text)', bg: 'hsla(190, 75%, 55%, 0.10)', title: 'Good to know' },
  danger:  { Icon: Trash2,        color: 'var(--danger-text)', bg: 'hsla(0, 80%, 60%, 0.12)', title: 'Are you sure?' },
};

// A message box with a single OK button. Resolves when it is closed.
export const showAlert = (message, { title, tone = 'warning', okLabel = 'OK' } = {}) =>
  open({ kind: 'alert', message, title, tone, okLabel });

// A question with Cancel / confirm buttons. Resolves to true or false.
export const showConfirm = (message, { title, danger = false, tone, confirmLabel, cancelLabel = 'Cancel' } = {}) =>
  open({
    kind: 'confirm', message, title, danger,
    tone: tone || (danger ? 'danger' : 'info'),
    confirmLabel: confirmLabel || (danger ? 'Delete' : 'OK'),
    cancelLabel,
  });

// A short confirmation that needs no answer ("Flight added"). It appears at the
// bottom of the screen and goes away by itself, so adding several flights in a
// row is not interrupted.
let toasts = [];
const toastListeners = new Set();
const publishToasts = () => toastListeners.forEach(fn => fn(toasts));
const dismissToast = (id) => {
  toasts = toasts.filter(t => t.id !== id);
  publishToasts();
};
export const showToast = (message, { detail = '', duration = 4000 } = {}) => {
  const id = nextId++;
  toasts = [...toasts, { id, message, detail }].slice(-3);
  publishToasts();
  setTimeout(() => dismissToast(id), duration);
};

const baseButton = {
  padding: '11px 22px', borderRadius: '10px', fontSize: '14px', fontWeight: 600,
  cursor: 'pointer', fontFamily: 'inherit', minWidth: '96px',
};

export function AppDialogHost() {
  const [dialogs, setDialogs] = useState(queue);
  const primaryRef = useRef(null);
  const current = dialogs[0];

  useEffect(() => {
    listeners.add(setDialogs);
    return () => { listeners.delete(setDialogs); };
  }, []);

  const close = (result) => {
    if (!current) return;
    queue = queue.filter(d => d.id !== current.id);
    publish();
    current.resolve(result);
  };

  const currentId = current ? current.id : null;
  useEffect(() => {
    if (currentId === null) return undefined;
    const previouslyFocused = document.activeElement;
    if (primaryRef.current) primaryRef.current.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(false);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  const toastStack = <ToastStack />;
  if (!current) return toastStack;
  const tone = TONES[current.tone] || TONES.warning;
  const { Icon } = tone;
  const isConfirm = current.kind === 'confirm';
  const title = current.title || tone.title;

  return (
    <>
    {toastStack}
    <div
      data-app-dialog={current.kind}
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100000,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
        fontFamily: 'inherit',
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="app-dialog-title"
        aria-describedby="app-dialog-message"
        style={{
          background: 'var(--surface)', borderRadius: '20px', padding: '28px', width: '100%', maxWidth: '420px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.25)', boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
          <div style={{
            flexShrink: 0, width: '44px', height: '44px', borderRadius: '50%', background: tone.bg,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Icon size={22} color={tone.color} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="app-dialog-title" style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 700, color: 'var(--text)' }}>
              {title}
            </h2>
            <p id="app-dialog-message" style={{
              margin: 0, fontSize: '14px', lineHeight: 1.5, color: 'var(--text)',
              whiteSpace: 'pre-line', overflowWrap: 'anywhere',
            }}>
              {current.message}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '24px', flexWrap: 'wrap' }}>
          {isConfirm && (
            <button type="button" onClick={() => close(false)}
              style={{ ...baseButton, background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}>
              {current.cancelLabel}
            </button>
          )}
          <button type="button" ref={primaryRef} onClick={() => close(true)}
            style={{
              ...baseButton, border: 'none', color: '#fff',
              background: isConfirm && current.danger ? '#db2424' : 'var(--surface-3)',
            }}>
            {isConfirm ? current.confirmLabel : current.okLabel}
          </button>
        </div>
      </div>
    </div>
    </>
  );
}

function ToastStack() {
  const [items, setItems] = useState(toasts);
  useEffect(() => {
    toastListeners.add(setItems);
    return () => { toastListeners.delete(setItems); };
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed', left: 0, right: 0, bottom: '24px', zIndex: 100001, pointerEvents: 'none',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', padding: '0 16px',
        fontFamily: 'inherit',
      }}
    >
      {items.map(t => (
        <div
          key={t.id}
          data-app-toast
          onClick={() => dismissToast(t.id)}
          style={{
            pointerEvents: 'auto', cursor: 'pointer', maxWidth: '100%', boxSizing: 'border-box',
            display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 18px 12px 14px',
            background: 'var(--surface-3)', color: 'var(--text)', borderRadius: '14px', fontSize: '14px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.25)', animation: 'app-toast-in 0.2s ease-out',
          }}
        >
          <div style={{
            flexShrink: 0, width: '28px', height: '28px', borderRadius: '50%', background: '#19bd81',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Check size={16} color="#fff" strokeWidth={3} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{t.message}</div>
            {t.detail && <div style={{ fontSize: '13px', color: 'var(--text-3)', marginTop: '2px' }}>{t.detail}</div>}
          </div>
        </div>
      ))}
      <style>{'@keyframes app-toast-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }'}</style>
    </div>
  );
}

export default AppDialogHost;
