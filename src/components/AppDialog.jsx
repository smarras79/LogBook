import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, AlertCircle, CheckCircle, Info, Trash2 } from 'lucide-react';

// Site-styled replacement for the browser's alert() and confirm() boxes.
//
//   showAlert('Saved.', { tone: 'success' });
//   if (await showConfirm('This cannot be undone.', { title: 'Delete this flight?', danger: true })) …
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
  error:   { Icon: AlertCircle,   color: '#dc2626', bg: '#fef2f2', title: 'Something went wrong' },
  warning: { Icon: AlertTriangle, color: '#d97706', bg: '#fffbeb', title: 'Please check' },
  success: { Icon: CheckCircle,   color: '#16a34a', bg: '#f0fdf4', title: 'Done' },
  info:    { Icon: Info,          color: '#2563eb', bg: '#eff6ff', title: 'Good to know' },
  danger:  { Icon: Trash2,        color: '#dc2626', bg: '#fef2f2', title: 'Are you sure?' },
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

  if (!current) return null;
  const tone = TONES[current.tone] || TONES.warning;
  const { Icon } = tone;
  const isConfirm = current.kind === 'confirm';
  const title = current.title || tone.title;

  return (
    <div
      data-app-dialog={current.kind}
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100000,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
        fontFamily: 'sans-serif', // same as the rest of the site
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="app-dialog-title"
        aria-describedby="app-dialog-message"
        style={{
          background: '#fff', borderRadius: '20px', padding: '28px', width: '100%', maxWidth: '420px',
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
            <h2 id="app-dialog-title" style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 700, color: '#111' }}>
              {title}
            </h2>
            <p id="app-dialog-message" style={{
              margin: 0, fontSize: '14px', lineHeight: 1.5, color: '#555',
              whiteSpace: 'pre-line', overflowWrap: 'anywhere',
            }}>
              {current.message}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '24px', flexWrap: 'wrap' }}>
          {isConfirm && (
            <button type="button" onClick={() => close(false)}
              style={{ ...baseButton, background: '#fff', color: '#333', border: '1px solid #ddd' }}>
              {current.cancelLabel}
            </button>
          )}
          <button type="button" ref={primaryRef} onClick={() => close(true)}
            style={{
              ...baseButton, border: 'none', color: '#fff',
              background: isConfirm && current.danger ? '#dc2626' : '#000',
            }}>
            {isConfirm ? current.confirmLabel : current.okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default AppDialogHost;
