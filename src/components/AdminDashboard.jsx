import React, { useState, useEffect, useCallback } from 'react';
import {
  X, Search, Trash2, Shield, ShieldOff, Ban, CheckCircle,
  Loader2, User, BarChart3, Plane,
  AlertTriangle, RefreshCw, Download, Calendar
} from 'lucide-react';
import {
  collection, getDocs, doc, updateDoc
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { deleteUserEverywhere } from '../services/adminService';
import { calculateUserStats } from '../utils/flights';

const ADMIN_EMAIL = 'simone.marras@gmail.com';

// ─── helpers ────────────────────────────────────────────────────────────────

const fmt = (n, digits = 0) =>
  typeof n === 'number' ? n.toLocaleString(undefined, { maximumFractionDigits: digits }) : '—';

const fmtDate = (iso) => {
  if (!iso) return '—';
  try {
    // A bare date ("2025-03-01") is a calendar day, not midnight UTC — otherwise
    // it shows as the previous day west of Greenwich.
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(iso);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
  } catch { return '—'; }
};

const pill = (label, color) => (
  <span style={{
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: '9999px',
    fontSize: '11px',
    fontWeight: '600',
    background: color.bg,
    color: color.text,
    border: `1px solid ${color.border}`
  }}>
    {label}
  </span>
);

// ─── sub-components ─────────────────────────────────────────────────────────

const StatBox = ({ label, value, color }) => (
  <div style={{
    background: 'var(--surface)',
    border: `1px solid color-mix(in srgb, ${color} 22%, transparent)`,
    borderLeft: `4px solid ${color}`,
    borderRadius: '10px',
    padding: '14px 18px',
    flex: '1 1 160px'
  }}>
    <div style={{ fontSize: '22px', fontWeight: '700', color }}>{value}</div>
    <div style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: '2px' }}>{label}</div>
  </div>
);

// Same look as the site-wide dialogs in AppDialog.jsx
const ConfirmDialog = ({ message, onConfirm, onCancel }) => (
  <div style={{
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', padding: '20px',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000
  }}>
    <div role="alertdialog" aria-modal="true" style={{
      background: 'var(--surface)', borderRadius: '20px', padding: '28px', boxSizing: 'border-box',
      maxWidth: '420px', width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.25)'
    }}>
      <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
        <div style={{
          flexShrink: 0, width: '44px', height: '44px', borderRadius: '50%', background: 'hsla(0, 80%, 60%, 0.12)',
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <AlertTriangle size={22} color="var(--danger-text)" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 700, color: 'var(--text)' }}>Are you sure?</h2>
          <p style={{ margin: 0, color: 'var(--text)', fontSize: '14px', lineHeight: 1.5 }}>{message}</p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '24px' }}>
        <button onClick={onCancel} style={{
          padding: '11px 22px', borderRadius: '10px', border: '1px solid var(--border)', minWidth: '96px',
          background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontSize: '14px', fontWeight: 600
        }}>Cancel</button>
        <button onClick={onConfirm} style={{
          padding: '11px 22px', borderRadius: '10px', border: 'none', minWidth: '96px',
          background: '#db2424', color: '#fff', cursor: 'pointer',
          fontSize: '14px', fontWeight: 600
        }}>Confirm</button>
      </div>
    </div>
  </div>
);

// ─── User detail drawer ──────────────────────────────────────────────────────

// ─── Main AdminDashboard ─────────────────────────────────────────────────────

const AdminDashboard = ({ authUser, onClose }) => {
  // the site owner; other admins can block, unblock and delete ordinary users
  const isOwner = authUser?.email === ADMIN_EMAIL && authUser?.emailVerified === true;
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState('createdAt');
  const [sortDir, setSortDir] = useState('desc');
  const [statusFilter, setStatusFilter] = useState('all'); // all | active | blocked | admin
  const [expandedUser, setExpandedUser] = useState(null);
  const [confirm, setConfirm] = useState(null); // { message, onConfirm }
  const [actionLoading, setActionLoading] = useState(null); // uid of user being acted on
  const [toast, setToast] = useState(null);
  const [permissionError, setPermissionError] = useState(false);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), type === 'error' ? 9000 : 3000);
  };

  // ── Fetch all users ──────────────────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setPermissionError(false);
    try {
      const [usersSnap, statsSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'publicStats')),
      ]);
      const emailByUid = {};
      statsSnap.docs.forEach(d => {
        if (d.data().email) emailByUid[d.id] = d.data().email;
      });
      const list = usersSnap.docs.map(d => ({ uid: d.id, ...d.data() }));
      // Each user controls their own document, so nothing in it is trusted:
      // one malformed logbook must not stop the list from loading.
      const enriched = list.map(u => {
        const flights = (Array.isArray(u.flights) ? u.flights : []).filter(f => f && typeof f === 'object')
          .map(f => (Array.isArray(f.legs) ? { ...f, legs: f.legs.filter(l => l && typeof l === 'object') } : { ...f, legs: undefined }));
        let stats;
        try { stats = calculateUserStats(flights); } catch (e) { stats = calculateUserStats([]); }
        return {
          ...u,
          flights,
          email: String(u.email || emailByUid[u.uid] || ''),
          nickname: typeof u.nickname === 'string' ? u.nickname : '',
          createdAt: typeof u.createdAt === 'string' ? u.createdAt : '',
          _stats: stats,
        };
      });
      setUsers(enriched);
    } catch (err) {
      console.error('Admin: failed to fetch users', err);
      if (err.code === 'permission-denied' || err.message?.includes('permission')) {
        setPermissionError(true);
      } else {
        showToast('Failed to load users: ' + err.message, 'error');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  // ── Actions ──────────────────────────────────────────────────────────────

  const updateUser = async (uid, data) => {
    const ref = doc(db, 'users', uid);
    await updateDoc(ref, data);
    setUsers(prev => prev.map(u => u.uid === uid ? { ...u, ...data } : u));
  };

  const handleBlock = (uid, currentlyBlocked) => {
    const action = currentlyBlocked ? 'unblock' : 'block';
    setConfirm({
      message: `Are you sure you want to ${action} this user? ${!currentlyBlocked ? 'They will be signed out the next time they open the app.' : ''}`,
      onConfirm: async () => {
        setConfirm(null);
        setActionLoading(uid);
        try {
          await updateUser(uid, {
            blocked: !currentlyBlocked,
            blockedAt: !currentlyBlocked ? new Date().toISOString() : null,
            blockedBy: !currentlyBlocked ? authUser.uid : null
          });
          showToast(`User ${action}ed successfully.`);
        } catch (err) {
          showToast('Action failed: ' + err.message, 'error');
        } finally {
          setActionLoading(null);
        }
      }
    });
  };

  const handleDelete = (uid, email) => {
    setConfirm({
      message: `Permanently delete "${email}"? Their logbook, leaderboard entry, passenger-finder entries, chats and sign-in account are removed and cannot be recovered. They could register again from scratch; to keep someone out, block them instead.`,
      onConfirm: async () => {
        setConfirm(null);
        setActionLoading(uid);
        try {
          const target = users.find(u => u.uid === uid) || { uid, flights: [] };
          const result = await deleteUserEverywhere(target);
          setUsers(prev => prev.filter(u => u.uid !== uid));
          if (expandedUser?.uid === uid) setExpandedUser(null);
          if (result.viaServer) {
            showToast(result.accountDeleted ? 'User deleted, including the sign-in account.' : 'User data deleted (there was no sign-in account left).');
          } else {
            showToast('Data deleted, but the sign-in account and chats remain: the server function is not deployed. Remove the account in Firebase → Authentication → Users.', 'error');
          }
        } catch (err) {
          const reason = String((err && err.message) || 'unknown error');
          showToast('Delete failed: ' + reason, 'error');
        } finally {
          setActionLoading(null);
        }
      }
    });
  };

  const handleToggleAdmin = (uid, email, isCurrentlyAdmin) => {
    if (email === ADMIN_EMAIL && isCurrentlyAdmin) {
      showToast('Cannot remove admin from the primary admin account.', 'error');
      return;
    }
    const action = isCurrentlyAdmin ? 'revoke admin from' : 'grant admin to';
    setConfirm({
      message: `${action.charAt(0).toUpperCase() + action.slice(1)} "${email}"?`,
      onConfirm: async () => {
        setConfirm(null);
        setActionLoading(uid);
        try {
          await updateUser(uid, { isAdmin: !isCurrentlyAdmin });
          showToast(`Admin ${isCurrentlyAdmin ? 'revoked' : 'granted'} successfully.`);
        } catch (err) {
          showToast('Action failed: ' + err.message, 'error');
        } finally {
          setActionLoading(null);
        }
      }
    });
  };

  // ── Sort / Filter ────────────────────────────────────────────────────────

  const toggleSort = (field) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  };

  const filtered = users.filter(u => {
    const q = search.toLowerCase();
    const matchSearch = !q || (u.email || '').toLowerCase().includes(q) || (u.nickname || '').toLowerCase().includes(q);
    const matchStatus =
      statusFilter === 'all' ? true :
      statusFilter === 'blocked' ? !!u.blocked :
      statusFilter === 'admin' ? !!u.isAdmin :
      !u.blocked;
    return matchSearch && matchStatus;
  }).sort((a, b) => {
    let va, vb;
    if (sortField === 'email') { va = a.email || ''; vb = b.email || ''; }
    else if (sortField === 'flights') { va = a._stats.totalFlights; vb = b._stats.totalFlights; }
    else if (sortField === 'miles') { va = a._stats.totalMiles; vb = b._stats.totalMiles; }
    else if (sortField === 'countries') { va = a._stats.uniqueCountries; vb = b._stats.uniqueCountries; }
    else { va = a.createdAt || ''; vb = b.createdAt || ''; }
    if (va < vb) return sortDir === 'asc' ? -1 : 1;
    if (va > vb) return sortDir === 'asc' ? 1 : -1;
    return 0;
  });

  // ── System summary ───────────────────────────────────────────────────────

  const totalFlights = users.reduce((s, u) => s + (u._stats?.totalFlights || 0), 0);
  const totalMiles = users.reduce((s, u) => s + (u._stats?.totalMiles || 0), 0);
  const blockedCount = users.filter(u => u.blocked).length;
  const adminCount = users.filter(u => u.isAdmin).length;

  // ── Sort header helper ───────────────────────────────────────────────────

  const SortIcon = ({ field }) => {
    if (sortField !== field) return <span style={{ color: 'var(--text-3)', marginLeft: '4px' }}>↕</span>;
    return <span style={{ color: 'var(--indigo-text)', marginLeft: '4px' }}>{sortDir === 'asc' ? '↑' : '↓'}</span>;
  };

  const thStyle = (field) => ({
    padding: '10px 12px',
    textAlign: 'left',
    fontSize: '11px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'var(--text-2)',
    cursor: 'pointer',
    userSelect: 'none',
    whiteSpace: 'nowrap',
    borderBottom: '2px solid var(--border)',
    background: 'var(--surface)'
  });

  // ── Export CSV ───────────────────────────────────────────────────────────

  const exportCsv = () => {
    const header = ['Email', 'Nickname', 'Joined', 'Flights', 'Miles', 'Countries', 'Airports', 'CO2_kg', 'Blocked', 'Admin', 'ContestOptIn'];
    const rows = users.map(u => [
      u.email || '',
      u.nickname || '',
      fmtDate(u.createdAt),
      u._stats.totalFlights,
      Math.round(u._stats.totalMiles),
      u._stats.uniqueCountries,
      u._stats.uniqueAirports,
      u._stats.totalCO2,
      u.blocked ? 'yes' : 'no',
      u.isAdmin ? 'yes' : 'no',
      u.contestOptIn ? 'yes' : 'no'
    ]);
    // Nicknames are user-chosen: neutralise spreadsheet formulas (=, +, -, @).
    const cell = (v) => {
      let text = String(v);
      if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = [header, ...rows].map(r => r.map(cell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flightlog-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <>
      {/* Overlay */}
      <div style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
        zIndex: 8000, overflowY: 'auto'
      }}>
        <div style={{
          minHeight: '100vh', padding: '24px',
          display: 'flex', flexDirection: 'column', alignItems: 'stretch'
        }}>
          <div style={{
            background: 'var(--surface)', borderRadius: '16px',
            maxWidth: '1100px', margin: '0 auto', width: '100%',
            boxShadow: '0 25px 60px rgba(0,0,0,0.25)',
            overflow: 'hidden'
          }}>
            {/* ─── Header ─── */}
            <div style={{
              background: 'linear-gradient(135deg, var(--surface-3) 0%, var(--surface-3) 100%)',
              padding: '24px 28px',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{
                  background: 'rgba(99,102,241,0.3)', borderRadius: '10px',
                  padding: '8px', display: 'flex'
                }}>
                  <Shield size={22} color="var(--cyan-text)" />
                </div>
                <div>
                  <h2 style={{ margin: 0, color: 'var(--text)', fontSize: '18px', fontWeight: '700' }}>Admin Dashboard</h2>
                  <p style={{ margin: 0, color: 'var(--text-3)', fontSize: '12px' }}>Logged in as {authUser?.email}</p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <button onClick={exportCsv} title="Export CSV" style={{
                  background: 'color-mix(in srgb, var(--ink) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--ink) 15%, transparent)',
                  color: 'var(--text-3)', borderRadius: '8px', padding: '8px 14px',
                  cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px'
                }}>
                  <Download size={14} /> Export CSV
                </button>
                <button onClick={fetchUsers} title="Refresh" style={{
                  background: 'color-mix(in srgb, var(--ink) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--ink) 15%, transparent)',
                  color: 'var(--text-3)', borderRadius: '8px', padding: '8px', cursor: 'pointer', display: 'flex'
                }}>
                  <RefreshCw size={16} />
                </button>
                <button onClick={onClose} style={{
                  background: 'color-mix(in srgb, var(--ink) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--ink) 15%, transparent)',
                  color: 'var(--text-3)', borderRadius: '8px', padding: '8px', cursor: 'pointer', display: 'flex'
                }}>
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* ─── Summary stats ─── */}
            <div style={{ padding: '20px 28px', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
              <StatBox label="Total Users" value={fmt(users.length)} color="var(--indigo-text)" />
              <StatBox label="Active Users" value={fmt(users.length - blockedCount)} color="var(--accent-text)" />
              <StatBox label="Blocked" value={fmt(blockedCount)} color="var(--danger-text)" />
              <StatBox label="Admins" value={fmt(adminCount)} color="var(--warn-text)" />
              <StatBox label="Total Flights Logged" value={fmt(totalFlights)} color="var(--cyan-text)" />
              <StatBox label="Total Miles" value={fmt(Math.round(totalMiles / 1000)) + 'k'} color="#8a5bf6" />
            </div>

            {/* ─── Filters ─── */}
            <div style={{
              padding: '0 28px 20px',
              display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center'
            }}>
              <div style={{ position: 'relative', flex: '1 1 220px' }}>
                <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
                <input
                  type="text"
                  placeholder="Search by email or nickname…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={{
                    width: '100%', padding: '9px 12px 9px 34px',
                    border: '1px solid var(--border)', borderRadius: '8px',
                    fontSize: '13px', outline: 'none', background: 'var(--surface)',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
              {['all', 'active', 'blocked', 'admin'].map(f => (
                <button key={f} onClick={() => setStatusFilter(f)} style={{
                  padding: '8px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: '600',
                  cursor: 'pointer', border: '1px solid',
                  borderColor: statusFilter === f ? 'hsla(238, 75%, 55%, 0.35)' : 'var(--surface-3)',
                  background: statusFilter === f ? '#3539e9' : 'var(--surface)',
                  color: statusFilter === f ? '#fff' : 'var(--text)',
                  textTransform: 'capitalize'
                }}>{f}</button>
              ))}
              <span style={{ fontSize: '12px', color: 'var(--text-3)', marginLeft: 'auto' }}>
                {filtered.length} of {users.length} users
              </span>
            </div>

            {/* ─── Table ─── */}
            <div style={{ overflowX: 'auto', padding: '0 28px 28px' }}>
              {permissionError ? (
                <div style={{
                  background: 'hsla(0, 80%, 60%, 0.12)', border: '1px solid hsla(0, 75%, 55%, 0.35)', borderRadius: '12px',
                  padding: '28px 32px', margin: '8px 0'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                    <AlertTriangle size={24} color="var(--danger-text)" />
                    <span style={{ fontWeight: '700', fontSize: '15px', color: 'var(--danger-text)' }}>
                      Firestore permission denied
                    </span>
                  </div>
                  <p style={{ color: 'var(--danger-text)', fontSize: '13px', lineHeight: '1.6', margin: '0 0 16px' }}>
                    The Firestore security rules need to be updated to allow admin access to the
                    <code style={{ background: 'hsla(0, 80%, 60%, 0.12)', padding: '1px 5px', borderRadius: '4px' }}>users</code> collection.
                    Deploy the included <code style={{ background: 'hsla(0, 80%, 60%, 0.12)', padding: '1px 5px', borderRadius: '4px' }}>firestore.rules</code> file:
                  </p>
                  <pre style={{
                    background: 'var(--surface-3)', color: 'var(--cyan-text)', padding: '12px 16px',
                    borderRadius: '8px', fontSize: '13px', overflowX: 'auto', margin: '0 0 16px'
                  }}>
{`# Install Firebase CLI once (if not already installed):
npm install -g firebase-tools

# From the project root:
firebase login
firebase use --add          # pick your project (flightlog-82a3c)
firebase deploy --only firestore`}
                  </pre>
                  <p style={{ color: 'var(--danger-text)', fontSize: '12px', margin: 0 }}>
                    After deploying the rules, click Retry below.
                  </p>
                  <button onClick={fetchUsers} style={{
                    marginTop: '16px', padding: '8px 20px', borderRadius: '8px',
                    background: '#db2424', color: '#fff', border: 'none',
                    cursor: 'pointer', fontWeight: '600', fontSize: '13px',
                    display: 'flex', alignItems: 'center', gap: '6px'
                  }}>
                    <RefreshCw size={14} /> Retry
                  </button>
                </div>
              ) : loading ? (
                <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-2)' }}>
                  <Loader2 size={30} style={{ animation: 'spin 1s linear infinite' }} />
                  <p style={{ marginTop: '12px' }}>Loading users…</p>
                </div>
              ) : filtered.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-3)' }}>
                  <User size={40} style={{ opacity: 0.3 }} />
                  <p style={{ marginTop: '12px' }}>No users found.</p>
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', background: 'var(--surface)', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.06)' }}>
                  <thead>
                    <tr>
                      <th style={thStyle('email')} onClick={() => toggleSort('email')}>
                        User <SortIcon field="email" />
                      </th>
                      <th style={thStyle('createdAt')} onClick={() => toggleSort('createdAt')}>
                        Joined <SortIcon field="createdAt" />
                      </th>
                      <th style={thStyle('flights')} onClick={() => toggleSort('flights')}>
                        Flights <SortIcon field="flights" />
                      </th>
                      <th style={thStyle('miles')} onClick={() => toggleSort('miles')}>
                        Miles <SortIcon field="miles" />
                      </th>
                      <th style={thStyle('countries')} onClick={() => toggleSort('countries')}>
                        Countries <SortIcon field="countries" />
                      </th>
                      <th style={{ ...thStyle(null), cursor: 'default' }}>Status</th>
                      <th style={{ ...thStyle(null), cursor: 'default' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((u, idx) => {
                      const isActing = actionLoading === u.uid;
                      const isSelf = u.uid === authUser?.uid;
                      return (
                        <React.Fragment key={u.uid}>
                          <tr style={{
                            background: idx % 2 === 0 ? 'var(--surface)' : 'var(--surface)',
                            borderBottom: '1px solid var(--border)',
                            opacity: isActing ? 0.6 : 1,
                            transition: 'background 0.15s'
                          }}>
                            {/* User cell */}
                            <td style={{ padding: '12px', minWidth: '200px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{
                                  width: '34px', height: '34px', borderRadius: '50%',
                                  background: u.isAdmin ? 'linear-gradient(135deg, #e69a1a, #c97616)' : 'linear-gradient(135deg, #3539e9, #6c35e9)',
                                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                                  color: '#fff', fontWeight: '700', fontSize: '13px', flexShrink: 0
                                }}>
                                  {(u.email || '?')[0].toUpperCase()}
                                </div>
                                <div>
                                  <div style={{ fontWeight: '600', fontSize: '13px', color: 'var(--text)' }}>
                                    {u.email || '(no email)'}
                                    {isSelf && <span style={{ marginLeft: '6px', fontSize: '10px', color: 'var(--indigo-text)', fontWeight: '600' }}>YOU</span>}
                                  </div>
                                  {u.nickname && <div style={{ fontSize: '11px', color: 'var(--text-3)' }}>{u.nickname}</div>}
                                </div>
                              </div>
                            </td>

                            {/* Joined */}
                            <td style={{ padding: '12px', fontSize: '13px', color: 'var(--text)', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <Calendar size={12} color="var(--text-3)" />
                                {fmtDate(u.createdAt)}
                              </div>
                            </td>

                            {/* Flights */}
                            <td style={{ padding: '12px', fontSize: '13px', fontWeight: '600', color: 'var(--text)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <Plane size={12} color="var(--indigo-text)" />
                                {fmt(u._stats.totalFlights)}
                              </div>
                            </td>

                            {/* Miles */}
                            <td style={{ padding: '12px', fontSize: '13px', color: 'var(--text)' }}>
                              {fmt(Math.round(u._stats.totalMiles))}
                            </td>

                            {/* Countries */}
                            <td style={{ padding: '12px', fontSize: '13px', color: 'var(--text)' }}>
                              {fmt(u._stats.uniqueCountries)}
                            </td>

                            {/* Status pills */}
                            <td style={{ padding: '12px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                {u.blocked
                                  ? pill('Blocked', { bg: 'hsla(0, 80%, 60%, 0.12)', text: 'var(--danger-text)', border: 'hsla(0, 75%, 55%, 0.35)' })
                                  : pill('Active', { bg: 'hsla(138, 75%, 55%, 0.10)', text: 'var(--accent-text)', border: 'hsla(158, 75%, 55%, 0.35)' })}
                                {u.isAdmin && pill('Admin', { bg: 'hsla(47, 75%, 55%, 0.10)', text: 'var(--warn-text)', border: 'hsla(48, 75%, 55%, 0.35)' })}
                                {u.contestOptIn && pill('Contest', { bg: 'hsla(190, 75%, 55%, 0.10)', text: 'var(--cyan-text)', border: 'hsla(190, 75%, 55%, 0.35)' })}
                              </div>
                            </td>

                            {/* Actions */}
                            <td style={{ padding: '12px' }}>
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                {/* View detail */}
                                <button
                                  onClick={() => setExpandedUser(expandedUser?.uid === u.uid ? null : u)}
                                  title="View details"
                                  style={{
                                    padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border)',
                                    background: 'var(--surface)', cursor: 'pointer', display: 'flex', alignItems: 'center',
                                    gap: '4px', fontSize: '12px', color: 'var(--text)'
                                  }}
                                >
                                  <BarChart3 size={13} />
                                  {expandedUser?.uid === u.uid ? 'Hide' : 'View'}
                                </button>

                                {/* Block / unblock — protect self */}
                                {!isSelf && (
                                  <button
                                    disabled={isActing}
                                    onClick={() => handleBlock(u.uid, !!u.blocked)}
                                    title={u.blocked ? 'Unblock user' : 'Block user'}
                                    style={{
                                      padding: '6px 10px', borderRadius: '6px', border: '1px solid',
                                      borderColor: u.blocked ? 'hsla(158, 75%, 55%, 0.35)' : 'hsla(0, 75%, 55%, 0.35)',
                                      background: u.blocked ? 'hsla(138, 75%, 55%, 0.10)' : 'var(--surface)',
                                      cursor: isActing ? 'wait' : 'pointer',
                                      display: 'flex', alignItems: 'center', gap: '4px',
                                      fontSize: '12px',
                                      color: u.blocked ? 'var(--accent-text)' : 'var(--danger-text)'
                                    }}
                                  >
                                    {u.blocked ? <CheckCircle size={13} /> : <Ban size={13} />}
                                    {u.blocked ? 'Unblock' : 'Block'}
                                  </button>
                                )}

                                {/* Admin toggle — only the site owner appoints admins */}
                                {isOwner && !isSelf && u.email !== ADMIN_EMAIL && (
                                  <button
                                    disabled={isActing}
                                    onClick={() => handleToggleAdmin(u.uid, u.email, !!u.isAdmin)}
                                    title={u.isAdmin ? 'Revoke admin' : 'Grant admin'}
                                    style={{
                                      padding: '6px 10px', borderRadius: '6px', border: '1px solid',
                                      borderColor: u.isAdmin ? 'hsla(48, 75%, 55%, 0.35)' : 'var(--surface-3)',
                                      background: u.isAdmin ? 'hsla(47, 75%, 55%, 0.10)' : 'var(--surface)',
                                      cursor: isActing ? 'wait' : 'pointer',
                                      display: 'flex', alignItems: 'center', gap: '4px',
                                      fontSize: '12px',
                                      color: u.isAdmin ? 'var(--warn-text)' : 'var(--text-2)'
                                    }}
                                  >
                                    {u.isAdmin ? <ShieldOff size={13} /> : <Shield size={13} />}
                                    {u.isAdmin ? 'Revoke Admin' : 'Make Admin'}
                                  </button>
                                )}

                                {/* Delete — protect self and primary admin; admins are removed by the owner */}
                                {!isSelf && u.email !== ADMIN_EMAIL && (isOwner || !u.isAdmin) && (
                                  <button
                                    disabled={isActing}
                                    onClick={() => handleDelete(u.uid, u.email)}
                                    title="Delete user"
                                    style={{
                                      padding: '6px 10px', borderRadius: '6px', border: '1px solid hsla(0, 75%, 55%, 0.35)',
                                      background: 'var(--surface)', cursor: isActing ? 'wait' : 'pointer',
                                      display: 'flex', alignItems: 'center', gap: '4px',
                                      fontSize: '12px', color: 'var(--danger-text)'
                                    }}
                                  >
                                    <Trash2 size={13} />
                                    Delete
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* Expanded detail row */}
                          {expandedUser?.uid === u.uid && (
                            <tr>
                              <td colSpan={7} style={{ padding: 0, background: 'var(--surface)' }}>
                                {/* The drawer rendered inline */}
                                <div style={{ padding: '20px 28px', borderTop: '2px solid #6366f133' }}>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', flexWrap: 'wrap' }}>
                                    {/* Account info */}
                                    <div>
                                      <h5 style={{ margin: '0 0 8px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-2)' }}>Account</h5>
                                      {[
                                        ['UID', u.uid.slice(0, 16) + '…'],
                                        ['Joined', fmtDate(u.createdAt)],
                                        ['Contest', u.contestOptIn ? '✅ Opted in' : '❌ Opted out'],
                                        ['Matching', u.flightMatchingOptIn ? '✅ Enabled' : '❌ Disabled'],
                                        ['Blocked', u.blocked ? `Yes (${fmtDate(u.blockedAt)})` : 'No'],
                                      ].map(([k, v]) => (
                                        <div key={k} style={{ display: 'flex', gap: '8px', fontSize: '12px', marginBottom: '4px' }}>
                                          <span style={{ color: 'var(--text-3)', minWidth: '70px' }}>{k}</span>
                                          <span style={{ fontWeight: '500' }}>{v}</span>
                                        </div>
                                      ))}
                                    </div>

                                    {/* Stats */}
                                    <div>
                                      <h5 style={{ margin: '0 0 8px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-2)' }}>Travel Stats</h5>
                                      {[
                                        ['Flights', fmt(u._stats.totalFlights)],
                                        ['Miles', fmt(u._stats.totalMiles)],
                                        ['Countries', fmt(u._stats.uniqueCountries)],
                                        ['Airports', fmt(u._stats.uniqueAirports)],
                                        ['CO₂ (kg)', fmt(u._stats.totalCO2)],
                                      ].map(([k, v]) => (
                                        <div key={k} style={{ display: 'flex', gap: '8px', fontSize: '12px', marginBottom: '4px' }}>
                                          <span style={{ color: 'var(--text-3)', minWidth: '70px' }}>{k}</span>
                                          <span style={{ fontWeight: '600' }}>{v}</span>
                                        </div>
                                      ))}
                                    </div>

                                    {/* Recent flights */}
                                    <div>
                                      <h5 style={{ margin: '0 0 8px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-2)' }}>Recent Flights ({(u.flights || []).length})</h5>
                                      <div style={{ maxHeight: '160px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                        {(u.flights || []).length === 0 ? (
                                          <span style={{ color: 'var(--text-3)', fontSize: '12px' }}>None</span>
                                        ) : [...(u.flights || [])].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 8).map((f, i) => (
                                          <div key={f.id || i} style={{ fontSize: '11px', background: 'var(--surface)', borderRadius: '6px', padding: '5px 8px', border: '1px solid var(--border)' }}>
                                            <span style={{ fontWeight: '600' }}>{f.origin}→{f.destination}</span>
                                            <span style={{ color: 'var(--text-3)', marginLeft: '6px' }}>{fmtDate(f.date)}</span>
                                          </div>
                                        ))}
                                        {(u.flights || []).length > 8 && (
                                          <span style={{ fontSize: '11px', color: 'var(--text-3)' }}>…and {(u.flights || []).length - 8} more</span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Confirm dialog */}
      {confirm && (
        <ConfirmDialog
          message={confirm.message}
          onConfirm={confirm.onConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}

      {/* Toast */}
      {toast && (
        <div role="status" data-admin-toast={toast.type} style={{
          position: 'fixed', bottom: '24px', right: '24px',
          background: toast.type === 'error' ? '#db2424' : '#15c182',
          color: '#fff', padding: '12px 20px', borderRadius: '10px',
          fontSize: '13px', fontWeight: '600', zIndex: 99999,
          boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
          display: 'flex', alignItems: 'center', gap: '8px'
        }}>
          {toast.type === 'error' ? <AlertTriangle size={16} /> : <CheckCircle size={16} />}
          {toast.msg}
        </div>
      )}

      {/* CSS keyframe for spinner */}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </>
  );
};

export default AdminDashboard;
