import React, { useRef, useState } from 'react';
import { ShieldCheck, Upload, FileText, X, Mail } from 'lucide-react';
import { modalOverlay, modalContent } from '../styles/constants';
import { rejectReason, MAX_EMAIL_FILES } from '../services/emailFileImportService';

// "Add flights from any email": paste the text of a booking email, or drop the
// email itself as a file. For mailboxes that cannot be linked like Gmail.
// Everything stays in this browser tab; see emailFileImportService.js.
const EmailPasteImportModal = ({ onCancel, onImport, onOutlook }) => {
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);   // [{ name, bytes }]
  const [notes, setNotes] = useState([]);   // files that could not be used, and why
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);

  const addFiles = async (fileList) => {
    const incoming = Array.from(fileList || []);
    const accepted = [];
    const problems = [];
    for (const file of incoming) {
      const reason = rejectReason(file);
      if (reason) { problems.push(`${file.name}: ${reason}`); continue; }
      try {
        accepted.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
      } catch (e) {
        problems.push(`${file.name}: could not be read`);
      }
    }
    setFiles(prev => {
      const merged = [...prev, ...accepted.filter(a => !prev.some(p => p.name === a.name && p.bytes.length === a.bytes.length))];
      if (merged.length > MAX_EMAIL_FILES) problems.push(`Only the first ${MAX_EMAIL_FILES} files are used.`);
      return merged.slice(0, MAX_EMAIL_FILES);
    });
    setNotes(problems);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
    else {
      const dropped = e.dataTransfer.getData('text/plain');
      if (dropped) setText(t => (t ? `${t}\n\n${dropped}` : dropped));
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy || (!text.trim() && files.length === 0)) return;
    setBusy(true);
    try { await onImport({ text, files }); } finally { setBusy(false); }
  };

  const nothing = !text.trim() && files.length === 0;

  return (
    <div style={modalOverlay} role="dialog" aria-modal="true" aria-labelledby="paste-import-title" data-paste-import>
      <form onSubmit={submit} style={{ ...modalContent, width: 'min(560px, 92vw)', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
        <h2 id="paste-import-title" style={{ margin: '0 0 6px 0', fontSize: '20px', fontWeight: 600 }}>Add flights from any email</h2>
        {onOutlook && (
          <div data-outlook-option style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', background: 'hsla(190, 75%, 55%, 0.10)', border: '1px solid hsla(190, 75%, 55%, 0.35)', borderRadius: '10px', padding: '12px', margin: '8px 0 14px 0' }}>
            <div style={{ flex: 1, minWidth: '200px', fontSize: '13px', color: 'var(--cyan-text)', lineHeight: 1.45 }}>
              <strong>Outlook, Hotmail, Live or Microsoft 365?</strong><br />
              Let LogBook find the flight emails in your mailbox, like the Gmail import.
            </div>
            <button type="button" onClick={onOutlook} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 14px', border: 'none', background: '#15a4c1', color: '#fff', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' }}>
              <Mail size={16} /> Search my Outlook mailbox
            </button>
          </div>
        )}
        <p style={{ margin: '0 0 14px 0', fontSize: '13px', color: 'var(--text)', lineHeight: 1.5 }}>
          {onOutlook ? 'Any other mailbox (Yahoo, iCloud, Proton, work mail…)' : 'For Outlook, Yahoo, iCloud, Proton or a work mailbox'}: open the booking confirmation,
          copy its text and paste it here, or drop the saved email file (.eml).
        </p>

        <div style={{ display: 'flex', gap: '10px', background: 'hsla(138, 75%, 55%, 0.10)', border: '1px solid hsla(158, 75%, 55%, 0.35)', borderRadius: '10px', padding: '12px', marginBottom: '14px', fontSize: '12.5px', color: 'var(--accent-text)', lineHeight: 1.5 }}>
          <ShieldCheck size={20} style={{ flexShrink: 0, marginTop: '1px' }} />
          <div>
            What you paste or drop is read <strong>only inside this browser</strong> and is never uploaded.
            Only the flight details (route, date, flight number, airline, aircraft) are kept; names,
            prices and payment details are discarded with the text.
          </div>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          style={{ border: `2px dashed ${dragging ? '#30c9e8' : 'var(--surface-3)'}`, background: dragging ? 'hsla(190, 75%, 55%, 0.10)' : 'var(--surface)', borderRadius: '12px', padding: '10px', marginBottom: '12px' }}
        >
          <label htmlFor="paste-import-text" style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>Email text</label>
          <textarea
            id="paste-import-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the booking confirmation here…"
            rows={7}
            autoFocus
            style={{ width: '100%', boxSizing: 'border-box', padding: '10px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '13px', fontFamily: 'inherit', resize: 'vertical' }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '8px', flexWrap: 'wrap', fontSize: '12.5px', color: 'var(--text-2)' }}>
            <button type="button" onClick={() => picker.current && picker.current.click()} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 12px', border: '1px solid var(--border)', background: 'var(--surface)', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '12.5px', color: 'var(--text)' }}>
              <Upload size={14} /> Choose email files
            </button>
            <span>or drop .eml files here (up to {MAX_EMAIL_FILES})</span>
            <input
              ref={picker}
              type="file"
              multiple
              accept=".eml,.txt,.html,.htm,.mht,.mhtml,message/rfc822,text/plain,text/html"
              onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }}
              style={{ display: 'none' }}
              data-paste-import-files
            />
          </div>

          {files.length > 0 && (
            <ul style={{ listStyle: 'none', margin: '10px 0 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', background: 'var(--surface)', borderRadius: '6px', padding: '5px 8px' }}>
                  <FileText size={14} style={{ flexShrink: 0, color: 'var(--text)' }} />
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                  <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(prev => prev.filter((_, j) => j !== i))} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: 'var(--text-2)', display: 'flex' }}>
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {notes.length > 0 && (
          <div role="alert" style={{ color: 'var(--warn-text)', fontSize: '12.5px', marginBottom: '12px', lineHeight: 1.5 }}>
            {notes.map((n, i) => <div key={i}>{n}</div>)}
          </div>
        )}

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <button type="button" onClick={onCancel} style={{ padding: '10px 20px', border: '1px solid var(--border)', background: 'var(--surface)', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}>Cancel</button>
          <button type="submit" disabled={nothing || busy} style={{ padding: '10px 20px', border: 'none', background: '#29c7e7', color: '#fff', borderRadius: '8px', cursor: nothing || busy ? 'not-allowed' : 'pointer', fontWeight: 600, opacity: nothing || busy ? 0.6 : 1 }}>
            {busy ? 'Reading…' : 'Find flights'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default EmailPasteImportModal;
