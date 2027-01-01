import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Plus, ShieldCheck, Trash2, Edit2, ArrowRight, CalendarClock } from 'lucide-react';
import { modalOverlay, modalContent } from '../styles/constants';
import { CARD_PROGRAMS, MAX_CARD_PROGRAMS, FEES_CHECKED, cleanCardRecord, listedFee, feeOf, nextRenewal } from '../services/cardRewards';
import { LOYALTY_PROGRAMS } from '../services/loyaltyStatement';
import { BANK_LOGOS, AIRLINE_LOGOS } from '../data/airlineLogos';

const formatDay = (isoDate) => {
  const d = new Date(isoDate);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const formatIsoDay = (isoDay) => {
  const [y, m, d] = isoDay.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};
const feesChecked = new Date(`${FEES_CHECKED}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long' });
const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

// "Chase Sapphire Reserve": the issuer's name in front unless the card's name already has it.
const cardTitle = (program, name) => {
  if (program.earnsInto || program.generic) return name;
  const lead = program.short || program.issuer;
  return new RegExp(`^(${program.issuer}|${lead})\\b`, 'i').test(name) ? name : `${lead} ${name}`;
};

// The fee and how long until it is charged again.
const RenewalNote = ({ record }) => {
  const fee = feeOf(record);
  const renewal = nextRenewal(record.openedOn);
  const inDays = renewal && (renewal.days === 0 ? 'today' : renewal.days === 1 ? 'tomorrow' : `in ${renewal.days} days`);
  let tone = 'calm';
  let text;
  if (fee === 0) {
    text = <>No annual fee{renewal && <> · card anniversary {inDays}</>}</>;
  } else if (!renewal) {
    text = <>{fee !== null ? <><b>${fee.toLocaleString()}</b> annual fee. </> : 'Annual fee not set. '}Add the date you opened the card to see when it renews.</>;
  } else {
    tone = renewal.days <= 14 ? 'danger' : renewal.days <= 60 ? 'warn' : 'calm';
    text = (
      <>
        {fee !== null ? <><b>${fee.toLocaleString()}</b> annual fee renews </> : 'The card renews '}
        <b>{inDays}</b>, on {formatIsoDay(renewal.date)}. Decide before then whether to keep, downgrade or cancel it.
      </>
    );
  }
  return (
    <div className={`ff-renewal ff-renewal-${tone}`} data-card-renewal data-days={renewal ? renewal.days : ''}>
      <CalendarClock size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
      <span>{text}</span>
    </div>
  );
};

// Why the balance is typed and not fetched.
const NO_FETCH_NOTE = 'Banks and card issuers do not allow other websites to retrieve your card account automatically: '
  + 'their terms of use prohibit automated access and sharing your sign-in details with third parties. '
  + 'So LogBook never connects to your bank. You enter your points balance yourself, and never your full card number.';

const IssuerLogo = ({ id, cardName }) => {
  const logo = CARD_PROGRAMS[id].earnsInto ? AIRLINE_LOGOS[CARD_PROGRAMS[id].earnsInto] : BANK_LOGOS[id];
  if (!logo) {
    const initials = ((CARD_PROGRAMS[id].generic && cardName) || CARD_PROGRAMS[id].issuer).split(/[^A-Za-z]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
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

const CardDialog = ({ initial, onSave, onCancel }) => {
  const [programId, setProgramId] = useState(initial ? initial.program : 'chase');
  const [last4, setLast4] = useState(initial ? initial.last4 || '' : '');
  const [cardName, setCardName] = useState(initial ? initial.cardName : '');
  const [other, setOther] = useState(!!initial && !!initial.cardName && listedFee(initial.program, initial.cardName) === null);
  const [openedOn, setOpenedOn] = useState(initial ? initial.openedOn || '' : '');
  // The fee field holds only the user's own figure; blank means "use the listed fee".
  const [fee, setFee] = useState(initial && initial.annualFee !== null && initial.annualFee !== undefined
    && initial.annualFee !== listedFee(initial.program, initial.cardName) ? String(initial.annualFee) : '');
  const listed = listedFee(programId, cardName);
  // One list of specific cards: the value is "<programme>|<card>".
  const pickCard = (value) => {
    const [nextProgram, name] = value.split('|');
    if (!CARD_PROGRAMS[nextProgram]) { setCardName(''); setOther(false); setFee(''); return; }
    setProgramId(nextProgram);
    if (name === '__other') { setOther(true); setCardName(''); setFee(''); return; }
    setOther(false); setCardName(name); setFee('');
  };
  const picked = other ? `${programId}|__other` : (cardName ? `${programId}|${cardName}` : '');
  const [balance, setBalance] = useState(initial && initial.balance !== null ? String(initial.balance) : '');
  const program = CARD_PROGRAMS[programId];

  const submit = (e) => {
    e.preventDefault();
    const record = cleanCardRecord({ id: initial ? initial.id : undefined, program: programId, cardName, last4: /^\d{4}$/.test(last4) ? last4 : '', balance: balance === '' ? null : Number(balance), openedOn, annualFee: fee === '' ? null : Number(fee), updatedAt: new Date().toISOString() });
    if (record) onSave(record);
  };

  const field = { width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '8px', fontSize: '14px' };
  const label = { display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-2)', marginBottom: '4px' };

  return (
    <div style={modalOverlay} role="dialog" aria-modal="true" aria-labelledby="card-rewards-title" data-card-dialog>
      <form onSubmit={submit} style={{ ...modalContent, width: 'min(480px, 92vw)', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
        <h2 id="card-rewards-title" style={{ margin: '0 0 14px', fontSize: '20px', fontWeight: 600 }}>
          {initial ? 'Update your card' : 'Add a credit card'}
        </h2>

        <div style={{ display: 'grid', gap: '12px', marginBottom: '14px' }}>
          <div>
            <label style={label} htmlFor="card-product">Card</label>
            <select id="card-product" style={field} value={picked} required onChange={(e) => pickCard(e.target.value)}>
              <option value="">Choose your card…</option>
              {Object.values(CARD_PROGRAMS).filter(p => !p.generic).map(p => (
                <optgroup key={p.id} label={p.earnsInto ? `${p.issuer} cards · ${LOYALTY_PROGRAMS[p.earnsInto].name} (${p.bank})` : `${p.issuer} · ${p.name}`}>
                  {p.products.map(card => (
                    <option key={card.name} value={`${p.id}|${card.name}`}>
                      {cardTitle(p, card.name)} · {card.fee === 0 ? 'no annual fee' : `$${card.fee} a year`}
                    </option>
                  ))}
                  <option value={`${p.id}|__other`}>Another {p.issuer} card…</option>
                </optgroup>
              ))}
              <option value="other|__other">Other (a card that is not listed)…</option>
            </select>
          </div>
          {other && (
            <div>
              <label style={label} htmlFor="card-name">{program.generic ? 'Bank and card name (words only)' : 'Card name (words only)'}</label>
              <input id="card-name" style={field} value={cardName} maxLength={40} autoComplete="off"
                onChange={(e) => setCardName(e.target.value.replace(/\d/g, ''))} placeholder="e.g. Sapphire Preferred" required />
            </div>
          )}
          <div>
            <label style={label} htmlFor="card-last4">Last 4 digits (optional)</label>
            <input id="card-last4" style={{ ...field, maxWidth: '140px' }} value={last4} maxLength={4} inputMode="numeric" autoComplete="off" pattern="\d{4}"
              title="Four digits, or leave empty" onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1234" />
            <div style={{ fontSize: '11.5px', color: 'var(--text-3)', marginTop: '4px' }}>Only to tell your cards apart. Never the full number.</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={label} htmlFor="card-opened">Date opened</label>
              <input id="card-opened" style={field} type="date" min="1950-01-01" max={todayIso()} value={openedOn} onChange={(e) => setOpenedOn(e.target.value)} />
            </div>
            <div>
              <label style={label} htmlFor="card-fee">Annual fee (US$, optional)</label>
              <input id="card-fee" style={field} type="number" min="0" max="10000" step="1" inputMode="numeric"
                value={fee} onChange={(e) => setFee(e.target.value)}
                placeholder={listed !== null ? `Blank = ${listed === 0 ? 'no fee' : `$${listed}`}` : 'e.g. 95'} />
            </div>
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-3)', marginTop: '-6px' }} data-card-fee-note>
            {listed !== null
              ? <><b>Leave the fee blank to auto-detect it:</b> this card is listed at {listed === 0 ? 'no annual fee' : `$${listed} a year`} (looked up {feesChecked}). Type a number only if yours differs. </>
              : <>This card is not in the list, so its fee cannot be detected. Enter it to see it in the renewal reminder. </>}
            The fee is charged again each year on the date the card was opened.
          </div>
          {program.earnsInto ? (
            <div style={{ fontSize: '12.5px', color: 'var(--text-2)' }} data-card-direct-note>
              This card's {LOYALTY_PROGRAMS[program.earnsInto].unit} go straight to your {LOYALTY_PROGRAMS[program.earnsInto].name} account.
              Keep that balance on its card under Frequent Flyer & Hotels.
            </div>
          ) : (
            <div>
              <label style={label} htmlFor="card-balance">Balance ({program.unit})</label>
              <input id="card-balance" style={field} type="number" min="0" max="99999999" step="1" inputMode="numeric"
                value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="e.g. 120000" />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '10px', background: 'var(--tint-accent)', border: '1px solid var(--tint-accent-border)', borderRadius: '10px', padding: '10px 12px', marginBottom: '16px', fontSize: '12.5px', color: 'var(--accent-text)', lineHeight: 1.5 }}>
          <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
          <div>
            <strong>Never enter a full card number here.</strong> LogBook keeps only the programme, the card's name, its last
            four digits if you add them, the date
            you opened it, its annual fee and the points balance you type. Banks do not allow other websites to retrieve your card account automatically, so LogBook never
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
  const mine = (loyaltyPrograms || []).map(p => p.program);
  const canAdd = list.length < MAX_CARD_PROGRAMS;

  const toggle = () => setExpanded(v => { try { localStorage.setItem('cardRewardsExpanded', String(!v)); } catch (e) { /* ignore */ } return !v; });
  const save = async (record) => {
    const next = list.some(c => c.id === record.id) ? list.map(c => (c.id === record.id ? record : c)) : [...list, record];
    if (await onChange(next)) setDialog(null);
  };
  const remove = async (record) => {
    if (await confirmRemove(CARD_PROGRAMS[record.program])) onChange(list.filter(c => c.id !== record.id));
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
              <Plus size={14} /> Add card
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
            const linked = program.earnsInto ? (loyaltyPrograms || []).find(lp => lp.program === program.earnsInto) : null;
            const shownBalance = program.earnsInto ? (linked ? linked.balance : null) : record.balance;
            const partners = program.partners.filter(id => LOYALTY_PROGRAMS[id]);
            const ordered = [...partners.filter(id => mine.includes(id)), ...partners.filter(id => !mine.includes(id))];
            return (
              <div key={record.id} className="card ff-card" data-card-rewards-card={record.program}>
                <div className="ff-card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <IssuerLogo id={program.id} cardName={record.cardName} />
                    <div style={{ minWidth: 0 }}>
                      <div className="stat-label">{program.earnsInto ? `${LOYALTY_PROGRAMS[program.earnsInto].name} · ${program.bank}` : program.name}</div>
                      <div style={{ fontSize: '15px', fontWeight: 700, marginTop: '2px' }} data-card-name>
                        {record.cardName ? cardTitle(program, record.cardName) : program.issuer}
                        {record.last4 && <span className="num" style={{ color: 'var(--text-3)', fontWeight: 500 }}> ····{record.last4}</span>}
                      </div>
                    </div>
                  </div>
                  {feeOf(record) !== null && (
                    <span className="tag tag-biz" data-card-fee>{feeOf(record) === 0 ? 'No fee' : `$${feeOf(record).toLocaleString()} / yr`}</span>
                  )}
                </div>

                <div className="stat-hero-value headline-number num" style={{ fontSize: '32px', margin: '8px 0 2px' }}>
                  {shownBalance !== null && shownBalance !== undefined ? shownBalance.toLocaleString() : '—'}
                  <small style={{ WebkitTextFillColor: 'var(--text-3)' }}>{linked ? LOYALTY_PROGRAMS[program.earnsInto].unit : program.unit}</small>
                </div>
                <div className="stat-sub" style={{ whiteSpace: 'normal' }}>
                  {program.earnsInto
                    ? (linked ? `Your ${LOYALTY_PROGRAMS[program.earnsInto].name} balance` : `Add ${LOYALTY_PROGRAMS[program.earnsInto].name} under Frequent Flyer & Hotels to see the balance`)
                    : `Updated ${formatDay(record.updatedAt)}`}
                </div>
                <RenewalNote record={record} />

                {program.earnsInto ? (
                  <div className="ff-activity" data-card-direct>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <ArrowRight size={12} /> Earns {LOYALTY_PROGRAMS[program.earnsInto].name} {LOYALTY_PROGRAMS[program.earnsInto].unit} directly. Issued by {program.bank}.
                    </div>
                  </div>
                ) : program.partners.length > 0 && (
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
                )}

                <div className="ff-actions">
                  {program.accountUrl && (
                    <a className="btn btn-soft btn-sm" href={program.accountUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={13} /> Go to my account
                    </a>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog({ initial: record })} data-card-update>
                    <Edit2 size={13} /> Update
                  </button>
                  <button type="button" className="icon-btn icon-btn-danger" style={{ marginLeft: 'auto' }} title="Remove this card"
                    aria-label="Remove this card" onClick={() => remove(record)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {dialog && <CardDialog initial={dialog.initial} onSave={save} onCancel={() => setDialog(null)} />}
    </section>
  );
};

export default CardRewardsSection;
