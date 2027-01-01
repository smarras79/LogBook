import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Plus, ShieldCheck, Trash2, Edit2, ArrowRight } from 'lucide-react';
import { modalOverlay, modalContent } from '../styles/constants';
import { CARD_PROGRAMS, MAX_CARD_PROGRAMS, cleanCardRecord } from '../services/cardRewards';
import { LOYALTY_PROGRAMS } from '../services/loyaltyStatement';
import { BANK_LOGOS } from '../data/airlineLogos';

const formatDay = (isoDate) => {
  const d = new Date(isoDate);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

// Why the balance is typed and not fetched.
const NO_FETCH_NOTE = 'Banks and card issuers do not allow other websites to retrieve your card account automatically: '
  + 'their terms of use prohibit automated access and sharing your sign-in details with third parties. '
  + 'So LogBook never connects to your bank. You enter your points balance yourself, and never your card number.';

const IssuerLogo = ({ id }) => {
  const logo = BANK_LOGOS[id];
  if (!logo) {
    const initials = CARD_PROGRAMS[id].issuer.split(/[^A-Za-z]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    return <span className="ff-logo ff-logo-text" aria-hidden="true">{initials}</span>;
  }
  return (
    <span className="ff-logo">
      <svg viewBox="0 0 24 24" width="26" height="26" role="img" aria-label={`${logo.title} logo`}>
        <path fill={logo.color} d={logo.path} />
      </svg>
    </span>
  );
};

const CardDialog = ({ initial, taken, onSave, onCancel }) => {
  const editing = !!initial;
  const firstFree = Object.keys(CARD_PROGRAMS).find(id => !taken.includes(id)) || 'chase';
  const [programId, setProgramId] = useState(initial ? initial.program : firstFree);
  const [cardName, setCardName] = useState(initial ? initial.cardName : '');
  const [balance, setBalance] = useState(initial && initial.balance !== null ? String(initial.balance) : '');
  const program = CARD_PROGRAMS[programId];

  const submit = (e) => {
    e.preventDefault();
    const record = cleanCardRecord({ program: programId, cardName, balance: balance === '' ? null : Number(balance), updatedAt: new Date().toISOString() });
    if (record) onSave(record);
  };

  const field = { width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '8px', fontSize: '14px' };
  const label = { display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-2)', marginBottom: '4px' };

  return (
    <div style={modalOverlay} role="dialog" aria-modal="true" aria-labelledby="card-rewards-title" data-card-dialog>
      <form onSubmit={submit} style={{ ...modalContent, width: 'min(480px, 92vw)', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
        <h2 id="card-rewards-title" style={{ margin: '0 0 14px', fontSize: '20px', fontWeight: 600 }}>
          {editing ? `Update ${program.name}` : 'Add a card rewards programme'}
        </h2>

        <div style={{ display: 'grid', gap: '12px', marginBottom: '14px' }}>
          <div>
            <label style={label} htmlFor="card-program">Programme</label>
            <select id="card-program" style={field} value={programId} disabled={editing} onChange={(e) => setProgramId(e.target.value)}>
              {Object.values(CARD_PROGRAMS).map(p => (
                <option key={p.id} value={p.id} disabled={!editing && taken.includes(p.id)}>{p.issuer} · {p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={label} htmlFor="card-name">Card name (optional, words only)</label>
            <input id="card-name" style={field} value={cardName} maxLength={40} autoComplete="off"
              onChange={(e) => setCardName(e.target.value.replace(/\d/g, ''))} placeholder="e.g. Sapphire Preferred" />
          </div>
          <div>
            <label style={label} htmlFor="card-balance">Balance ({program.unit})</label>
            <input id="card-balance" style={field} type="number" min="0" max="99999999" step="1" inputMode="numeric"
              value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="e.g. 120000" />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', background: 'var(--tint-accent)', border: '1px solid var(--tint-accent-border)', borderRadius: '10px', padding: '10px 12px', marginBottom: '16px', fontSize: '12.5px', color: 'var(--accent-text)', lineHeight: 1.5 }}>
          <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
          <div>
            <strong>Never enter a card number here.</strong> LogBook keeps only the programme, the card's name and the points
            balance you type. Banks do not allow other websites to retrieve your card account automatically, so LogBook never
            asks for your bank sign-in and never connects to your bank.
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

// The user's card reward programmes, one card each, with where the points can go.
const CardRewardsSection = ({ cards, loyaltyPrograms, onChange, confirmRemove }) => {
  const [expanded, setExpanded] = useState(() => { try { return localStorage.getItem('cardRewardsExpanded') !== 'false'; } catch (e) { return true; } });
  const [dialog, setDialog] = useState(null);
  const list = cards || [];
  const taken = list.map(c => c.program);
  const mine = (loyaltyPrograms || []).map(p => p.program);
  const canAdd = taken.length < Math.min(MAX_CARD_PROGRAMS, Object.keys(CARD_PROGRAMS).length);

  const toggle = () => setExpanded(v => { try { localStorage.setItem('cardRewardsExpanded', String(!v)); } catch (e) { /* ignore */ } return !v; });
  const save = async (record) => {
    const next = taken.includes(record.program) ? list.map(c => (c.program === record.program ? record : c)) : [...list, record];
    if (await onChange(next)) setDialog(null);
  };
  const remove = async (record) => {
    if (await confirmRemove(CARD_PROGRAMS[record.program])) onChange(list.filter(c => c.program !== record.program));
  };

  return (
    <section data-card-rewards style={{ marginBottom: '14px' }}>
      <div className="section-head">
        <h3 onClick={toggle}>
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />} Credit Card Rewards
        </h3>
        {canAdd && (
          <span className="tip-host">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog({ initial: null })} data-card-add aria-describedby="card-add-tip">
              <Plus size={14} /> Add programme
            </button>
            <span className="tip" role="tooltip" id="card-add-tip" data-card-tip>{NO_FETCH_NOTE}</span>
          </span>
        )}
      </div>

      {expanded && list.length === 0 && (
        <div className="strip" style={{ color: 'var(--text-2)' }}>
          <span>Keep the points of your card reward programmes here and see which airline programmes they can be moved to.</span>
        </div>
      )}

      {expanded && list.length > 0 && (
        <div className="ff-grid">
          {list.map((record) => {
            const program = CARD_PROGRAMS[record.program];
            if (!program) return null;
            const partners = program.partners.filter(id => LOYALTY_PROGRAMS[id]);
            const ordered = [...partners.filter(id => mine.includes(id)), ...partners.filter(id => !mine.includes(id))];
            return (
              <div key={record.program} className="card ff-card" data-card-rewards-card={record.program}>
                <div className="ff-card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <IssuerLogo id={program.id} />
                    <div style={{ minWidth: 0 }}>
                      <div className="stat-label">{program.issuer}</div>
                      <div style={{ fontSize: '15px', fontWeight: 700, marginTop: '2px' }}>{program.name}</div>
                    </div>
                  </div>
                  {record.cardName && <span className="tag tag-biz">{record.cardName}</span>}
                </div>

                <div className="stat-hero-value headline-number num" style={{ fontSize: '32px', margin: '8px 0 2px' }}>
                  {record.balance !== null && record.balance !== undefined ? record.balance.toLocaleString() : '—'}
                  <small style={{ WebkitTextFillColor: 'var(--text-3)' }}>{program.unit}</small>
                </div>
                <div className="stat-sub" style={{ whiteSpace: 'normal' }}>Updated {formatDay(record.updatedAt)}</div>

                <div className="ff-activity">
                  <div style={{ fontSize: '11.5px', color: 'var(--text-3)', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <ArrowRight size={12} /> Can be moved to (check with {program.issuer}; partners change)
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                    {ordered.map(id => (
                      <span key={id} className={`chip${mine.includes(id) ? ' chip-accent' : ''}`} title={mine.includes(id) ? 'You have a card for this programme' : LOYALTY_PROGRAMS[id].airline}>
                        {LOYALTY_PROGRAMS[id].name}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="ff-actions">
                  <a className="btn btn-soft btn-sm" href={program.accountUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={13} /> Open my account
                  </a>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog({ initial: record })} data-card-update>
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

      {dialog && <CardDialog initial={dialog.initial} taken={dialog.initial ? [] : taken} onSave={save} onCancel={() => setDialog(null)} />}
    </section>
  );
};

export default CardRewardsSection;
