import React, { useState } from 'react';
import { BadgeCheck, ChevronDown, ChevronRight, ExternalLink, Eye, EyeOff, Plus, ShieldCheck, Trash2, Edit2, Check } from 'lucide-react';
import { modalOverlay, modalContent } from '../styles/constants';
import { AIRLINE_LOGOS, BANK_LOGOS } from '../data/airlineLogos';
import { cardProgramsFor } from '../services/cardRewards';
import { LOYALTY_PROGRAMS, MAX_LOYALTY_PROGRAMS, parseStatement, isInLogbook, cleanProgramRecord, allianceTierOf } from '../services/loyaltyStatement';

const formatDay = (isoDate) => {
  const d = new Date(`${String(isoDate).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};
const shortDay = (isoDate) => {
  const d = new Date(`${String(isoDate).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: '2-digit', month: 'short', day: 'numeric' });
};
const maskNumber = (n) => (n.length > 4 ? `•••• ${n.slice(-4)}` : n);

// Why the balance is typed or pasted and not fetched.
const NO_FETCH_NOTE = 'Airlines and hotel groups do not allow other websites to retrieve your loyalty account automatically: '
  + 'their terms of use prohibit automated access and sharing your password with third parties. '
  + 'So LogBook never connects to your airline or hotel account. You enter your details yourself, or paste your own statement.';

// The airline's logo mark on a white tile, so it reads the same in both styles.
const ProgramLogo = ({ id }) => {
  const logo = AIRLINE_LOGOS[id];
  if (!logo) {
    const initials = LOYALTY_PROGRAMS[id].airline.split(/[^A-Za-z]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    return <span className="ff-logo ff-logo-text" data-loyalty-logo aria-hidden="true">{initials}</span>;
  }
  return (
    <span className="ff-logo" data-loyalty-logo>
      <svg viewBox="0 0 24 24" width="26" height="26" role="img" aria-label={`${logo.title} logo`}>
        <path fill={logo.color} d={logo.path} />
      </svg>
    </span>
  );
};

// Add or update one programme: typed by hand, or read from a pasted statement.
const ProgramDialog = ({ initial, taken, onSave, onCancel }) => {
  const editing = !!initial;
  const firstFree = Object.keys(LOYALTY_PROGRAMS).find(id => !taken.includes(id)) || 'united';
  const [programId, setProgramId] = useState(initial ? initial.program : firstFree);
  const [memberNumber, setMemberNumber] = useState(initial ? initial.memberNumber : '');
  const [status, setStatus] = useState(initial ? initial.status : LOYALTY_PROGRAMS[firstFree].tiers[0]);
  const [balance, setBalance] = useState(initial && initial.balance !== null ? String(initial.balance) : '');
  const [activity, setActivity] = useState(initial ? initial.activity || [] : []);
  const [statement, setStatement] = useState('');
  const [readNote, setReadNote] = useState(null);
  const program = LOYALTY_PROGRAMS[programId];

  const readStatement = () => {
    const found = parseStatement(statement, editing ? programId : undefined);
    const nothing = found.balance === null && !found.status && found.activity.length === 0;
    if (nothing) {
      setReadNote({ ok: false, text: 'No balance, status or flights were found in this text. You can still fill in the fields by hand.' });
      return;
    }
    let target = programId;
    if (!editing && found.program && !taken.includes(found.program)) { target = found.program; setProgramId(target); }
    if (found.balance !== null) setBalance(String(found.balance));
    if (found.status && LOYALTY_PROGRAMS[target].tiers.includes(found.status)) setStatus(found.status);
    else if (target !== programId) setStatus(LOYALTY_PROGRAMS[target].tiers[0]);
    if (found.memberNumber && !memberNumber) setMemberNumber(found.memberNumber);
    if (found.activity.length > 0) setActivity(found.activity);
    const parts = [];
    if (found.balance !== null) parts.push(`balance ${found.balance.toLocaleString()} ${LOYALTY_PROGRAMS[target].unit}`);
    if (found.status) parts.push(`status ${found.status}`);
    parts.push(`${found.activity.length} flight line${found.activity.length === 1 ? '' : 's'}`);
    setReadNote({ ok: true, text: `Read: ${parts.join(', ')}.${found.skipped ? ` Other activity (${found.skipped} line${found.skipped === 1 ? '' : 's'}) was ignored.` : ''} Check the fields, then save.` });
    setStatement('');
  };

  const submit = (e) => {
    e.preventDefault();
    const record = cleanProgramRecord({ program: programId, memberNumber, status, balance: balance === '' ? null : Number(balance), activity, updatedAt: new Date().toISOString() });
    if (record) onSave(record);
  };

  const field = { width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '8px', fontSize: '14px' };
  const label = { display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-2)', marginBottom: '4px' };

  return (
    <div style={modalOverlay} role="dialog" aria-modal="true" aria-labelledby="loyalty-title" data-loyalty-dialog>
      <form onSubmit={submit} style={{ ...modalContent, width: 'min(540px, 92vw)', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
        <h2 id="loyalty-title" style={{ margin: '0 0 14px', fontSize: '20px', fontWeight: 600 }}>
          {editing ? `Update ${program.name}` : 'Add a loyalty programme'}
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px', marginBottom: '14px' }}>
          <div>
            <label style={label} htmlFor="loyalty-program">Programme</label>
            <select id="loyalty-program" style={field} value={programId} disabled={editing}
              onChange={(e) => { setProgramId(e.target.value); setStatus(LOYALTY_PROGRAMS[e.target.value].tiers[0]); }}>
              {[['Airlines', p => p.kind !== 'hotel'], ['Hotels', p => p.kind === 'hotel']].map(([group, belongs]) => (
                <optgroup key={group} label={group}>
                  {Object.values(LOYALTY_PROGRAMS).filter(belongs).map(p => (
                    <option key={p.id} value={p.id} disabled={!editing && taken.includes(p.id)}>{p.airline} · {p.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label style={label} htmlFor="loyalty-status">Status</label>
            <select id="loyalty-status" style={field} value={status} onChange={(e) => setStatus(e.target.value)}>
              {program.tiers.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label style={label} htmlFor="loyalty-number">Member number (optional)</label>
            <input id="loyalty-number" style={field} value={memberNumber} maxLength={20} autoComplete="off"
              onChange={(e) => setMemberNumber(e.target.value)} placeholder="e.g. AB123456" />
          </div>
          <div>
            <label style={label} htmlFor="loyalty-balance">Balance ({program.unit})</label>
            <input id="loyalty-balance" style={field} type="number" min="0" max="99999999" step="1" inputMode="numeric"
              value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="e.g. 84312" />
          </div>
        </div>

        <div style={{ border: '1px solid var(--border)', borderRadius: '12px', padding: '12px', marginBottom: '12px' }}>
          <label style={{ ...label, fontSize: '13px', color: 'var(--text)' }} htmlFor="loyalty-statement">Or read it from a statement</label>
          <p style={{ margin: '0 0 8px', fontSize: '12.5px', color: 'var(--text-2)', lineHeight: 1.5 }}>
            Open your account activity on the airline's or hotel's website (or a statement email), select the text, copy it and paste it here.
          </p>
          <textarea id="loyalty-statement" rows={5} value={statement} onChange={(e) => setStatement(e.target.value)}
            placeholder="Paste your account activity or statement here…"
            style={{ ...field, fontSize: '13px', fontFamily: 'inherit', resize: 'vertical' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-soft btn-sm" disabled={!statement.trim()} onClick={readStatement} data-loyalty-read>Read statement</button>
            {activity.length > 0 && <span style={{ fontSize: '12px', color: 'var(--text-3)' }}>{activity.length} flight line{activity.length === 1 ? '' : 's'} kept</span>}
          </div>
          {readNote && (
            <div role="status" data-loyalty-read-note style={{ marginTop: '8px', fontSize: '12.5px', lineHeight: 1.5, color: readNote.ok ? 'var(--accent-text)' : 'var(--warn-text)' }}>{readNote.text}</div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '10px', background: 'var(--tint-accent)', border: '1px solid var(--tint-accent-border)', borderRadius: '10px', padding: '10px 12px', marginBottom: '16px', fontSize: '12.5px', color: 'var(--accent-text)', lineHeight: 1.5 }}>
          <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
          <div>
            Airlines and hotel groups do not allow other websites to retrieve your loyalty account automatically, so
            LogBook never asks for your airline or hotel password and never signs in to those accounts.
            A pasted statement is read <strong>only inside this browser</strong>: the balance, the status and the flight
            lines are kept, and everything else (card purchases, transfers, names, addresses) is discarded.
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn btn-primary">Save</button>
        </div>
      </form>
    </div>
  );
};

// The user's frequent-flyer programmes, one card each.
const LoyaltySection = ({ programs, flights, cardPrograms, onChange, confirmRemove }) => {
  const myCards = (cardPrograms || []).map(c => c.program);
  const [expanded, setExpanded] = useState(() => { try { return localStorage.getItem('loyaltyExpanded') !== 'false'; } catch (e) { return true; } });
  const [dialog, setDialog] = useState(null); // null | { initial }
  const [shown, setShown] = useState({});     // programme id -> member number visible
  const list = programs || [];
  const taken = list.map(p => p.program);
  const canAdd = taken.length < Math.min(MAX_LOYALTY_PROGRAMS, Object.keys(LOYALTY_PROGRAMS).length);

  const toggle = () => setExpanded(v => { try { localStorage.setItem('loyaltyExpanded', String(!v)); } catch (e) { /* ignore */ } return !v; });
  const save = async (record) => {
    const next = taken.includes(record.program) ? list.map(p => (p.program === record.program ? record : p)) : [...list, record];
    if (await onChange(next)) setDialog(null);
  };
  const remove = async (record) => {
    const program = LOYALTY_PROGRAMS[record.program];
    if (await confirmRemove(program)) onChange(list.filter(p => p.program !== record.program));
  };

  return (
    <section data-loyalty style={{ marginBottom: '14px' }}>
      <div className="section-head">
        <h3 onClick={toggle}>
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />} Frequent Flyer &amp; Hotels
        </h3>
        {canAdd && (
          <span className="tip-host">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog({ initial: null })} data-loyalty-add
              aria-describedby="loyalty-add-tip">
              <Plus size={14} /> Add programme
            </button>
            <span className="tip" role="tooltip" id="loyalty-add-tip" data-loyalty-tip>{NO_FETCH_NOTE}</span>
          </span>
        )}
      </div>

      {expanded && list.length === 0 && (
        <div className="strip" style={{ color: 'var(--text-2)' }}>
          <span>Keep the balance and status of your airline and hotel loyalty programmes next to your flights.</span>
        </div>
      )}

      {expanded && list.length > 0 && (
        <div className="ff-grid">
          {list.map((record) => {
            const program = LOYALTY_PROGRAMS[record.program];
            if (!program) return null;
            const activity = record.activity || [];
            const matched = activity.filter(a => isInLogbook(a, flights)).length;
            const allianceTier = allianceTierOf(record.program, record.status);
            return (
              <div key={record.program} className="card ff-card" data-loyalty-card={record.program}>
                <div className="ff-card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <ProgramLogo id={program.id} />
                    <div style={{ minWidth: 0 }}>
                      <div className="stat-label">{program.airline}</div>
                      <div style={{ fontSize: '15px', fontWeight: 700, marginTop: '2px' }}>{program.name}</div>
                    </div>
                  </div>
                  <span className="tag" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><BadgeCheck size={12} /> {record.status}</span>
                </div>

                <div className="stat-hero-value headline-number num" style={{ fontSize: '32px', margin: '8px 0 2px' }} data-loyalty-balance>
                  {record.balance !== null && record.balance !== undefined ? record.balance.toLocaleString() : '—'}
                  <small style={{ WebkitTextFillColor: 'var(--text-3)' }}>{program.unit}</small>
                </div>
                <div className="ff-alliance" data-loyalty-alliance>
                  {allianceTier && allianceTier.tier
                    ? <>{record.status} counts as <b>{allianceTier.alliance} {allianceTier.tier}</b> on partner airlines</>
                    : (allianceTier && allianceTier.alliance
                      ? <>No {allianceTier.alliance} status at {record.status} level</>
                      : (program.kind === 'hotel' ? <>{record.status} status with {program.airline}</> : <>{program.airline} is not in an airline alliance</>))}
                </div>
                {cardProgramsFor(program.id).length > 0 && (
                  <div className="ff-transfer" data-loyalty-cards>
                    <span className="ff-transfer-label">Card points that transfer here</span>
                    <div className="ff-transfer-list">
                      {cardProgramsFor(program.id).map(card => {
                        const logo = BANK_LOGOS[card.id];
                        const have = myCards.includes(card.id);
                        return (
                          <span key={card.id} className={`ff-bank${have ? ' ff-bank-mine' : ''}`} data-loyalty-card-partner={card.id}
                            title={`${card.issuer} ${card.name}${have ? ' (you have this programme)' : ''}`}>
                            <span className="ff-bank-logo" aria-hidden="true">
                              {logo
                                ? <svg viewBox="0 0 24 24" width="13" height="13"><path fill={logo.color} d={logo.path} /></svg>
                                : card.issuer.split(/[^A-Za-z]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()}
                            </span>
                            {card.short || card.issuer}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="stat-sub" style={{ whiteSpace: 'normal' }}>
                  Updated {formatDay(record.updatedAt)}
                  {record.memberNumber && (
                    <>
                      {' · '}No. <span className="num">{shown[record.program] ? record.memberNumber : maskNumber(record.memberNumber)}</span>
                      {record.memberNumber.length > 4 && (
                        <button type="button" className="icon-btn" style={{ verticalAlign: 'middle', marginLeft: '2px' }}
                          aria-label={shown[record.program] ? 'Hide member number' : 'Show member number'}
                          onClick={() => setShown(s => ({ ...s, [record.program]: !s[record.program] }))}>
                          {shown[record.program] ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                      )}
                    </>
                  )}
                </div>

                {activity.length > 0 && (
                  <div className="ff-activity">
                    <div style={{ fontSize: '11.5px', color: 'var(--text-3)', marginBottom: '4px' }}>
                      Statement flights: {matched} of {activity.length} are in your logbook
                    </div>
                    {activity.slice(0, 4).map((a, i) => {
                      const inLog = isInLogbook(a, flights);
                      return (
                        <div key={i} className="ff-line">
                          <span className="ft-dim num">{shortDay(a.date)}</span>
                          <b>{[a.flight, a.route].filter(Boolean).join(' · ')}</b>
                          <span className="num" style={{ marginLeft: 'auto', color: a.miles !== null && a.miles < 0 ? 'var(--danger-text)' : 'var(--text-2)' }}>
                            {a.miles === null ? '' : `${a.miles > 0 ? '+' : ''}${a.miles.toLocaleString()}`}
                          </span>
                          <span title={inLog ? 'In your logbook' : 'Not in your logbook'} style={{ width: '14px', display: 'inline-flex', color: 'var(--accent)' }}>
                            {inLog && <Check size={13} />}
                          </span>
                        </div>
                      );
                    })}
                    {activity.length > 4 && <div style={{ fontSize: '11.5px', color: 'var(--text-3)', marginTop: '2px' }}>and {activity.length - 4} more</div>}
                  </div>
                )}

                <div className="ff-actions">
                  <a className="btn btn-soft btn-sm" href={program.accountUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={13} /> Go to my account
                  </a>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog({ initial: record })} data-loyalty-update>
                    <Edit2 size={13} /> Update
                  </button>
                  <button type="button" className="icon-btn icon-btn-danger" style={{ marginLeft: 'auto' }} title={`Remove ${program.name}`}
                    aria-label={`Remove ${program.name}`} onClick={() => remove(record)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {dialog && (
        <ProgramDialog initial={dialog.initial} taken={dialog.initial ? [] : taken} onSave={save} onCancel={() => setDialog(null)} />
      )}
    </section>
  );
};

export default LoyaltySection;
