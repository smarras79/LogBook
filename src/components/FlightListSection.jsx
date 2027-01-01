import React, { useState } from 'react';
import {
  Trash2, Edit2, Copy, ArrowLeftRight, Globe, Flag, Plane, Calendar,
  Users, CloudRain, Search, FileText, X, ChevronDown, ChevronRight, Award
} from 'lucide-react';
import { formatDate } from '../utils/formatters';
import { getFlightRadar24Url, getCarbonEstimate } from '../utils/flights';
import { getAirlineAlliance, getAirlineWebsite, isAirlineMatch } from '../utils/airlines';
import { ALLIANCE_STYLES, ALLIANCE_MEMBERS_DISPLAY } from '../data/airlines';
import { estimateFlightMiles } from '../services/milesEstimate';

const MAX_NOTES_LENGTH = 1000;

const getGoogleFlightsUrl = (origin, destination) =>
  `https://www.google.com/travel/flights?q=flights+from+${encodeURIComponent(origin)}+to+${encodeURIComponent(destination)}`;

const CLASS_ORDER = ['First', 'Business', 'Premium Economy', 'Economy'];
const CLASS_LABEL = {
  Economy: '🐔 Chicken class',
  'Premium Economy': '💺 Premium Economy',
  Business: '💼 Business',
  First: '👑 First',
};
const CLASS_TAG = { Economy: 'tag', 'Premium Economy': 'tag tag-pe', Business: 'tag tag-biz', First: 'tag tag-first' };

const tripMultiplier = (f) => (f.isRoundTrip ? 2 : 1);
const legCountOf = (f) => (f.legCount || 1) * tripMultiplier(f);
const milesOf = (f) => (f.distance || 0) * tripMultiplier(f);
const byDateDesc = (a, b) => String(b.f.date || '').localeCompare(String(a.f.date || ''));

// Every flight of a list of route groups, once each, newest first.
const rowsOf = (groups) => {
  const seen = new Set();
  const rows = [];
  for (const group of groups || []) {
    for (const f of group.flights || []) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      rows.push({ f, group });
    }
  }
  return rows.sort(byDateDesc);
};

const monthTitle = (key) => {
  if (!/^\d{4}-\d{2}$/.test(key)) return 'No date';
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

const summaryOf = (rows) => {
  const count = rows.reduce((sum, { f }) => sum + legCountOf(f), 0);
  const miles = rows.reduce((sum, { f }) => sum + milesOf(f), 0);
  return `${count} flight${count === 1 ? '' : 's'} · ${miles.toLocaleString()} mi`;
};

// The alliance of an airline, with the list of its member airlines on click.
const AllianceChip = ({ airline, dropdownId, openAllianceDropdown, setOpenAllianceDropdown }) => {
  const alliance = getAirlineAlliance(airline);
  const style = ALLIANCE_STYLES[alliance] || ALLIANCE_STYLES['Independent'];
  const members = ALLIANCE_MEMBERS_DISPLAY[alliance] || [];
  const hasList = alliance !== 'Independent' && members.length > 0;
  const isOpen = openAllianceDropdown === dropdownId;
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <span
        className="chip"
        role={hasList ? 'button' : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (hasList) setOpenAllianceDropdown(isOpen ? null : dropdownId);
        }}
        style={{ color: style.color, background: style.background, cursor: hasList ? 'pointer' : 'default' }}
        title={hasList ? `Click to see all ${alliance} members` : 'Independent airline'}
      >
        <span>{style.icon}</span>
        {alliance}
        {hasList && <ChevronDown size={11} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />}
      </span>
      {isOpen && hasList && (
        <div className="popover" onClick={(e) => e.stopPropagation()}>
          <div className="popover-head">
            <div style={{ fontWeight: 700, color: style.color, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>{style.icon}</span>{alliance}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-3)', marginTop: '2px' }}>{members.length} member airlines</div>
          </div>
          <div style={{ padding: '6px 0' }}>
            {members.map((member, mIdx) => {
              const isMatch = isAirlineMatch(airline, member);
              return (
                <div key={mIdx} className="popover-item" style={isMatch ? { background: style.background, color: style.color, fontWeight: 600 } : undefined}>
                  <span style={{ color: style.color }}>✈</span>
                  {member}
                  {isMatch && <span className="chip" style={{ marginLeft: 'auto', background: style.color, color: 'var(--bg)', fontSize: '9px', fontWeight: 700 }}>YOUR FLIGHT</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </span>
  );
};

const AirlineName = ({ airline }) => {
  const website = getAirlineWebsite(airline);
  return website
    ? <a className="ft-link" href={website} target="_blank" rel="noopener noreferrer" title={`Visit ${airline} website`}>{airline}</a>
    : <span>{airline}</span>;
};

const FlightListSection = ({
  flights, sortMode, setSortMode, sortedGroups,
  groupedByCountry, groupedByContinent,
  handleEditFlight, handleDeleteFlight, handleCopyFlight, handleReverseFlight,
  handleUpdateFlightNotes,
  flightMatches, flightMatchingOptIn, openAllianceDropdown, setOpenAllianceDropdown,
  loyaltyPrograms,
}) => {
  // Estimated miles earned per flight: shown when the user has a frequent-flyer card, and can be hidden.
  const hasPrograms = Array.isArray(loyaltyPrograms) && loyaltyPrograms.length > 0;
  const [showEarned, setShowEarned] = useState(() => { try { return localStorage.getItem('showEarnEstimates') !== 'false'; } catch (e) { return true; } });
  const toggleEarned = () => setShowEarned(v => { try { localStorage.setItem('showEarnEstimates', String(!v)); } catch (e) { /* ignore */ } return !v; });
  const [notesFlightId, setNotesFlightId] = useState(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [collapsed, setCollapsed] = useState({});

  const openNotes = (f) => {
    setNotesFlightId(f.id);
    setNotesDraft(f.notes || '');
  };

  const closeNotes = () => {
    setNotesFlightId(null);
    setNotesDraft('');
  };

  const saveNotes = () => {
    if (notesFlightId) {
      handleUpdateFlightNotes(notesFlightId, notesDraft);
    }
    closeNotes();
  };

  // Find the flight that has notes open (to show route info in modal title)
  const notesFlight = notesFlightId
    ? flights.find(f => f.id === notesFlightId)
    : null;

  // The same table serves the three orders; only the headings differ.
  let sections = [];
  if (sortMode === 'country') {
    sections = (groupedByCountry || []).map(({ country, groups }) => ({
      key: `country-${country}`, title: country, icon: <Flag size={12} />, rows: rowsOf(groups), routes: groups.length,
    }));
  } else if (sortMode === 'continent') {
    sections = (groupedByContinent || []).map(({ continent, groups }) => ({
      key: `continent-${continent}`, title: continent, icon: <Globe size={12} />, rows: rowsOf(groups), routes: groups.length,
    }));
  } else {
    const byMonth = new Map();
    for (const row of rowsOf(sortedGroups)) {
      const key = /^\d{4}-\d{2}/.test(row.f.date || '') ? row.f.date.slice(0, 7) : 'none';
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key).push(row);
    }
    sections = [...byMonth.entries()].map(([key, rows]) => ({
      key: `month-${key}`, title: monthTitle(key), icon: <Calendar size={12} />, rows,
    }));
  }

  const renderFlight = ({ f, group }, sectionKey) => {
    const legs = Array.isArray(f.legs) ? f.legs : [];
    const hasMultipleLegs = legs.length > 1;
    const rt = tripMultiplier(f);

    const legClasses = [...new Set(legs.map(leg => leg.serviceClass || 'Economy'))];
    const bestClass = hasMultipleLegs
      ? (CLASS_ORDER.find(c => legClasses.includes(c)) || 'Economy')
      : (f.serviceClass || 'Economy');
    const classText = hasMultipleLegs && legClasses.length > 1
      ? `${CLASS_LABEL[bestClass].split(' ')[0]} Mixed`
      : (CLASS_LABEL[bestClass] || CLASS_LABEL.Economy);

    const flightCO2 = hasMultipleLegs
      ? legs.reduce((sum, leg) => sum + Math.round(getCarbonEstimate(leg.distance || 0, leg.serviceClass || 'Economy')), 0)
      : getCarbonEstimate(f.distance || 0, f.serviceClass || 'Economy') * rt;
    const drivingCO2 = hasMultipleLegs ? (f.distance || 0) * 0.21 : (f.distance || 0) * 0.21 * rt;
    const co2Diff = drivingCO2 - flightCO2;

    const landmarks = (f.featuresCrossed && f.featuresCrossed.length > 0)
      ? f.featuresCrossed
      : (group && group.featuresCrossed) || [];

    const earned = hasPrograms && showEarned ? estimateFlightMiles(f, loyaltyPrograms) : null;

    const flightKey = `${f.flightNumber}_${f.date}`.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const matches = (flightMatchingOptIn && f.flightNumber && f.date && flightMatches && flightMatches[flightKey]) || [];

    return (
      <div key={`${sectionKey}-${f.id}`} className="ft-row" data-flight-row>
        <div className="ft-cell ft-date num">
          {formatDate(f.date)}
          {f.isRoundTrip && <div className="ft-dim">⇄ {formatDate(f.returnDate)}</div>}
        </div>

        <div className="ft-cell ft-route" title={`${f.originCity || f.origin} ${f.isRoundTrip ? '↔' : 'to'} ${f.destCity || f.destination}`}>
          <b>{f.origin}</b>
          <i />
          <em>{f.isRoundTrip ? <ArrowLeftRight size={13} /> : <Plane size={13} />}</em>
          <i />
          <b>{f.destination}</b>
          <a
            className="icon-btn"
            href={getGoogleFlightsUrl(f.origin, f.destination)}
            target="_blank"
            rel="noopener noreferrer"
            title="Search on Google Flights"
            aria-label="Search on Google Flights"
          >
            <Search size={13} />
          </a>
        </div>

        <div className="ft-cell ft-flight">
          {f.flightNumber ? (
            <a
              className="ft-link ft-strong"
              href={getFlightRadar24Url(f.flightNumber, f.date)}
              target="_blank"
              rel="noopener noreferrer"
              title={`View ${f.flightNumber} on FlightRadar24`}
            >
              {f.flightNumber}
            </a>
          ) : <span className="ft-dim">—</span>}
        </div>

        <div className="ft-cell ft-airline">
          {hasMultipleLegs ? (
            <span>{legs.length} legs{f.isRoundTrip ? ' × 2' : ''}</span>
          ) : (
            <>
              {f.airline && <AirlineName airline={f.airline} />}
              {f.airline && f.aircraftType && f.aircraftType !== 'Unknown' && ' · '}
              {f.aircraftType && f.aircraftType !== 'Unknown' && <span>{f.aircraftType}</span>}
            </>
          )}
        </div>

        <div className="ft-cell ft-distance num">
          <b>{milesOf(f).toLocaleString()} mi</b>
        </div>

        <div className="ft-cell ft-class">
          <span className={CLASS_TAG[bestClass] || 'tag'}>{classText}</span>
        </div>

        <div className="ft-cell ft-actions">
          <button type="button" className="icon-btn" style={f.notes ? { color: 'var(--accent-3)' } : undefined}
            title={f.notes ? 'View/edit notes' : 'Add notes'} aria-label="Notes" onClick={() => openNotes(f)}>
            <FileText size={14} />
          </button>
          <button type="button" className="icon-btn" title="Add return flight (reverse route)" aria-label="Reverse flight" onClick={() => handleReverseFlight(f)}>
            <ArrowLeftRight size={14} />
          </button>
          <button type="button" className="icon-btn" title="Duplicate this flight" aria-label="Copy flight" onClick={() => handleCopyFlight(f)}>
            <Copy size={14} />
          </button>
          <button type="button" className="icon-btn" title="Edit this flight" aria-label="Edit flight" onClick={() => handleEditFlight(f)}>
            <Edit2 size={14} />
          </button>
          <button type="button" className="icon-btn icon-btn-danger" title="Delete this flight" aria-label="Delete flight" onClick={() => handleDeleteFlight(f.id)}>
            <Trash2 size={14} />
          </button>
        </div>

        {/* Second line: everything else the logbook knows about the flight */}
        <div className="ft-sub">
          {f.isRoundTrip && <span className="chip chip-accent">🔄 ROUND TRIP</span>}
          {!hasMultipleLegs && f.airline && (
            <AllianceChip
              airline={f.airline}
              dropdownId={`alliance-${sectionKey}-${f.id}`}
              openAllianceDropdown={openAllianceDropdown}
              setOpenAllianceDropdown={setOpenAllianceDropdown}
            />
          )}
          <span className="chip chip-co2" title={`Flying: ${flightCO2} kg CO₂ | Driving: ${Math.round(drivingCO2)} kg CO₂`}>
            <CloudRain size={11} />
            {flightCO2} kg
            <span style={{ opacity: 0.8 }}>{co2Diff > 0 ? `(🚗+${Math.round(co2Diff)})` : `(🚗${Math.round(co2Diff)})`}</span>
          </span>
          {earned && (
            <span className="chip chip-earn" data-earn-estimate title={`Estimated ${earned.programName} ${earned.unit}. ${earned.note}`}>
              <Award size={11} />
              {earned.basis === 'award' ? `no ${earned.programName} ${earned.unit} (award)` : `≈ ${earned.miles.toLocaleString()} ${earned.programName} ${earned.unit === 'miles' ? 'mi' : earned.unit}`}
              {earned.basis === 'distance' && <span style={{ opacity: 0.75 }}>rough</span>}
            </span>
          )}
          {f.paymentAmount && (
            <span className="chip">
              {f.paymentType === 'miles' ? '✈️' : '💵'}
              {f.paymentType === 'miles'
                ? `${parseInt(f.paymentAmount).toLocaleString()} mi`
                : `$${parseFloat(f.paymentAmount).toLocaleString()}`}
            </span>
          )}
          {matches.length > 0 && (
            <span className="chip chip-accent" title={`Fellow passengers: ${matches.map(m => m.nickname).join(', ')}`}>
              <Users size={11} />
              {matches.length} fellow traveler{matches.length > 1 ? 's' : ''}
            </span>
          )}
          {f.notes && (
            <span className="ft-note" role="button" title="View/edit notes" onClick={() => openNotes(f)}>
              📝 {f.notes}
            </span>
          )}
        </div>

        {/* Every landmark along the route */}
        {landmarks.length > 0 && (
          <div className="ft-marks" data-landmarks>
            {landmarks.map(feat => (
              <span key={feat} className="chip chip-mark"><Globe size={10} /> {feat}</span>
            ))}
          </div>
        )}

        {/* Each leg of a trip with connections */}
        {hasMultipleLegs && (
          <div className="ft-legs">
            {legs.map((leg, legIdx) => (
              <div key={legIdx} className="ft-leg">
                <span className="ft-leg-no">{legIdx + 1}</span>
                <b>{leg.origin} → {leg.destination}</b>
                {leg.distance ? <span className="num ft-dim">{leg.distance.toLocaleString()} mi</span> : null}
                {leg.airline && <AirlineName airline={leg.airline} />}
                {leg.airline && (
                  <AllianceChip
                    airline={leg.airline}
                    dropdownId={`alliance-${sectionKey}-${f.id}-leg-${legIdx}`}
                    openAllianceDropdown={openAllianceDropdown}
                    setOpenAllianceDropdown={setOpenAllianceDropdown}
                  />
                )}
                {leg.aircraftType && leg.aircraftType !== 'Unknown' && <span className="ft-dim">{leg.aircraftType}</span>}
                <span className={CLASS_TAG[leg.serviceClass || 'Economy'] || 'tag'}>{CLASS_LABEL[leg.serviceClass || 'Economy'] || CLASS_LABEL.Economy}</span>
              </div>
            ))}
            <div className="ft-leg ft-dim">
              Total: {(f.distance || 0).toLocaleString()} mi{f.isRoundTrip ? ` each way · ${milesOf(f).toLocaleString()} mi round trip` : ''}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Flight List Header with Sort Options */}
      {flights.length > 0 && (
        <div className="section-head">
          <h3 style={{ cursor: 'default' }}>Your Flights</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            {hasPrograms && (
              <button type="button" className={`pill${showEarned ? ' on' : ''}`} aria-pressed={showEarned} onClick={toggleEarned}
                data-earn-toggle title="Show or hide the estimated miles each flight could have earned" style={{ marginRight: '10px' }}>
                <Award size={12} /> Miles earned (est.): {showEarned ? 'shown' : 'hidden'}
              </button>
            )}
            <span style={{ fontSize: '12px', color: 'var(--text-3)', marginRight: '2px' }}>Organize by:</span>
            {[
              { key: 'date', label: 'Date' },
              { key: 'country', label: 'Country' },
              { key: 'continent', label: 'Continent' },
            ].map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={`pill pill-${key}${sortMode === key ? ' on' : ''}`}
                aria-pressed={sortMode === key}
                onClick={() => setSortMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {flights.length > 0 && (
        <div className="card ft" data-flight-table data-sort={sortMode}>
          <div className="ft-row ft-head">
            <span>Date</span>
            <span>Route</span>
            <span>Flight</span>
            <span>Airline · Aircraft</span>
            <span style={{ textAlign: 'right' }}>Distance</span>
            <span>Class</span>
            <span />
          </div>
          {sections.map(section => {
            const isCollapsed = !!collapsed[section.key];
            return (
              <div key={section.key}>
                <div
                  className="ft-group"
                  role="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => setCollapsed({ ...collapsed, [section.key]: !isCollapsed })}
                >
                  <span className="ft-group-title">
                    {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    {section.icon}
                    {section.title}
                  </span>
                  <span>
                    {section.routes ? `${section.routes} route${section.routes > 1 ? 's' : ''} · ` : ''}
                    {summaryOf(section.rows)}
                  </span>
                </div>
                {!isCollapsed && section.rows.map(row => renderFlight(row, section.key))}
              </div>
            );
          })}
        </div>
      )}

      {/* Notes Modal */}
      {notesFlightId && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1100
        }}>
          <div style={{
            background: 'var(--surface)', padding: '28px', borderRadius: '20px',
            width: '480px', maxWidth: '95vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--text)' }}>
                  Flight Notes
                </h3>
                {notesFlight && (
                  <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-2)' }}>
                    {notesFlight.origin} → {notesFlight.destination} · {formatDate(notesFlight.date)}
                  </p>
                )}
              </div>
              <X size={20} style={{ cursor: 'pointer', color: 'var(--text-3)' }} onClick={closeNotes} />
            </div>
            <textarea
              value={notesDraft}
              onChange={e => setNotesDraft(e.target.value.slice(0, MAX_NOTES_LENGTH))}
              placeholder="Add personal notes about this flight…"
              style={{
                width: '100%', height: '180px', resize: 'vertical',
                border: '1px solid var(--border)', borderRadius: '10px',
                padding: '12px', fontSize: '14px', lineHeight: '1.5',
                fontFamily: 'inherit', color: 'var(--text)', outline: 'none',
                boxSizing: 'border-box'
              }}
              autoFocus
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px' }}>
              <span style={{ fontSize: '12px', color: notesDraft.length >= MAX_NOTES_LENGTH ? 'var(--danger-text)' : 'var(--text-3)' }}>
                {notesDraft.length} / {MAX_NOTES_LENGTH}
              </span>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  onClick={closeNotes}
                  style={{
                    padding: '8px 16px', borderRadius: '8px',
                    border: '1px solid var(--border)', background: 'var(--surface)',
                    color: 'var(--text-2)', fontSize: '13px', cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={saveNotes}
                  style={{
                    padding: '8px 20px', borderRadius: '8px',
                    border: 'none', background: '#3539e9',
                    color: '#fff', fontSize: '13px', fontWeight: '600', cursor: 'pointer'
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default FlightListSection;
