import React from 'react';
import { Loader2 } from 'lucide-react';
import { modalOverlay, modalContent } from '../styles/constants';

const GmailImportProgressModal = ({ importProgress, onCancel }) => {
  return (
    <div style={modalOverlay}>
      <div style={{
        ...modalContent,
        maxWidth: '450px',
        textAlign: 'center'
      }}>
        <div style={{marginBottom: '25px'}}>
          <div style={{
            width: '60px',
            height: '60px',
            margin: '0 auto 20px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #35cbe9 0%, #34a853 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 0 0 rgba(66, 133, 244, 0.4)'
          }}>
            <Loader2 size={28} color="#fff" className="animate-spin" />
          </div>
          <h2 style={{margin: '0 0 8px 0', fontSize: '20px', fontWeight: '600'}}>
            {importProgress.phase === 'searching' ? `Searching ${importProgress.provider === 'outlook' ? 'Outlook' : 'Gmail'}...` : 'Analyzing Emails...'}
          </h2>
          <p style={{margin: 0, color: 'var(--text-2)', fontSize: '14px'}}>
            {importProgress.currentQueryText}
          </p>
        </div>

        {/* Progress Bar */}
        <div style={{
          background: 'var(--surface-2)',
          borderRadius: '10px',
          height: '12px',
          overflow: 'hidden',
          marginBottom: '15px'
        }}>
          <div style={{
            background: 'linear-gradient(90deg, #35cbe9 0%, #34a853 100%)',
            height: '100%',
            borderRadius: '10px',
            transition: 'width 0.3s ease',
            width: importProgress.phase === 'searching'
              ? `${(importProgress.currentQuery / (importProgress.totalQueries || 1)) * 100}%`
              : `${importProgress.totalEmails > 0 ? (importProgress.currentEmail / importProgress.totalEmails) * 100 : 0}%`
          }} />
        </div>

        {/* Progress Stats */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '15px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'hsla(190, 75%, 55%, 0.10)',
            padding: '12px',
            borderRadius: '10px'
          }}>
            <div style={{fontSize: '24px', fontWeight: '700', color: 'var(--cyan-text)'}}>
              {importProgress.phase === 'searching'
                ? `${importProgress.currentQuery}/${importProgress.totalQueries}`
                : `${importProgress.currentEmail}/${importProgress.totalEmails}`
              }
            </div>
            <div style={{fontSize: '11px', color: 'var(--text-2)', marginTop: '4px'}}>
              {importProgress.phase === 'searching' ? 'Searches' : 'Emails checked'}
            </div>
          </div>
          <div style={{
            background: 'hsla(138, 75%, 55%, 0.10)',
            padding: '12px',
            borderRadius: '10px'
          }}>
            <div style={{fontSize: '24px', fontWeight: '700', color: 'var(--accent-text)'}}>
              {importProgress.foundFlights}
            </div>
            <div style={{fontSize: '11px', color: 'var(--text-2)', marginTop: '4px'}}>
              Flights Found
            </div>
          </div>
        </div>

        {/* Percentage */}
        <div style={{
          fontSize: '13px',
          color: 'var(--text-3)'
        }}>
          {importProgress.phase === 'searching'
            ? `${Math.round((importProgress.currentQuery / (importProgress.totalQueries || 1)) * 100)}% complete`
            : importProgress.totalEmails > 0
              ? `${Math.round((importProgress.currentEmail / importProgress.totalEmails) * 100)}% complete`
              : 'Starting...'
          }
        </div>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            style={{ marginTop: '18px', padding: '8px 18px', border: '1px solid var(--border)', background: 'var(--surface)', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '13px', color: 'var(--text)' }}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
};

export default GmailImportProgressModal;
