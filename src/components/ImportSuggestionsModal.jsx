import React, { useState, useRef } from 'react';
import { X, AlertCircle, Trash2, Check, Loader2, CheckCircle2 } from 'lucide-react';
import { modalOverlay, modalContent } from '../styles/constants';
import { formatDate } from '../utils/formatters';

const chip = (background, color) => ({
  fontSize: '11px', background, color, padding: '2px 8px', borderRadius: '10px', whiteSpace: 'nowrap',
});

const ImportSuggestionsModal = ({
  suggestedFlights,
  setSuggestedFlights,
  setShowImport,
  handleDeleteSuggestion,
  handleSaveOrImport,
  importSummary,
}) => {
  const [busyId, setBusyId] = useState(null);
  const [addedCount, setAddedCount] = useState(0);
  const [showLogged, setShowLogged] = useState(false);

  const loggedCount = suggestedFlights.filter(f => f.alreadyLogged).length;
  const visible = showLogged ? suggestedFlights : suggestedFlights.filter(f => !f.alreadyLogged);
  const found = importSummary ? importSummary.found : suggestedFlights.length;

  const add = async (f) => {
    if (busyId) return; // guards against double clicks adding the flight twice
    setBusyId(f.id);
    try {
      const ok = await handleSaveOrImport(f, true);
      if (ok) setAddedCount(n => n + (f.isRoundTrip ? 2 : 1));
    } finally {
      setBusyId(null);
    }
  };

  // Adds every flight that is not yet in the logbook, one after the other.
  const [bulk, setBulk] = useState(null); // { done, total, failed } while running, then the result
  const stopBulk = useRef(false);
  const toAdd = suggestedFlights.filter(f => !f.alreadyLogged);
  const addAll = async () => {
    if (busyId || toAdd.length === 0) return;
    const list = [...toAdd];
    stopBulk.current = false;
    setBusyId('__all');
    let failed = 0;
    try {
      for (let i = 0; i < list.length && !stopBulk.current; i++) {
        setBulk({ done: i, total: list.length, failed, running: true });
        let ok = false;
        try { ok = await handleSaveOrImport(list[i], true); } catch { ok = false; }
        if (ok) setAddedCount(n => n + (list[i].isRoundTrip ? 2 : 1));
        else failed += 1;
        setBulk({ done: i + 1, total: list.length, failed, running: true });
      }
    } finally {
      setBulk(prev => (prev ? { ...prev, failed, running: false, stopped: stopBulk.current } : null));
      setBusyId(null);
    }
  };

  const emptyState = () => {
    if (found === 0) {
      return (
        <div style={{textAlign:'center', padding:'30px', color:'var(--text-2)'}}>
          <AlertCircle size={40} style={{marginBottom:'15px', color:'var(--text-3)'}}/>
          <p style={{fontWeight:'500', marginBottom:'10px'}}>No flights found</p>
          <p style={{fontSize:'13px', color:'var(--text-3)', lineHeight:'1.5'}}>
            {importSummary && importSummary.source === 'paste'
              ? <>No flight could be read from that email.</>
              : importSummary
              ? <>We looked at {importSummary.emailsMatched} email{importSummary.emailsMatched === 1 ? '' : 's'} from airlines and travel sites in that period and none contained a flight we could read.</>
              : <>No flight emails were found in that period.</>}
            <br/>Try a wider date range, or add the flight manually.
          </p>
        </div>
      );
    }
    return (
      <div style={{textAlign:'center', padding:'30px', color:'var(--text-2)'}}>
        <CheckCircle2 size={40} style={{marginBottom:'15px', color:'var(--accent-text)'}}/>
        <p style={{fontWeight:'500', marginBottom:'10px'}}>
          {addedCount > 0 ? `All done — ${addedCount} flight${addedCount === 1 ? '' : 's'} added` : 'Nothing left to review'}
        </p>
        {loggedCount > 0 && !showLogged && (
          <p style={{fontSize:'13px', color:'var(--text-3)'}}>
            {loggedCount} flight{loggedCount === 1 ? ' is' : 's are'} already in your logbook.
          </p>
        )}
      </div>
    );
  };

  return (
    <div style={modalOverlay} role="dialog" aria-modal="true" aria-labelledby="import-title">
      <div style={{...modalContent, maxWidth: '650px'}}>
        <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'12px'}}>
          <h2 id="import-title" style={{margin: 0}}>Flights Found ({visible.length})</h2>
          <div style={{display: 'flex', gap: '10px', alignItems: 'center'}}>
            {bulk && bulk.running && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { stopBulk.current = true; }} data-add-all-stop>
                Stop
              </button>
            )}
            {toAdd.length > 0 && !(bulk && bulk.running) && (
              <button type="button" className="btn btn-primary btn-sm" onClick={addAll} disabled={!!busyId} data-add-all
                title="Add every flight in this list to your logbook without checking them one by one">
                Add all ({toAdd.length})
              </button>
            )}
            {suggestedFlights.length > 0 && (
              <button
                type="button"
                onClick={() => setSuggestedFlights([])}
                disabled={!!busyId}
                style={{ padding: '6px 12px', border: '1px solid hsla(0, 75%, 55%, 0.35)', background: 'var(--surface)', color: 'var(--danger-text)', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: '500' }}
              >
                Clear All
              </button>
            )}
            <button type="button" aria-label="Close" onClick={() => setShowImport(false)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex' }}>
              <X />
            </button>
          </div>
        </div>
        {bulk && (
          <div role="status" data-add-all-status style={{ margin: '0 0 10px', padding: '8px 12px', borderRadius: '8px', fontSize: '13px', background: 'var(--tint-accent)', border: '1px solid var(--tint-accent-border)', color: 'var(--accent-text)' }}>
            {bulk.running
              ? `Adding flight ${Math.min(bulk.done + 1, bulk.total)} of ${bulk.total}…`
              : `${bulk.done - bulk.failed} of ${bulk.total} added to your logbook.`
                + (bulk.failed ? ` ${bulk.failed} could not be added and ${bulk.failed === 1 ? 'is' : 'are'} still in the list.` : '')
                + (bulk.stopped ? ' Stopped before the end.' : '')}
          </div>
        )}

        {loggedCount > 0 && (
          <label style={{display:'flex', alignItems:'center', gap:'6px', fontSize:'12px', color:'var(--text-2)', marginBottom:'10px', cursor:'pointer'}}>
            <input type="checkbox" checked={showLogged} onChange={e => setShowLogged(e.target.checked)} />
            Show {loggedCount} flight{loggedCount === 1 ? '' : 's'} already in your logbook
          </label>
        )}

        {visible.length === 0 ? emptyState() : (
          <div style={{maxHeight: '450px', overflowY: 'auto'}}>
            {visible.map(f => {
              const dateUncertain = f.dateSource === 'email' || f.dateSource === 'inherited' || f.dateSource === 'none';
              const busy = busyId === f.id;
              return (
                <div key={f.id} style={{
                  padding:'15px', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between',
                  alignItems:'flex-start', gap:'12px',
                  background: f.alreadyLogged ? 'var(--surface)' : f.isRoundTrip ? 'hsla(138, 75%, 55%, 0.10)' : 'transparent',
                  opacity: f.alreadyLogged ? 0.75 : 1,
                }}>
                  <div style={{flex: 1, minWidth: 0}}>
                    <div style={{fontWeight:'bold', fontSize:'16px', marginBottom:'4px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap'}}>
                      {f.isRoundTrip ? (
                        <>
                          {f.origin} ⇄ {f.destination}
                          <span style={{ fontSize: '10px', background: '#19bd81', color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: '600' }}>
                            Round Trip
                          </span>
                        </>
                      ) : (
                        <>{f.origin} → {f.destination}</>
                      )}
                    </div>
                    <div style={{fontSize:'13px', color:'var(--text)', marginBottom:'6px'}}>
                      {f.isRoundTrip ? (
                        <>
                          <span>Outbound: {formatDate(f.date)}</span>
                          <span style={{marginLeft: '12px'}}>Return: {formatDate(f.returnDate)}</span>
                        </>
                      ) : (
                        f.date ? formatDate(f.date) : 'Date unknown'
                      )}
                      {f.flightNumber && <span style={{marginLeft:'10px', fontWeight:'500'}}>✈ {f.flightNumber}</span>}
                    </div>
                    <div style={{display:'flex', gap:'6px', flexWrap:'wrap', alignItems:'center'}}>
                      {f.airline && <span style={chip('hsla(190, 75%, 55%, 0.12)', 'var(--cyan-text)')}>{f.airline}</span>}
                      {f.aircraftType && f.aircraftType !== 'Unknown' && <span style={chip('var(--surface-2)', 'var(--text-2)')}>{f.aircraftType}</span>}
                      {f.source === 'json-ld' && <span style={chip('hsla(158, 75%, 55%, 0.12)', 'var(--accent-text)')}>✓ Verified</span>}
                      {dateUncertain && (
                        <span style={chip('hsla(40, 75%, 55%, 0.14)', 'var(--warn-text)')} title="The email did not state the travel date clearly. Check it after adding.">
                          Check date
                        </span>
                      )}
                      {f.alreadyLogged && <span style={chip('var(--surface-3)', 'var(--text-2)')}>Already in logbook</span>}
                    </div>
                  </div>
                  <div style={{display:'flex', gap:'8px', alignItems:'center'}}>
                    <button
                      type="button"
                      onClick={() => handleDeleteSuggestion(f.id)}
                      disabled={!!busyId}
                      title="Remove from list"
                      aria-label="Remove from list"
                      style={{ background: 'var(--surface)', color: 'var(--danger-text)', border: '1px solid hsla(0, 75%, 55%, 0.35)', padding: '8px 10px', borderRadius: '8px', cursor:'pointer', display:'flex', alignItems:'center' }}
                    >
                      <Trash2 size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => add(f)}
                      disabled={!!busyId}
                      style={{
                        background: f.isRoundTrip ? '#19bd81' : '#15c182', color: '#fff', border: 'none', padding: '10px 16px',
                        borderRadius: '8px', cursor: busyId ? 'wait' : 'pointer', display:'flex', alignItems:'center', gap:'6px',
                        fontWeight:'500', whiteSpace:'nowrap', opacity: busyId && !busy ? 0.5 : 1,
                      }}
                    >
                      {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                      {busy ? 'Adding…' : f.isRoundTrip ? 'Add Both' : 'Add'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div style={{marginTop:'15px', paddingTop:'15px', borderTop:'1px solid var(--border)', fontSize:'11px', color:'var(--text-3)', textAlign:'center', lineHeight: 1.6}}>
          {importSummary && importSummary.source === 'paste' && (
            <div>
              {importSummary.emailsOpened} email{importSummary.emailsOpened === 1 ? '' : 's'} read in your browser; nothing was uploaded.
              {importSummary.failedEmails > 0 && <span style={{color:'var(--warn-text)'}}> {importSummary.failedEmails} could not be read.</span>}
            </div>
          )}
          {importSummary && importSummary.source !== 'paste' && (
            <div>
              {importSummary.emailsOpened} flight email{importSummary.emailsOpened === 1 ? '' : 's'} read in your browser
              {importSummary.emailsSkipped > 0 && <>, {importSummary.emailsSkipped} unrelated email{importSummary.emailsSkipped === 1 ? '' : 's'} left unopened</>}.
              {(importSummary.failedEmails > 0 || importSummary.failedSearches > 0) && (
                <span style={{color:'var(--warn-text)'}}> {importSummary.failedEmails + importSummary.failedSearches} request{importSummary.failedEmails + importSummary.failedSearches === 1 ? '' : 's'} failed — run the scan again to retry.</span>
              )}
              {importSummary.truncated && (
                <span style={{color:'var(--warn-text)'}}> There were more emails than one scan covers — try a shorter date range to catch the rest.</span>
              )}
            </div>
          )}
          "Verified" means the details come from structured booking data in the email. Only flight details are kept; no email text is stored.
        </div>
      </div>
    </div>
  );
};

export default ImportSuggestionsModal;
