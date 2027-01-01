import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { modalOverlay, modalContent } from '../styles/constants';

// Local-time YYYY-MM-DD (toISOString() would give the UTC date, which is
// "yesterday" in the morning east of Greenwich).
const localIso = (date) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const GmailDateRangeModal = ({ onCancel, onSearch, provider = 'gmail' }) => {
  const outlook = provider === 'outlook';
  const today = new Date();
  const threeYearsAgo = new Date(today.getFullYear() - 3, today.getMonth(), today.getDate());
  const [from, setFrom] = useState(localIso(threeYearsAgo));
  const [to, setTo] = useState(localIso(today));
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    if (!from || !to) return setError('Please select both a start and an end date.');
    if (from > to) return setError('The start date must be before the end date.');
    setError('');
    return onSearch({ from, to });
  };

  const field = { width: '100%', padding: '10px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', boxSizing: 'border-box' };
  const label = { display: 'block', marginBottom: '5px', fontSize: '13px', fontWeight: 600 };

  return (
    <div style={modalOverlay} role="dialog" aria-modal="true" aria-labelledby="gmail-range-title">
      <form onSubmit={submit} style={{ ...modalContent, maxWidth: '420px' }}>
        <h2 id="gmail-range-title" style={{ margin: '0 0 16px 0', fontSize: '20px', fontWeight: 600 }}>{outlook ? 'Find flights in Outlook' : 'Find flights in Gmail'}</h2>

        <div style={{ display: 'flex', gap: '10px', background: 'hsla(138, 75%, 55%, 0.10)', border: '1px solid hsla(158, 75%, 55%, 0.35)', borderRadius: '10px', padding: '12px', marginBottom: '18px', fontSize: '12.5px', color: 'var(--accent-text)', lineHeight: 1.5 }}>
          <ShieldCheck size={20} style={{ flexShrink: 0, marginTop: '1px' }} />
          <div>
            Your email is read <strong>only inside this browser</strong>, with read-only access that is
            {outlook ? ' discarded when the scan ends and expires by itself within the hour.' : ' handed back when the scan ends.'} Only emails that look like flight bookings are opened, and
            only the flight details (route, date, flight number, airline, aircraft) are kept. No email
            text, personal mail or payment information is stored or sent to FlightLog.
          </div>
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label htmlFor="gmail-from" style={label}>Emails received from</label>
          <input id="gmail-from" type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} style={field} />
        </div>
        <div style={{ marginBottom: '16px' }}>
          <label htmlFor="gmail-to" style={label}>to</label>
          <input id="gmail-to" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} style={field} />
        </div>
        {error && <div role="alert" style={{ color: 'var(--danger-text)', fontSize: '13px', marginBottom: '12px' }}>{error}</div>}

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <button type="button" onClick={onCancel} style={{ padding: '10px 20px', border: '1px solid var(--border)', background: 'var(--surface)', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}>Cancel</button>
          <button type="submit" style={{ padding: '10px 20px', border: 'none', background: outlook ? '#15a4c1' : '#35cbe9', color: '#fff', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}>Search</button>
        </div>
      </form>
    </div>
  );
};

export default GmailDateRangeModal;
