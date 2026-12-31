import React, { useState, useEffect, useRef } from 'react';
import {
  Edit2, Trophy, Loader2, Mail, Check, AlertCircle, Users, Map, Mountain,
  LogIn, LogOut, User, Shield
} from 'lucide-react';
// Firebase imports
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  signInWithPopup,
  applyActionCode
} from 'firebase/auth';
import { sendConfirmationEmail, confirmEmailCode, siteUrl } from './services/verificationEmail';
import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  onSnapshot,
  collection,
  getDocs,
  arrayUnion,
  deleteDoc,
  writeBatch
} from 'firebase/firestore';

// App modules
import { auth, db, googleProvider, GOOGLE_CLIENT_ID, GOOGLE_API_KEY, SCOPES } from './config/firebase';
import AIRPORTS_DATABASE from './data/airports';
import { getContinent, calculateDistance } from './utils/geo';
import { LANDMARK_DETECTION_VERSION, generateId, ensureUniqueIds, stripImportLeftovers, registryKey, getFlightsNeedingLandmarkRefresh, getFlightsForLandmarkAddition, getPassengerEstimate, calculateUserStats, fetchAirportData } from './utils/flights';
import { detectLandmarksHybrid } from './services/landmarkService';
import { scanGmailForFlights, toSavableFlight, GmailScanError } from './services/gmailImportService';
import GmailDateRangeModal from './components/GmailDateRangeModal';
import { showAlert, showConfirm, showToast } from './components/AppDialog';
import { formatDate } from './utils/formatters';
import useFlightStats from './hooks/useFlightStats';
import LandingPage from './components/LandingPage';
import LeaderboardModal from './components/LeaderboardModal';
import ChatModal from './components/ChatModal';
import GmailImportProgressModal from './components/GmailImportProgressModal';
import ImportSuggestionsModal from './components/ImportSuggestionsModal';
import EmailPasteImportModal from './components/EmailPasteImportModal';
import { importFlightsFromEmails } from './services/emailFileImportService';
import { MICROSOFT_CLIENT_ID, MICROSOFT_SCOPE, microsoftRedirectUri } from './config/microsoft';
import { requestMicrosoftToken, MicrosoftAuthError } from './services/microsoftAuth';
import { scanOutlookForFlights } from './services/outlookImportService';
import FlightFormModal from './components/FlightFormModal';
import StatsSection from './components/StatsSection';
import AuthModal from './components/AuthModal';
import FlightListSection from './components/FlightListSection';
import FlightMatchingSection from './components/FlightMatchingSection';
import AdminDashboard from './components/AdminDashboard';

// The primary admin email — this user is auto-granted admin on first sign-in
const INITIAL_ADMIN_EMAIL = 'simone.marras@gmail.com';

// All data constants, utilities, and Firebase config are now imported from
// ./data/, ./utils/, and ./config/ modules above.


const FlightTracker = () => {
  const [authUser, setAuthUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showAdminDashboard, setShowAdminDashboard] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' or 'signup'
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [flights, setFlights] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importing, setImporting] = useState(false);
  const [landmarkRefreshDismissed, setLandmarkRefreshDismissed] = useState(() => {
      return localStorage.getItem('landmarkRefreshDismissed') === 'true';
  });
  
  const [suggestedFlights, setSuggestedFlights] = useState([]);
  
  // Contest opt-in state
  const [contestOptIn, setContestOptIn] = useState(false);
  const [contestLoading, setContestLoading] = useState(false);
  const [leaderboardData, setLeaderboardData] = useState([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [leaderboardSortBy, setLeaderboardSortBy] = useState('miles'); // 'miles', 'flights', 'countries', 'co2'
  
  // Flight matching opt-in state (find fellow passengers on same flight)
  const [flightMatchingOptIn, setFlightMatchingOptIn] = useState(false);
  const [flightMatches, setFlightMatches] = useState({}); // { flightKey: [{ nickname, uid }] }
  
  // User nickname state
  const [nickname, setNickname] = useState('');
  const [editingNickname, setEditingNickname] = useState(false);
  const [nicknameInput, setNicknameInput] = useState('');
  
  
  // Sort/organization mode for flight cards
  const [sortMode, setSortMode] = useState(() => {
    const saved = localStorage.getItem('flightSortMode');
    return saved || 'date';
  });
  
  // Landing page state - show landing if not logged in and hasn't dismissed it
  const [showLanding, setShowLanding] = useState(() => {
    const dismissed = localStorage.getItem('landingDismissed');
    return !dismissed;
  });
  
  // Progress tracking for Gmail import
  const [importProgress, setImportProgress] = useState({
    show: false,
    phase: 'searching', // 'searching' | 'processing'
    currentQuery: 0,
    totalQueries: 1,
    currentEmail: 0,
    totalEmails: 0,
    foundFlights: 0,
    currentQueryText: ''
  });
  const [showGmailRange, setShowGmailRange] = useState(false);
  const [showPasteImport, setShowPasteImport] = useState(false);
  const [showOutlookRange, setShowOutlookRange] = useState(false);
  const [importSummary, setImportSummary] = useState(null);
  const gmailAuthTimeoutRef = useRef(null);
  const gmailScanAbortRef = useRef(null);
  const [editingFlight, setEditingFlight] = useState(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [openAllianceDropdown, setOpenAllianceDropdown] = useState(null); // tracks which alliance dropdown is open

  // Database reprocessing state
  const [isReprocessing, setIsReprocessing] = useState(false);
  const [reprocessProgress, setReprocessProgress] = useState({ current: 0, total: 0 });

  const geocoder = useRef(null);
  // Whether the signed-in address is confirmed (always true for Google sign-in).
  // Everything other travellers can see requires it — the database enforces this too.
  const [emailVerified, setEmailVerified] = useState(true);
  const [verifyBusy, setVerifyBusy] = useState(false);

  const [formData, setFormData] = useState({
    origin: '', 
    destination: '', 
    date: '', 
    returnDate: '', // For round trip
    flightNumber: '', // Flight number (e.g., UA123, AA456)
    aircraftType: '', 
    airline: '', 
    serviceClass: 'Economy', 
    checkLandmarks: false,
    hasLayover: false,
    isRoundTrip: false, // New: round trip option
    viaAirports: [''], // Array of connection airport codes
    legAirlines: ['', ''], // Airlines for each leg
    legAircraftTypes: ['', ''], // Aircraft for each leg
    legServiceClasses: ['Economy', 'Economy'], // Service class for each leg
    paymentType: 'money', // 'money' or 'miles'
    paymentAmount: ''
  });
  
  // Airport autocomplete state
  const [airportSuggestions, setAirportSuggestions] = useState([]);
  const [activeAirportField, setActiveAirportField] = useState(null); // 'origin', 'destination', or 'via-0', 'via-1', etc.
  
  // Fellow passengers state
  const [fellowPassengers, setFellowPassengers] = useState([]);
  const [showFellowPassengers, setShowFellowPassengers] = useState(false);

  // Favorites state (UIDs of favorited fellow passengers)
  const [favoritePassengers, setFavoritePassengers] = useState([]);

  // Chat state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPartner, setChatPartner] = useState(null); // { uid, nickname }
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const chatUnsubRef = useRef(null);
  const chatPollRef = useRef(null);
  const chatMessagesEndRef = useRef(null);

  // ── Flight persistence ───────────────────────────────────────────────────
  // flightsRef always holds the latest list (state updates are asynchronous, and
  // several flights can be added back-to-back during an import).
  const formSourceRef = useRef(null); // 'copy' | 'reverse' while the form holds a copied flight
  const flightsRef = useRef([]);
  const currentUidRef = useRef(null);       // uid whose flights are loaded; null while signed out/loading
  const saveStateRef = useRef({ saving: false });
  const lastSavedRef = useRef(null);
  const [saveError, setSaveError] = useState('');

  // Shuts out sessions that began before the account's owner was confirmed
  // (see "validSince" in firestore.rules): done once when the address is first
  // confirmed, and once more at the first Google sign-in. Returns true when the
  // logbook was created by an unconfirmed session and is now taken over by a
  // Google sign-in, so that its owner can be told to look at its contents.
  const secureAccount = async (firebaseUser, userDocRef, data) => {
    try {
      if (!firebaseUser.emailVerified) return false;
      const { claims } = await firebaseUser.getIdTokenResult();
      if (claims.email_verified !== true) return false; // the token is refreshed shortly; next time
      const viaGoogle = claims.firebase?.sign_in_provider === 'google.com';
      if (data.validSince && !(viaGoogle && !data.googleSecured)) return false;
      const authTime = Number(claims.auth_time);
      if (!authTime) return false;
      await updateDoc(userDocRef, viaGoogle ? { validSince: authTime, googleSecured: true } : { validSince: authTime });
      return viaGoogle && data.createdVerified === false;
    } catch (e) {
      console.error('Could not secure the account:', e.code || e.message);
      return false;
    }
  };

  const commitFlights = (next) => {
    flightsRef.current = next;
    setFlights(next);
  };

  // Write the latest flights to Firestore. If more changes arrive while a write
  // is in flight they are written right after it, so no change is ever dropped.
  const flushFlights = async (uid) => {
    const state = saveStateRef.current;
    if (state.saving) return;
    state.saving = true;
    try {
      while (currentUidRef.current === uid && lastSavedRef.current !== flightsRef.current) {
        const toSave = flightsRef.current;
        await updateDoc(doc(db, 'users', uid), { flights: toSave });
        if (currentUidRef.current !== uid) break;
        lastSavedRef.current = toSave;
        setSaveError('');
      }
    } catch (error) {
      console.error('Error saving flights:', error.code || error.message);
      if (error.code === 'permission-denied' && currentUidRef.current === uid) {
        // The database refused the write. The usual reason: this account was
        // signed in again elsewhere and secured, which ends older sessions
        // (see "validSince" in firestore.rules). A fresh sign-in fixes it.
        setAuthError('For your security this device was signed out, because your account was signed in again more recently elsewhere. Please sign in again. Your last change on this device was not saved.');
        setAuthMode('login');
        setShowAuthModal(true);
        try { await signOut(auth); } catch (e) { /* ignore */ }
        return;
      }
      setSaveError(
        /exceeds the maximum allowed size|invalid-argument/i.test(`${error.code} ${error.message}`)
          ? 'Your logbook has grown too large to save in one piece. Your latest change was not saved online.'
          : error.code === 'resource-exhausted'
            ? 'The database has reached its usage limit for today, so your latest change could not be saved online. It will be retried on your next change.'
            : `Your latest change could not be saved online${error.code ? ` (${error.code})` : ''}. Check your connection — it will be retried on your next change.`
      );
    } finally {
      state.saving = false;
    }
  };

  // Firebase Auth State Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      // Stop any in-flight save from touching the previous account.
      currentUidRef.current = null;
      setAuthLoading(true);
      try {
        setEmailVerified(firebaseUser ? firebaseUser.emailVerified : true);
        if (firebaseUser) {
          // Load user's flights from Firestore
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userDoc = await getDoc(userDocRef);
          let loadedFlights = [];
          if (userDoc.exists()) {
            const data = userDoc.data();

            // Block check: sign out immediately if blocked
            if (data.blocked) {
              await signOut(auth);
              setAuthError('Your account has been suspended. Please contact the administrator.');
              setAuthMode('login');
              setShowAuthModal(true);
              return;
            }

            const { fixed, changed } = ensureUniqueIds((data.flights || []).filter(Boolean));
            const { flights: cleaned, changed: scrubbed } = stripImportLeftovers(fixed);
            loadedFlights = cleaned;
            setContestOptIn(data.contestOptIn || false);
            setFlightMatchingOptIn(data.flightMatchingOptIn || false);
            setNickname(data.nickname || '');
            setFavoritePassengers(data.favoritePassengers || []);

            // Auto-grant admin to primary admin if not already set
            const shouldBeAdmin = data.isAdmin === true || (firebaseUser.email === INITIAL_ADMIN_EMAIL && firebaseUser.emailVerified);
            setIsAdmin(shouldBeAdmin);
            const updates = {};
            if (shouldBeAdmin && !data.isAdmin) updates.isAdmin = true;
            // Backfill email if missing (existing accounts pre-date this field)
            if (!data.email && firebaseUser.email) updates.email = firebaseUser.email;
            if (changed || scrubbed) updates.flights = loadedFlights;
            if (Object.keys(updates).length > 0) {
              try { await updateDoc(userDocRef, updates); } catch (e) { console.error('Profile update failed', e.code); }
            }
            const inherited = await secureAccount(firebaseUser, userDocRef, data);
            if (inherited && loadedFlights.length > 0) {
              showAlert(`This account already held ${loadedFlights.length} flight${loadedFlights.length === 1 ? '' : 's'}, saved before its email address was confirmed. If you did not add them yourself, delete them: someone else may have registered with your address before you did. They no longer have access.`,
                { tone: 'warning', title: 'Check your logbook' });
            }
          } else {
            // Create user document — auto-seed admin for the primary admin email
            const isInitialAdmin = firebaseUser.email === INITIAL_ADMIN_EMAIL && firebaseUser.emailVerified;
            await setDoc(userDocRef, {
              flights: [],
              email: firebaseUser.email || '',
              createdAt: new Date().toISOString(),
              contestOptIn: false,
              flightMatchingOptIn: false,
              nickname: '',
              isAdmin: isInitialAdmin,
              blocked: false,
              createdVerified: firebaseUser.emailVerified === true
            });
            await secureAccount(firebaseUser, userDocRef, {});
            setIsAdmin(isInitialAdmin);
            setContestOptIn(false);
            setFlightMatchingOptIn(false);
            setNickname('');
            setFavoritePassengers([]);
          }
          // What we just loaded is what Firestore holds: nothing to save yet.
          lastSavedRef.current = loadedFlights;
          commitFlights(loadedFlights);
          currentUidRef.current = firebaseUser.uid;
          setSaveError('');
          setAuthUser(firebaseUser);
        } else {
          setAuthUser(null);
          setIsAdmin(false);
          setContestOptIn(false);
          setFlightMatchingOptIn(false);
          setNickname('');
          setFavoritePassengers([]);
          setChatOpen(false);
          setChatPartner(null);
          setChatMessages([]);
          setFlightMatches({});
          setFellowPassengers([]);
          setSuggestedFlights([]);
          setShowImport(false);
          // User logged out — clear flights and stale localStorage cache
          flightsRef.current = [];
          lastSavedRef.current = null;
          setFlights([]);
          try { localStorage.removeItem('flights-data'); } catch (e) {}
        }
      } catch (error) {
        // Never leave the app stuck on the loading spinner, and never treat a
        // failed load as "this account has no flights".
        console.error('Could not load your logbook:', error.code || error.message);
        setAuthUser(null);
        flightsRef.current = [];
        setFlights([]);
        setAuthError('Could not load your logbook. Please check your connection and sign in again.');
        setAuthMode('login');
        setShowAuthModal(true);
        try { await signOut(auth); } catch (e) { /* ignore */ }
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Save flights to Firestore whenever they change (signed-in users only).
  useEffect(() => {
    if (authLoading || !authUser) return;
    flushFlights(authUser.uid);
  }, [flights, authUser, authLoading]);


  // Update public stats when opted in and flights change
  useEffect(() => {
    const updatePublicStats = async () => {
      // Don't run during toggle operation or if not opted in
      if (authUser && contestOptIn && emailVerified && !authLoading && !contestLoading) {
        const stats = calculateUserStats(flights);
        const publicStatsRef = doc(db, 'publicStats', authUser.uid);
        try {
          await setDoc(publicStatsRef, {
            displayName: String(nickname || 'Anonymous Flyer').slice(0, 60),
            ...stats,
            updatedAt: new Date().toISOString()
          });
        } catch (error) {
          console.error('Error updating public stats:', error);
        }
      }
    };
    updatePublicStats();
  }, [flights, contestOptIn, authUser, authLoading, contestLoading, nickname, emailVerified]);

  // Handle contest opt-in toggle
  const handleContestOptInToggle = async (newValue) => {
    if (!authUser || contestLoading) return;
    if (newValue && !requireVerifiedEmail('joining the leaderboard')) return;

    setContestLoading(true);
    const userDocRef = doc(db, 'users', authUser.uid);
    
    try {
      // First update the user's preference
      await updateDoc(userDocRef, { contestOptIn: newValue });
      
      // Then update public stats
      const publicStatsRef = doc(db, 'publicStats', authUser.uid);
      if (newValue) {
        // Add stats to public collection
        const stats = calculateUserStats(flights);
        await setDoc(publicStatsRef, {
          displayName: String(nickname || 'Anonymous Flyer').slice(0, 60),
          ...stats,
          updatedAt: new Date().toISOString()
        });
      } else {
        // Remove the entry from the public leaderboard
        await deleteDoc(publicStatsRef);
      }
      
      // Only update local state after successful Firebase writes
      setContestOptIn(newValue);
    } catch (error) {
      console.error('Error updating contest opt-in:', error);
      showAlert('Failed to update contest preference. Please check your connection and try again.', { tone: 'error', title: 'Could not save' });
      // Don't change local state on error
    } finally {
      setContestLoading(false);
    }
  };

  // ── Email confirmation ────────────────────────────────────────────────────
  // Where the link in the confirmation email leads back to.

  // The link in the email can point straight at this site
  // (…/LogBook/?mode=verifyEmail&oobCode=…): confirm the address here and show
  // the logbook or the sign-in form, with no intermediate page.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ownCode = params.get('confirm');   // from the site's own button email
    const mode = ownCode ? 'verifyEmail' : params.get('mode');
    const code = ownCode || params.get('oobCode');
    if (!mode || !code) return;
    if (mode !== 'verifyEmail') {
      // e.g. a password reset: handled by Firebase's own page
      window.location.replace(`https://${auth.config.authDomain}/__/auth/action${window.location.search}`);
      return;
    }
    window.history.replaceState(null, '', siteUrl());
    (async () => {
      try {
        if (ownCode) await confirmEmailCode(ownCode);
        else await applyActionCode(auth, code);
      } catch (e) {
        showAlert(e.code === 'auth/expired-action-code' || e.code === 'auth/invalid-action-code' || e.code === 'functions/not-found'
          ? 'This confirmation link has expired or was already used. If your address still shows as unconfirmed, sign in and press "Resend email".'
          : 'Your address could not be confirmed right now. Please try the link again in a moment.',
          { tone: 'warning', title: 'Confirmation link' });
        return;
      }
      await auth.authStateReady();
      if (auth.currentUser) {
        try {
          await auth.currentUser.reload();
          await auth.currentUser.getIdToken(true);
        } catch (e) { /* the periodic check picks it up */ }
        // (the link may belong to another account than the one signed in here)
        const mine = auth.currentUser.emailVerified;
        if (mine) await secureAccount(auth.currentUser, doc(db, 'users', auth.currentUser.uid), {});
        setEmailVerified(mine);
        showToast('Email confirmed', { detail: mine ? 'Leaderboard, passenger finder and chat are now available' : '', duration: 6000 });
      } else {
        showToast('Email confirmed', { detail: 'Sign in to open your logbook', duration: 6000 });
        setAuthError('');
        setAuthMode('login');
        setShowAuthModal(true);
      }
    })();
    // runs once, on arrival
  }, []);

  const requireVerifiedEmail = (what) => {
    if (emailVerified) return true;
    showAlert(`Please confirm your email address first: open the link we sent to ${authUser?.email || 'your inbox'} (check your spam folder if you cannot find it) — this page notices by itself once you have. This keeps anyone from ${what} under an address that is not theirs.`,
      { tone: 'warning', title: 'Confirm your email' });
    return false;
  };

  // A new confirmation email can be requested 15 seconds after the last one.
  const RESEND_WAIT_SECONDS = 15;
  const [resendWait, setResendWait] = useState(0);
  useEffect(() => {
    if (resendWait <= 0) return undefined;
    const t = setTimeout(() => setResendWait(n => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendWait]);

  const resendVerificationEmail = async () => {
    if (!auth.currentUser || verifyBusy || resendWait > 0) return;
    setVerifyBusy(true);
    try {
      await sendConfirmationEmail(auth.currentUser);
      setResendWait(RESEND_WAIT_SECONDS);
      showToast('Confirmation email sent', { detail: `${auth.currentUser.email || ''} — check your spam folder too`, duration: 7000 });
    } catch (e) {
      const tooSoon = e.code === 'auth/too-many-requests' || e.code === 'functions/resource-exhausted';
      if (tooSoon) setResendWait(RESEND_WAIT_SECONDS);
      showAlert(tooSoon
        // the server's own wording when it says why (wait 15 seconds, daily limit, …)
        ? (e.code === 'functions/resource-exhausted' && e.message && !/^(resource-exhausted|internal)$/i.test(e.message)
          ? e.message
          : 'Too many confirmation emails were requested for this address in a short time, so no new one was sent. Please wait about 15 minutes and try again; meanwhile check your inbox and spam folder for an earlier one.')
        : `The confirmation email could not be sent${e.code ? ` (${e.code})` : ''}. Please try again in a few minutes.`,
        { tone: 'error', title: 'Could not send' });
    } finally {
      setVerifyBusy(false);
    }
  };

  // The address is confirmed in another tab (the link in the email), so this
  // page checks by itself: every few seconds, and at once when the visitor
  // comes back to it. No button to press.
  useEffect(() => {
    if (!authUser || emailVerified) return undefined;
    let stopped = false;
    let checking = false;
    const check = async () => {
      if (stopped || checking || !auth.currentUser || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        await auth.currentUser.reload();
        if (!stopped && auth.currentUser && auth.currentUser.emailVerified) {
          await auth.currentUser.getIdToken(true); // the database checks the refreshed sign-in
          await secureAccount(auth.currentUser, doc(db, 'users', auth.currentUser.uid), {});
          if (!stopped) {
            setEmailVerified(true);
            showToast('Email confirmed', { detail: 'Leaderboard, passenger finder and chat are now available' });
          }
        }
      } catch (e) { /* offline or signed out: try again on the next tick */ }
      checking = false;
    };
    const timer = setInterval(check, 4000);
    const onReturn = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [authUser, emailVerified]);

  // ── Shared flight registry (opt-in "fellow passengers") ──────────────────
  // flightRegistry/{FLIGHT_DATE}/passengers/{uid}: each traveller writes and
  // removes only their own entry; the database refuses anything else.
  const registryEntryRef = (key) => doc(db, 'flightRegistry', key, 'passengers', authUser.uid);

  // Joining a flight uses one unit of a daily allowance that the database
  // enforces (firestore.rules), so that nobody can list themselves on flights
  // by the thousand to see who else is on them. Returns false when today's
  // allowance is used up; the remaining flights are added on a later day.
  const REGISTRY_DAILY_LIMIT = 300;
  const joinFlightRegistry = async (flight) => {
    const key = registryKey(flight);
    if (!authUser || !key || !emailVerified) return true;
    const entryRef = registryEntryRef(key);
    const entry = {
      uid: authUser.uid,
      nickname: String(nickname || 'Anonymous').slice(0, 60),
      addedAt: new Date().toISOString()
    };
    const existing = await getDoc(entryRef);
    if (existing.exists()) {
      if (existing.data().nickname !== entry.nickname) await setDoc(entryRef, { ...entry, addedAt: existing.data().addedAt || entry.addedAt });
      return true;
    }
    const quotaRef = doc(db, 'registryQuota', authUser.uid);
    const today = Math.floor(Date.now() / 86400000);
    const quota = await getDoc(quotaRef);
    const used = quota.exists() && quota.data().day === today ? (quota.data().count || 0) : 0;
    if (used >= REGISTRY_DAILY_LIMIT) return false;
    const batch = writeBatch(db);
    batch.set(quotaRef, { day: today, count: used + 1, lastKey: key });
    batch.set(entryRef, entry);
    await batch.commit();
    return true;
  };

  const leaveFlightRegistry = async (flight) => {
    const key = registryKey(flight);
    if (!authUser || !key) return;
    await deleteDoc(registryEntryRef(key));
  };

  // Handle flight matching opt-in toggle
  const handleFlightMatchingToggle = async (newValue) => {
    if (!authUser) return;
    if (newValue && !requireVerifiedEmail('appearing as a fellow passenger')) return;

    const userDocRef = doc(db, 'users', authUser.uid);

    try {
      await updateDoc(userDocRef, { flightMatchingOptIn: newValue });

      const flightsWithNumbers = flightsRef.current.filter(f => f.flightNumber && f.date);
      let waiting = 0;
      for (const flight of flightsWithNumbers) {
        try {
          if (!newValue) await leaveFlightRegistry(flight);
          else if (waiting > 0 || !(await joinFlightRegistry(flight))) waiting += 1;
        } catch (e) {
          console.error('Flight registry update failed:', e.code || e.message);
        }
      }
      if (waiting > 0) {
        showToast('Passenger finder is switched on', { detail: `${REGISTRY_DAILY_LIMIT} flights can be listed per day; the remaining ${waiting} are added automatically over the next days.`, duration: 9000 });
      }

      setFlightMatchingOptIn(newValue);
      if (!newValue) {
        setFlightMatches({});
        setFellowPassengers([]);
      }
      // When opting in, the effect below refreshes the matches.
    } catch (error) {
      console.error('Error updating flight matching preference:', error);
      showAlert('Failed to update flight matching preference. Please try again.', { tone: 'error', title: 'Could not save' });
    }
  };

  // Check for flight matches (other users on same flights)
  const checkFlightMatches = async () => {
    if (!authUser || !flightMatchingOptIn || !emailVerified) return;

    const matches = {};
    const fellowPassengersData = [];
    const myUid = String(authUser.uid);
    let quotaReached = false; // today's allowance for joining flights is used up
    const flightsWithNumbers = flightsRef.current.filter(f => f.flightNumber && f.date);

    for (const flight of flightsWithNumbers) {
      const flightKey = registryKey(flight);
      if (!flightKey || matches[flightKey]) continue;
      try {
        const passengersRef = collection(db, 'flightRegistry', flightKey, 'passengers');
        let snap;
        try {
          snap = await getDocs(passengersRef);
        } catch (e) {
          // Only registered passengers may see a flight's list. Our entry is
          // missing (e.g. it was stored in the previous layout): add it, retry.
          if (e.code !== 'permission-denied') throw e;
          if (quotaReached || !(await joinFlightRegistry(flight))) { quotaReached = true; continue; }
          snap = await getDocs(passengersRef);
        }
        const others = snap.docs.map(d => d.data()).filter(p => p && String(p.uid) !== myUid);
        if (others.length === 0) continue;
        matches[flightKey] = others;
        others.forEach(passenger => fellowPassengersData.push({
          ...passenger,
          flightNumber: flight.flightNumber,
          date: flight.date,
          origin: flight.origin,
          destination: flight.destination,
          airline: flight.airline
        }));
      } catch (e) {
        console.error('Error checking flight registry:', e.code || e.message);
      }
    }

    setFlightMatches(matches);
    setFellowPassengers(fellowPassengersData);
  };

  // Check flight matches when flights change and user is opted in
  useEffect(() => {
    if (authUser && flightMatchingOptIn && !authLoading) {
      checkFlightMatches();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flights, flightMatchingOptIn, authUser, authLoading, emailVerified]);

  // Toggle a fellow passenger as favorite
  const toggleFavoritePassenger = async (passengerUid) => {
    if (!authUser) return;
    const isFav = favoritePassengers.includes(passengerUid);
    const updated = isFav
      ? favoritePassengers.filter(uid => uid !== passengerUid)
      : [...favoritePassengers, passengerUid];
    setFavoritePassengers(updated);
    try {
      const userDocRef = doc(db, 'users', authUser.uid);
      await updateDoc(userDocRef, { favoritePassengers: updated });
    } catch (e) {
      console.error('Error saving favorites:', e);
    }
  };

  // Generate a deterministic chat conversation ID from two UIDs
  const getChatId = (uid1, uid2) => {
    return [uid1, uid2].sort().join('_');
  };

  // Helper: stop any active chat polling and snapshot listener
  const stopChatSync = () => {
    if (chatUnsubRef.current) {
      chatUnsubRef.current();
      chatUnsubRef.current = null;
    }
    if (chatPollRef.current) {
      clearInterval(chatPollRef.current);
      chatPollRef.current = null;
    }
  };

  // Open chat with a fellow passenger
  const openChat = (passenger) => {
    if (!authUser) return;
    if (!requireVerifiedEmail('sending messages')) return;
    const sharedFlight = registryKey(passenger);
    setChatPartner({ uid: passenger.uid, nickname: passenger.nickname || 'Anonymous Traveler', flightKey: sharedFlight });
    setChatMessages([]);
    setChatInput('');
    setChatError('');
    setChatOpen(true);
    setChatLoading(true);
    // Close the fellow passengers popup so it doesn't interfere
    setShowFellowPassengers(false);

    const chatId = getChatId(authUser.uid, passenger.uid);
    const chatDocRef = doc(db, 'chats', chatId);

    // Clean up any previous listeners/polls
    stopChatSync();

    const initAndListen = async () => {
      // Ensure chat document exists
      try {
        const chatDoc = await getDoc(chatDocRef);
        if (!chatDoc.exists()) {
          await setDoc(chatDocRef, {
            participants: [authUser.uid, passenger.uid],
            messages: [],
            flightKey: sharedFlight
          });
        } else {
          // Show existing messages immediately
          setChatMessages(chatDoc.data().messages || []);
        }
        setChatLoading(false);
      } catch (e) {
        console.error('Error initializing chat document:', e.code || e.message);
        setChatError(e.code === 'permission-denied'
          ? 'This traveller is not accepting messages (they switched off the Fellow Passenger Finder).'
          : 'Could not connect to chat. Check your connection.');
        setChatLoading(false);
        return;
      }

      // 1) Real-time listener (instant for sender, may or may not work cross-user)
      try {
        const unsub = onSnapshot(chatDocRef, (snapshot) => {
          if (snapshot.exists()) {
            setChatMessages(snapshot.data().messages || []);
          }
          setChatError('');
        }, (err) => {
          console.error('Chat snapshot listener error:', err);
          // Don't show error — polling fallback will keep working
        });
        chatUnsubRef.current = unsub;
      } catch (e) {
        console.error('Could not set up real-time listener:', e);
      }

      // 2) Polling fallback every 3s — guarantees cross-user delivery
      //    Uses getDoc with {source:'server'} to bypass cache and hit Firestore directly
      chatPollRef.current = setInterval(async () => {
        try {
          const fresh = await getDoc(chatDocRef);
          if (fresh.exists()) {
            const msgs = fresh.data().messages || [];
            setChatMessages(prev => {
              // Only update if message count changed to avoid unnecessary re-renders
              if (msgs.length !== prev.length) return msgs;
              return prev;
            });
          }
        } catch (e) {
          // Silent — snapshot or next poll will pick it up
        }
      }, 3000);
    };

    initAndListen();
  };

  // Close chat and unsubscribe from listener + polling
  const closeChat = () => {
    stopChatSync();
    setChatOpen(false);
    setChatPartner(null);
    setChatMessages([]);
    setChatInput('');
    setChatError('');
  };

  // Send a chat message using arrayUnion for atomic append
  const sendChatMessage = async () => {
    if (!authUser || !chatPartner || !chatInput.trim()) return;
    const text = chatInput.trim().slice(0, 2000);
    setChatInput('');
    setChatError('');

    const chatId = getChatId(authUser.uid, chatPartner.uid);
    const chatDocRef = doc(db, 'chats', chatId);
    const newMsg = {
      from: authUser.uid,
      nickname: String(nickname || 'Anonymous').slice(0, 60),
      text,
      ts: new Date().toISOString()
    };

    try {
      // Use arrayUnion for atomic, conflict-free append
      await updateDoc(chatDocRef, {
        messages: arrayUnion(newMsg)
      });
    } catch (e) {
      // If document doesn't exist yet (shouldn't happen since openChat creates it), create it
      if (e.code === 'not-found') {
        try {
          await setDoc(chatDocRef, {
            participants: [authUser.uid, chatPartner.uid],
            messages: [newMsg],
            flightKey: chatPartner.flightKey || ''
          });
        } catch (e2) {
          console.error('Error creating chat:', e2);
          setChatError('Failed to send. Please try again.');
          setChatInput(text); // Restore the message so user can retry
        }
      } else {
        console.error('Error sending message:', e);
        setChatError('Failed to send. Please try again.');
        setChatInput(text); // Restore the message so user can retry
      }
    }
  };

  // Cleanup chat listener + polling on unmount
  useEffect(() => {
    return () => stopChatSync();
  }, []);

  // Auto-scroll chat to bottom when new messages arrive
  useEffect(() => {
    if (chatMessagesEndRef.current) {
      chatMessagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages]);

  // Fetch leaderboard data
  const fetchLeaderboard = async () => {
    setLoadingLeaderboard(true);
    try {
      const publicStatsRef = collection(db, 'publicStats');
      const snapshot = await getDocs(publicStatsRef);
      const leaderboard = [];
      
      snapshot.forEach((docSnapshot) => {
        const data = docSnapshot.data();
        // Only exclude if explicitly opted out, include all others with any miles
        const isOptedOut = data.optedOut === true;
        const hasMiles = data.totalMiles !== undefined && data.totalMiles !== null;
        
        if (!isOptedOut && hasMiles) {
          leaderboard.push({
            id: docSnapshot.id,
            displayName: data.displayName || 'Anonymous Flyer',
            updatedAt: data.updatedAt,
            totalMiles: data.totalMiles || 0,
            totalFlights: data.totalFlights || 0,
            uniqueCountries: data.uniqueCountries || 0,
            uniqueAirports: data.uniqueAirports || 0,
            totalCO2: data.totalCO2 || 0,
            isCurrentUser: authUser && docSnapshot.id === authUser.uid
          });
        }
      });
      
      // Sort by total miles descending by default
      leaderboard.sort((a, b) => (b.totalMiles || 0) - (a.totalMiles || 0));
      setLeaderboardData(leaderboard);
    } catch (error) {
      console.error('Error fetching leaderboard:', error);
      // Show the error to user for debugging
      showAlert('Error loading leaderboard: ' + error.message, { tone: 'error', title: 'Leaderboard unavailable' });
    } finally {
      setLoadingLeaderboard(false);
    }
  };

  // Get sorted leaderboard data based on current sort selection
  const getSortedLeaderboard = () => {
    const sorted = [...leaderboardData];
    switch (leaderboardSortBy) {
      case 'miles':
        sorted.sort((a, b) => (b.totalMiles || 0) - (a.totalMiles || 0));
        break;
      case 'flights':
        sorted.sort((a, b) => (b.totalFlights || 0) - (a.totalFlights || 0));
        break;
      case 'countries':
        sorted.sort((a, b) => (b.uniqueCountries || 0) - (a.uniqueCountries || 0));
        break;
      case 'co2':
        // Lower CO2 is better, so sort ascending
        sorted.sort((a, b) => (a.totalCO2 || 0) - (b.totalCO2 || 0));
        break;
      default:
        sorted.sort((a, b) => (b.totalMiles || 0) - (a.totalMiles || 0));
    }
    return sorted;
  };

  // Fetch leaderboard when showing it
  useEffect(() => {
    if (showLeaderboard) {
      fetchLeaderboard();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showLeaderboard, authUser]);

  // Handle nickname save
  const handleSaveNickname = async () => {
    if (!authUser) return;
    
    const trimmedNickname = nicknameInput.trim().slice(0, 40);
    const userDocRef = doc(db, 'users', authUser.uid);
    
    try {
      await updateDoc(userDocRef, { nickname: trimmedNickname });
      setNickname(trimmedNickname);
      setEditingNickname(false);
      
      // Also update public stats if opted in
      if (contestOptIn) {
        const publicStatsRef = doc(db, 'publicStats', authUser.uid);
        const stats = calculateUserStats(flights);
        await setDoc(publicStatsRef, {
          displayName: String(trimmedNickname || 'Anonymous Flyer').slice(0, 60),
          ...stats,
          updatedAt: new Date().toISOString()
        });
      }
    } catch (error) {
      console.error('Error saving nickname:', error);
      showAlert('Failed to save nickname. Please try again.', { tone: 'error', title: 'Could not save' });
    }
  };

  // Get display name (nickname or email prefix)
  const getDisplayName = () => {
    if (nickname) return nickname;
    if (authUser?.displayName) return authUser.displayName;
    if (authUser?.email) return authUser.email.split('@')[0];
    return 'User';
  };

  useEffect(() => {
    // 1. Google Identity Services (used only for the Gmail import sign-in).
    // Gmail itself is called directly with fetch(), so no other Google script is needed.
    if (!(window.google && window.google.accounts && window.google.accounts.oauth2) &&
        !document.querySelector('script[src*="accounts.google.com/gsi/client"]')) {
      const gsiScript = document.createElement('script');
      gsiScript.src = "https://accounts.google.com/gsi/client";
      gsiScript.async = true;
      gsiScript.onerror = () => console.error('Google sign-in script failed to load');
      document.body.appendChild(gsiScript);
    }
  }, []);

  // Close alliance dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = () => {
      if (openAllianceDropdown) {
        setOpenAllianceDropdown(null);
      }
    };
    
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [openAllianceDropdown]);

  // Google Maps (used only to name landmarks along a route) is loaded the first
  // time landmarks are detected, not on every visit. Detection still works
  // without it, so a failure or timeout simply resolves.
  const mapsLoading = useRef(null);
  const ensureGeocoder = () => {
    if (geocoder.current) return Promise.resolve();
    if (window.google && window.google.maps && window.google.maps.Geocoder) {
      geocoder.current = new window.google.maps.Geocoder();
      return Promise.resolve();
    }
    if (!mapsLoading.current) {
      mapsLoading.current = new Promise((resolve) => {
        const done = () => { clearTimeout(timer); resolve(); };
        const timer = setTimeout(done, 8000);
        window.initFlightMaps = () => {
          if (window.google && window.google.maps) geocoder.current = new window.google.maps.Geocoder();
          done();
        };
        const script = document.createElement('script');
        script.id = 'google-maps-script';
        script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_API_KEY}&loading=async&callback=initFlightMaps`;
        script.async = true;
        script.onerror = done;
        document.body.appendChild(script);
      });
    }
    return mapsLoading.current;
  };

  const detectLandmarks = async (from, to) => {
    await ensureGeocoder();
    return detectLandmarksHybrid(from, to, geocoder, setStatusMsg);
  };

  // --- AUTHENTICATION HANDLERS ---
  const handleSignup = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const cred = await createUserWithEmailAndPassword(auth, authEmail, authPassword);
      try {
        await sendConfirmationEmail(cred.user);
        setResendWait(15);
        showToast('Confirmation email sent', { detail: `Open the link we sent to ${cred.user.email}. If it is not in your inbox, check your spam folder.`, duration: 9000 });
      } catch (e) {
        console.error('Could not send the confirmation email:', e.code || e.message);
        const tooMany = e.code === 'auth/too-many-requests' || e.code === 'functions/resource-exhausted';
        showAlert(tooMany
          ? 'Your account was created, but too many confirmation emails were requested for this address in a short time. Wait about 15 minutes, then use "Resend email" in the bar at the top of the page.'
          : `Your account was created, but the confirmation email could not be sent${e.code ? ` (${e.code})` : ''}. Use "Resend email" in the bar at the top of the page in a moment.`,
          { tone: 'warning', title: 'Confirmation email' });
      }
      setShowAuthModal(false);
      setAuthEmail('');
      setAuthPassword('');
    } catch (error) {
      switch (error.code) {
        case 'auth/email-already-in-use':
          setAuthError('This email is already registered. Try logging in.');
          break;
        case 'auth/weak-password':
          setAuthError('Password should be at least 6 characters.');
          break;
        case 'auth/invalid-email':
          setAuthError('Please enter a valid email address.');
          break;
        default:
          setAuthError(error.message);
      }
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      await signInWithEmailAndPassword(auth, authEmail, authPassword);
      setShowAuthModal(false);
      setAuthEmail('');
      setAuthPassword('');
    } catch (error) {
      switch (error.code) {
        case 'auth/user-not-found':
          setAuthError('No account found with this email.');
          break;
        case 'auth/wrong-password':
          setAuthError('Incorrect password.');
          break;
        case 'auth/invalid-email':
          setAuthError('Please enter a valid email address.');
          break;
        case 'auth/too-many-requests':
          setAuthError('Too many failed attempts. Please try again later.');
          break;
        default:
          setAuthError('Invalid email or password.');
      }
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
      setShowAuthModal(false);
    } catch (error) {
      if (error.code !== 'auth/popup-closed-by-user') {
        setAuthError('Google sign-in failed. Please try again.');
      }
    }
  };
    
  const handleLogout = async () => {
      try {
	  await signOut(auth);
      } catch (error) {
	  console.error('Logout error:', error);
      } finally {
	  try { localStorage.removeItem('landingDismissed'); } catch(e) {}
	  if (typeof setShowLanding === 'function') setShowLanding(true);
	  if (typeof window !== 'undefined' && window.scrollTo) {
	      window.scrollTo({ top: 0, behavior: 'smooth' });
	  }
      }
  };

  const openAuthModal = (mode) => {
    setAuthMode(mode);
    setAuthError('');
    setAuthEmail('');
    setAuthPassword('');
    setShowAuthModal(true);
  };

  // Combined auth submit handler
  const handleAuthSubmit = (e) => {
    if (authMode === 'signup') {
      handleSignup(e);
    } else {
      handleLogin(e);
    }
  };

  // --- DATABASE REPROCESSING ---
  // Define the current schema version - increment this when new fields are added
  const CURRENT_SCHEMA_VERSION = 3; // v3 fixed country fetching for external airports

  // Check if a flight needs reprocessing (missing new fields)
  const flightNeedsReprocessing = (flight) => {
    // If schema version is current, no reprocessing needed
    if (flight.schemaVersion && flight.schemaVersion >= CURRENT_SCHEMA_VERSION) return false;
    // Otherwise, check for missing country/continent data
    if (flight.originCountry === undefined || flight.destCountry === undefined) return true;
    if (flight.originContinent === undefined || flight.destContinent === undefined) return true;
    // Also reprocess if continent is 'Unknown' (country might not have been fetched properly)
    if (flight.originContinent === 'Unknown' || flight.destContinent === 'Unknown') return true;
    // Also reprocess if country is empty string
    if (flight.originCountry === '' || flight.destCountry === '') return true;
    return true; // schemaVersion is outdated
  };

  // Count flights that need reprocessing
  const getFlightsNeedingUpdate = () => {
    return flights.filter(f => flightNeedsReprocessing(f));
  };

  // Reprocess a single flight to add missing data
  const reprocessFlight = (flight) => {
    const originAirport = AIRPORTS_DATABASE.find(a => a.code === flight.origin);
    const destAirport = AIRPORTS_DATABASE.find(a => a.code === flight.destination);
    
    // Get country - use existing if valid, otherwise look up
    const originCountry = (flight.originCountry && flight.originCountry !== '') 
      ? flight.originCountry 
      : (originAirport?.country || '');
    const destCountry = (flight.destCountry && flight.destCountry !== '') 
      ? flight.destCountry 
      : (destAirport?.country || '');
    
    // Get continent - recalculate from country (in case country was fixed)
    const originContinent = getContinent(originCountry);
    const destContinent = getContinent(destCountry);
    
    const updatedFlight = {
      ...flight,
      originCountry,
      destCountry,
      originContinent: originContinent !== 'Unknown' ? originContinent : (flight.originContinent || 'Unknown'),
      destContinent: destContinent !== 'Unknown' ? destContinent : (flight.destContinent || 'Unknown'),
      schemaVersion: CURRENT_SCHEMA_VERSION
    };

    // Also update legs if present
    if (updatedFlight.legs && updatedFlight.legs.length > 0) {
      updatedFlight.legs = updatedFlight.legs.map(leg => {
        const legOrigin = AIRPORTS_DATABASE.find(a => a.code === leg.origin);
        const legDest = AIRPORTS_DATABASE.find(a => a.code === leg.destination);
        
        const legOriginCountry = (leg.originCountry && leg.originCountry !== '') 
          ? leg.originCountry 
          : (legOrigin?.country || '');
        const legDestCountry = (leg.destCountry && leg.destCountry !== '') 
          ? leg.destCountry 
          : (legDest?.country || '');
        
        return {
          ...leg,
          originCountry: legOriginCountry,
          destCountry: legDestCountry,
          originContinent: getContinent(legOriginCountry),
          destContinent: getContinent(legDestCountry)
        };
      });
    }

    return updatedFlight;
  };

  // Reprocess all flights that need updating
  const handleReprocessDatabase = async () => {
    const flightsToUpdate = getFlightsNeedingUpdate();
    if (flightsToUpdate.length === 0) return;

    setIsReprocessing(true);
    setReprocessProgress({ current: 0, total: flightsToUpdate.length });

    try {
      const updatedFlights = flightsRef.current.map((flight) => {
        if (flightNeedsReprocessing(flight)) {
          setReprocessProgress(prev => ({ ...prev, current: prev.current + 1 }));
          return reprocessFlight(flight);
        }
        return flight;
      });

      commitFlights(updatedFlights);

      showAlert(`Updated ${flightsToUpdate.length} flight${flightsToUpdate.length > 1 ? 's' : ''} with new data.`, { tone: 'success', title: 'Flights updated' });
    } catch (error) {
      console.error('Error reprocessing database:', error);
      showAlert('Error updating flights. Please try again.', { tone: 'error', title: 'Update failed' });
    } finally {
      setIsReprocessing(false);
      setReprocessProgress({ current: 0, total: 0 });
    }
  };

  // Delete a suggested flight from the list
  const handleDeleteSuggestion = (flightId) => {
    setSuggestedFlights(prev => prev.filter(f => f.id !== flightId));
  };

  // ── Gmail import ─────────────────────────────────────────────────────────
  // The scan runs entirely in this browser with a short-lived, read-only token
  // that is kept in memory only for the duration of the scan.
  const finishGmailImport = () => {
    if (gmailAuthTimeoutRef.current) {
      clearTimeout(gmailAuthTimeoutRef.current);
      gmailAuthTimeoutRef.current = null;
    }
    gmailScanAbortRef.current = null;
    setImporting(false);
    setImportProgress(p => ({ ...p, show: false }));
  };

  const handleGmailImport = () => {
    if (!authUser) {
      openAuthModal('login');
      return;
    }
    if (!(window.google && window.google.accounts && window.google.accounts.oauth2)) {
      showAlert('Google sign-in is still loading (or is blocked by an ad/tracker blocker). Please wait a moment and try again.', { tone: 'info', title: 'Google sign-in not ready' });
      return;
    }
    setShowGmailRange(true);
  };

  // ── Import from a pasted / dropped email (any mail provider) ─────────────
  // Parsed in this browser only; the text and files are dropped afterwards.
  const handlePasteImport = ({ text, files }) => {
    let result;
    try {
      result = importFlightsFromEmails({ text, files, existingFlights: flightsRef.current });
    } catch (e) {
      console.error('Email import failed');
      showAlert('That email could not be read. Try copying its text and pasting it instead.', { tone: 'error', title: 'Could not read the email' });
      return;
    }
    if (result.suggestions.length === 0) {
      showAlert('No flight could be read from that. Make sure you copied the whole booking confirmation (route, date and flight number), or add the flight manually.',
        { tone: 'info', title: 'No flight found' });
      return; // the dialog stays open so the text can be corrected
    }
    setShowPasteImport(false);
    setSuggestedFlights(result.suggestions);
    setImportSummary({ ...result.stats, found: result.suggestions.length });
    setShowImport(true);
  };

  const runGmailScan = async (accessToken, dateRange) => {
    const controller = new AbortController();
    gmailScanAbortRef.current = controller;
    setImportProgress({
      show: true, provider: 'gmail', phase: 'searching', currentQuery: 0, totalQueries: 1,
      currentEmail: 0, totalEmails: 0, foundFlights: 0, currentQueryText: 'Starting…'
    });
    try {
      const { suggestions, stats } = await scanGmailForFlights({
        accessToken,
        from: dateRange.from,
        to: dateRange.to,
        existingFlights: flightsRef.current,
        signal: controller.signal,
        onProgress: (update) => setImportProgress(p => ({ ...p, ...update, show: true })),
      });
      setSuggestedFlights(suggestions);
      setImportSummary({ ...stats, found: suggestions.length });
      setShowImport(true);
    } catch (err) {
      if (!(err instanceof GmailScanError && err.code === 'aborted')) {
        console.error('Gmail import failed:', err && err.code ? err.code : 'error');
        showAlert(err instanceof GmailScanError ? err.message : 'An error occurred while scanning your email. Please try again.', { tone: 'error', title: 'Gmail scan stopped' });
      }
    } finally {
      // Hand the token back so it cannot be reused after the scan.
      try { window.google.accounts.oauth2.revoke(accessToken, () => {}); } catch (e) { /* ignore */ }
      // …and directly as well, so that it does not depend on how Google's
      // library does it. (The answer cannot be read; revoking twice is harmless.)
      fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST', mode: 'no-cors',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `token=${encodeURIComponent(accessToken)}`,
      }).catch(() => {});
      finishGmailImport();
    }
  };

  // Called from the "Search" button of the date-range dialog. The Google popup
  // must be opened directly from that click, so nothing asynchronous happens first.
  const startGmailScan = (dateRange) => {
    setShowGmailRange(false);
    setImporting(true);
    try {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: SCOPES,
        callback: (resp) => {
          if (gmailAuthTimeoutRef.current) {
            clearTimeout(gmailAuthTimeoutRef.current);
            gmailAuthTimeoutRef.current = null;
          }
          if (!resp || resp.error || !resp.access_token) {
            finishGmailImport();
            if (resp && resp.error !== 'access_denied') showAlert('Google sign-in failed. Please try again.', { tone: 'error', title: 'Google sign-in failed' });
            return;
          }
          if (!window.google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPES)) {
            finishGmailImport();
            showAlert('To find your flights, please tick the Gmail permission when Google asks. LogBook only reads flight emails, in your browser.', { tone: 'info', title: 'Gmail permission needed' });
            return;
          }
          runGmailScan(resp.access_token, dateRange);
        },
        error_callback: (error) => {
          finishGmailImport();
          if (error && error.type === 'popup_failed_to_open') {
            showAlert('The Google sign-in window was blocked. Please allow pop-ups for this site and try again.', { tone: 'warning', title: 'Pop-up blocked' });
          }
        },
      });
      // Safety net: if the popup never reports back, re-enable the button.
      gmailAuthTimeoutRef.current = setTimeout(() => {
        gmailAuthTimeoutRef.current = null;
        if (!gmailScanAbortRef.current) finishGmailImport();
      }, 180000);
      tokenClient.requestAccessToken({ prompt: '' });
    } catch (err) {
      console.error('Error requesting Gmail access');
      finishGmailImport();
      showAlert('Could not open Google sign-in. Please check that pop-ups are allowed and try again.', { tone: 'warning', title: 'Pop-up blocked' });
    }
  };

  // ── Outlook / Hotmail / Microsoft 365 ─────────────────────────────────────
  // Same flow as Gmail. Called from the "Search" click of the date dialog: the
  // Microsoft window must open directly from that click.
  const startOutlookScan = async (dateRange) => {
    setShowOutlookRange(false);
    setImporting(true);
    let token = null;
    try {
      token = await requestMicrosoftToken({ clientId: MICROSOFT_CLIENT_ID, scope: MICROSOFT_SCOPE, redirectUri: microsoftRedirectUri() });
    } catch (err) {
      finishGmailImport();
      const code = err instanceof MicrosoftAuthError ? err.code : 'failed';
      if (code === 'popup') showAlert('The Microsoft sign-in window was blocked. Please allow pop-ups for this site and try again.', { tone: 'warning', title: 'Pop-up blocked' });
      else if (code === 'denied') showAlert('To find your flights, please accept the mail permission when Microsoft asks. LogBook only reads flight emails, in your browser.', { tone: 'info', title: 'Outlook permission needed' });
      else if (code !== 'cancelled') showAlert('Microsoft sign-in failed. Please try again.', { tone: 'error', title: 'Microsoft sign-in failed' });
      return;
    }

    const controller = new AbortController();
    gmailScanAbortRef.current = controller;
    setImportProgress({
      show: true, provider: 'outlook', phase: 'searching', currentQuery: 0, totalQueries: 1,
      currentEmail: 0, totalEmails: 0, foundFlights: 0, currentQueryText: 'Starting…'
    });
    try {
      const { suggestions, stats } = await scanOutlookForFlights({
        accessToken: token,
        from: dateRange.from,
        to: dateRange.to,
        existingFlights: flightsRef.current,
        signal: controller.signal,
        onProgress: (update) => setImportProgress(p => ({ ...p, ...update, show: true })),
      });
      setSuggestedFlights(suggestions);
      setImportSummary({ ...stats, found: suggestions.length });
      setShowImport(true);
    } catch (err) {
      if (!(err instanceof GmailScanError && err.code === 'aborted')) {
        console.error('Outlook import failed:', err && err.code ? err.code : 'error');
        showAlert(err instanceof GmailScanError ? err.message : 'An error occurred while scanning your email. Please try again.', { tone: 'error', title: 'Outlook scan stopped' });
      }
    } finally {
      token = null; // kept nowhere else; it expires by itself within the hour
      finishGmailImport();
    }
  };

  const cancelGmailScan = () => {
    if (gmailScanAbortRef.current) gmailScanAbortRef.current.abort();
  };

  // Refresh landmarks for specific flights
  const handleRefreshLandmarks = async (flightIds) => {
    const idSet = new Set(flightIds);
    setIsReprocessing(true);
    setReprocessProgress({ current: 0, total: idSet.size });

    try {
      // One flight at a time: the geocoder is rate-limited and progress stays meaningful.
      const refreshed = new Map();
      for (const flight of flightsRef.current) {
        if (!idSet.has(flight.id)) continue;
        setStatusMsg(`Refreshing landmarks for ${flight.origin} → ${flight.destination}...`);
        try {
          const from = await fetchAirportData(AIRPORTS_DATABASE, flight.origin);
          const to = await fetchAirportData(AIRPORTS_DATABASE, flight.destination);
          if (from && to) {
            let allFeatures = [];
            let legs = flight.legs;
            if (flight.legs && flight.legs.length > 1) {
              legs = [];
              for (const leg of flight.legs) {
                const legFrom = await fetchAirportData(AIRPORTS_DATABASE, leg.origin);
                const legTo = await fetchAirportData(AIRPORTS_DATABASE, leg.destination);
                if (legFrom && legTo) {
                  const legFeatures = await detectLandmarks(legFrom, legTo);
                  allFeatures = [...new Set([...allFeatures, ...legFeatures])];
                  legs.push({ ...leg, featuresCrossed: legFeatures });
                } else {
                  legs.push(leg);
                }
              }
            } else {
              allFeatures = await detectLandmarks(from, to);
              if (flight.legs && flight.legs.length === 1) legs = [{ ...flight.legs[0], featuresCrossed: allFeatures }];
            }
            refreshed.set(flight.id, { featuresCrossed: allFeatures, legs, landmarkVersion: LANDMARK_DETECTION_VERSION });
          }
        } catch (e) {
          console.error('Landmark refresh failed for one flight:', e.message);
        }
        setReprocessProgress(prev => ({ ...prev, current: prev.current + 1 }));
      }

      // Merge into the *current* list so edits made while this ran are not lost.
      commitFlights(flightsRef.current.map(f => {
        const r = refreshed.get(f.id);
        if (!r) return f;
        const next = { ...f, featuresCrossed: r.featuresCrossed, landmarkVersion: r.landmarkVersion };
        if (r.legs) next.legs = r.legs;
        return next;
      }));

      showAlert(`Refreshed landmarks for ${refreshed.size} flight${refreshed.size === 1 ? '' : 's'}.`, { tone: 'success', title: 'Landmarks refreshed' });
    } catch (error) {
      console.error('Error refreshing landmarks:', error);
      showAlert('Error refreshing landmarks. Please try again.', { tone: 'error', title: 'Refresh failed' });
    } finally {
      setIsReprocessing(false);
      setReprocessProgress({ current: 0, total: 0 });
      setStatusMsg('');
    }
  };


  // --- SAVE & IMPORT LOGIC ---
  // Resolves to true when the flight(s) were saved.
  const handleSaveOrImport = async (flightData, isImport = false) => {
    if (!authUser) {
      openAuthModal('login');
      return false;
    }

    if (!isImport) return handleSaveOrImportSingle(flightData, false, false);

    // Imported suggestions: keep only the flight fields (no booking reference,
    // message id or parser metadata ever reaches the logbook).
    if (flightData.isRoundTrip && flightData.outboundFlight && flightData.returnFlight) {
      setIsVerifying(true);
      try {
        setStatusMsg('Adding outbound flight...');
        const outboundOk = await handleSaveOrImportSingle(toSavableFlight(flightData.outboundFlight), true, true, true);
        if (!outboundOk) return false;
        setStatusMsg('Adding return flight...');
        const returnOk = await handleSaveOrImportSingle(toSavableFlight(flightData.returnFlight), true, true, true);
        if (returnOk) {
          setSuggestedFlights(prev => prev.filter(f => f.id !== flightData.id));
        } else {
          // Outbound is saved; leave only the return flight in the list.
          setSuggestedFlights(prev => prev.map(f => (f.id === flightData.id ? { ...flightData.returnFlight } : f)));
        }
        return returnOk;
      } catch (e) {
        console.error('Error adding round trip:', e.message);
        showAlert('Error adding round trip. Please try again.', { tone: 'error', title: 'Could not add flight' });
        return false;
      } finally {
        setIsVerifying(false);
        setStatusMsg('');
      }
    }

    const ok = await handleSaveOrImportSingle(toSavableFlight(flightData), true, false, true);
    if (ok) setSuggestedFlights(prev => prev.filter(f => f.id !== flightData.id));
    return ok;
  };

  const handleSaveOrImportSingle = async (flightData, isImport = false, skipStatusReset = false, skipFormReset = false) => {
    // An import never edits an existing flight.
    const editing = isImport ? null : editingFlight;
    setIsVerifying(true);
    setStatusMsg('Verifying Airports...');
    try {
        const from = await fetchAirportData(AIRPORTS_DATABASE, flightData.origin);
        const to = await fetchAirportData(AIRPORTS_DATABASE, flightData.destination);

        // STRICT VALIDATION: Check if airports exist AND have valid numbers
        const valid = (a) => a && Number.isFinite(a.lat) && Number.isFinite(a.lon);
        if (!valid(from) || !valid(to)) {
            const missing = [!valid(from) && flightData.origin, !valid(to) && flightData.destination].filter(Boolean).join(' and ');
            showAlert(`Could not find airport ${missing}. Please enter a 3-letter IATA code (e.g. VCE) or 4-letter ICAO code (e.g. LIPZ).`, { tone: 'warning', title: 'Airport not found' });
            return false;
        }
        if (from.code === to.code) {
            showAlert('Origin and destination are the same airport.', { tone: 'warning', title: 'Check the route' });
            return false;
        }

        // Build legs array
        let legs = [];
        let totalDistance = 0;
        let allFeatures = [];

        const validVias = (flightData.viaAirports || []).filter(v => v && v.trim());
        if (flightData.hasLayover && validVias.length > 0) {
            // Verify all via airports
            const viaData = [];
            for (let i = 0; i < validVias.length; i++) {
                setStatusMsg(`Verifying connection ${i + 1}: ${validVias[i]}...`);
                const viaAirport = await fetchAirportData(AIRPORTS_DATABASE, validVias[i]);
                if (!valid(viaAirport)) {
                    showAlert(`Could not find connection airport ${validVias[i]}. Please check the code.`, { tone: 'warning', title: 'Airport not found' });
                    return false;
                }
                viaData.push(viaAirport);
            }

            // Build legs: origin -> via1 -> via2 -> ... -> destination
            const allStops = [from, ...viaData, to];
            const legAirlines = flightData.legAirlines || [];
            const legAircraftTypes = flightData.legAircraftTypes || [];
            const legServiceClasses = flightData.legServiceClasses || [];
            const previousLegs = (editing && editing.legs) || [];

            for (let i = 0; i < allStops.length - 1; i++) {
                const legFrom = allStops[i];
                const legTo = allStops[i + 1];
                const legDist = calculateDistance(legFrom.lat, legFrom.lon, legTo.lat, legTo.lon);
                totalDistance += legDist;

                let legFeatures = [];
                if (flightData.checkLandmarks) {
                    setStatusMsg(`Analyzing leg ${i + 1}: ${legFrom.code} → ${legTo.code}...`);
                    legFeatures = await detectLandmarks(legFrom, legTo);
                } else {
                    // Keep landmarks already known for an unchanged leg.
                    const same = previousLegs.find(l => l.origin === legFrom.code && l.destination === legTo.code);
                    if (same && Array.isArray(same.featuresCrossed)) legFeatures = same.featuresCrossed;
                }
                allFeatures = [...new Set([...allFeatures, ...legFeatures])];

                legs.push({
                    origin: legFrom.code,
                    destination: legTo.code,
                    originCity: legFrom.city,
                    destCity: legTo.city,
                    originCountry: legFrom.country || '',
                    destCountry: legTo.country || '',
                    originContinent: getContinent(legFrom.country),
                    destContinent: getContinent(legTo.country),
                    airline: legAirlines[i] || flightData.airline || '',
                    aircraftType: legAircraftTypes[i] || flightData.aircraftType || '',
                    serviceClass: legServiceClasses[i] || flightData.serviceClass || 'Economy',
                    distance: legDist,
                    featuresCrossed: legFeatures
                });
            }
        } else {
            // Single leg flight (no layover)
            const isEditWithSameRoute = editing &&
                editing.origin === from.code &&
                editing.destination === to.code &&
                !(editing.legs && editing.legs.length > 1); // Only if original was also single-leg

            const dist = calculateDistance(from.lat, from.lon, to.lat, to.lon);
            let features;

            if (flightData.checkLandmarks) {
                features = await detectLandmarks(from, to);
            } else if (isEditWithSameRoute) {
                features = editing.featuresCrossed || [];
            } else {
                const sameRoute = flightsRef.current.find(f =>
                    f.origin === from.code && f.destination === to.code &&
                    !(f.legs && f.legs.length > 1) && f.featuresCrossed && f.featuresCrossed.length > 0
                );
                features = sameRoute ? sameRoute.featuresCrossed : [];
            }

            totalDistance = dist;
            allFeatures = features;

            legs.push({
                origin: from.code,
                destination: to.code,
                originCity: from.city,
                destCity: to.city,
                originCountry: from.country || '',
                destCountry: to.country || '',
                originContinent: getContinent(from.country),
                destContinent: getContinent(to.country),
                airline: flightData.airline || '',
                aircraftType: flightData.aircraftType || '',
                serviceClass: flightData.serviceClass || 'Economy',
                distance: dist,
                featuresCrossed: features
            });
        }

        // Calculate total passengers from all legs (each leg may have different aircraft)
        const pax = legs.reduce((sum, leg) => sum + getPassengerEstimate(leg.aircraftType), 0);

        // Remove form-only fields from the data to be saved
        const { checkLandmarks, hasLayover, viaAirports, legAirlines, legAircraftTypes, legServiceClasses, ...flightDataToSave } = flightData;

        const base = editing || {};
        const landmarksKnown = flightData.checkLandmarks || allFeatures.length > 0;
        const newRecord = {
            ...base,                 // keeps notes and anything else the form does not edit
            ...flightDataToSave,
            id: (editing && editing.id) || generateId(),
            origin: from.code,       // canonical code, whatever was typed ("vce", "(VCE)", "LIPZ")
            destination: to.code,
            date: flightData.date || '',
            returnDate: flightData.isRoundTrip ? (flightData.returnDate || '') : '',
            isRoundTrip: flightData.isRoundTrip || false,
            flightNumber: (flightData.flightNumber || '').replace(/\s+/g, '').toUpperCase(),
            distance: totalDistance,
            originCity: from.city,
            destCity: to.city,
            originCountry: from.country || '',
            destCountry: to.country || '',
            originContinent: getContinent(from.country),
            destContinent: getContinent(to.country),
            featuresCrossed: allFeatures,
            landmarkVersion: flightData.checkLandmarks
                ? LANDMARK_DETECTION_VERSION
                : (landmarksKnown ? (base.landmarkVersion || 1) : 0),
            passengerCount: pax,
            legs: legs,
            legCount: legs.length,
            schemaVersion: CURRENT_SCHEMA_VERSION
        };

        const currentFlights = flightsRef.current;
        const isEdit = Boolean(editing) && currentFlights.some(f => f.id === editing.id);
        const updated = isEdit
            ? currentFlights.map(f => (f.id === editing.id ? newRecord : f))
            : [newRecord, ...currentFlights];

        commitFlights(updated);

        // Keep the shared registry in step (only for users who opted in)
        if (authUser && flightMatchingOptIn) {
          try {
            if (isEdit && registryKey(editing) && registryKey(editing) !== registryKey(newRecord) &&
                !updated.some(f => registryKey(f) === registryKey(editing))) {
              await leaveFlightRegistry(editing);
            }
            if (registryKey(newRecord)) await joinFlightRegistry(newRecord);
          } catch (regError) {
            console.error('Error registering flight:', regError.code || regError.message);
          }
        }

        // Tell the user it worked.
        {
          const route = (newRecord.legs && newRecord.legs.length > 1)
            ? [newRecord.legs[0].origin, ...newRecord.legs.map(l => l.destination)].join(' → ')
            : `${newRecord.origin} ${newRecord.isRoundTrip ? '⇄' : '→'} ${newRecord.destination}`;
          const detail = [route, newRecord.date ? formatDate(newRecord.date) : ''].filter(Boolean).join(' · ');
          const source = isImport ? null : formSourceRef.current;
          const title = isEdit ? 'Flight updated'
            : source === 'copy' ? 'Copy added to your logbook'
            : source === 'reverse' ? 'Reversed flight added to your logbook'
            : newRecord.isRoundTrip ? 'Round trip added to your logbook' : 'Flight added to your logbook';
          showToast(title, { detail });
          if (!isImport) formSourceRef.current = null;
        }

        // Only reset form if not skipping (imports never touch the form)
        if (!skipFormReset) {
          setShowForm(false);
          setEditingFlight(null);
          setFormData({
              origin: '', destination: '', date: '', returnDate: '', flightNumber: '', aircraftType: '', airline: '',
              serviceClass: 'Economy', checkLandmarks: false, hasLayover: false, isRoundTrip: false,
              viaAirports: [''], legAirlines: ['', ''], legAircraftTypes: ['', ''], legServiceClasses: ['Economy', 'Economy'],
              paymentType: 'money', paymentAmount: ''
          });
          setAirportSuggestions([]);
          setActiveAirportField(null);
        }
        return true;
    } catch (e) {
        console.error('Error saving flight:', e.message);
        if (skipStatusReset) {
            throw e; // Rethrow to let parent handle it
        }
        showAlert("Error saving flight. Please try again.", { tone: 'error', title: 'Could not save flight' });
        return false;
    } finally {
        if (!skipStatusReset) {
            setIsVerifying(false);
            setStatusMsg('');
        }
    }
  };

  const handleSubmit = async (e) => {
      e.preventDefault();
      if (isVerifying) return; // already saving

      if (formData.isRoundTrip && formData.returnDate && formData.date && formData.returnDate < formData.date) {
        showAlert('The return date cannot be before the departure date.', { tone: 'warning', title: 'Check the dates' });
        return;
      }

      // For round trips, we save as a single flight record with isRoundTrip flag
      // The distance will be for one way, but stats will count it as 2x
      const dataToSave = {
        ...formData,
        id: editingFlight ? editingFlight.id : null,
      };

      handleSaveOrImport(dataToSave);
  };


  // All derived stats (totals, unique counts, groupings) computed via custom hook
  const {
    totalFlightLegs, totalMiles, totalPassengers,
    uniqueCountries, uniqueContinents, uniqueAirports,
    totalCarbonKg, totalCarbonTons, totalFlightCarbonKg, totalFlightCarbonTons,
    allFeatures, topFeatures, allAirlines, topAirlines,
    allAircraft, topAircraft,
    totalFlightsWithAirlines, sortedAlliances, dominantAlliance,
    sortedClasses, milesByClass, sortedCarbonByClass,
    paymentStats, groupedFlights, sortedGroups,
    groupedByCountry, groupedByContinent,
  } = useFlightStats(flights);
  
  
  // Save sort mode preference
  useEffect(() => {
    localStorage.setItem('flightSortMode', sortMode);
  }, [sortMode]);
  
  // Handler to copy/duplicate a flight
  const handleUpdateFlightNotes = async (flightId, notes) => {
    const target = flightsRef.current.find(f => f.id === flightId);
    if (!target) return;
    const unchanged = (target.notes || '') === (notes || '');
    commitFlights(flightsRef.current.map(f => (f.id === flightId ? { ...f, notes } : f)));
    if (!unchanged) {
      showToast(notes ? 'Notes saved' : 'Notes removed', {
        detail: [`${target.origin} → ${target.destination}`, target.date ? formatDate(target.date) : ''].filter(Boolean).join(' · '),
      });
    }
  };

  const handleCopyFlight = (flight) => {
    setEditingFlight(null); // Not editing, creating new
    formSourceRef.current = 'copy';
    showToast('Flight copied', { detail: `${flight.origin} → ${flight.destination} · choose a date and save to add it` });
    
    // Check if flight has multiple legs
    const hasMultipleLegs = flight.legs && flight.legs.length > 1;
    
    if (hasMultipleLegs) {
      // Extract via airports and leg details from legs
      const viaAirports = flight.legs.slice(1).map(leg => leg.origin);
      const legAirlines = flight.legs.map(leg => leg.airline || '');
      const legAircraftTypes = flight.legs.map(leg => leg.aircraftType || '');
      const legServiceClasses = flight.legs.map(leg => leg.serviceClass || 'Economy');
      
      setFormData({
        origin: flight.origin,
        destination: flight.destination,
        airline: '',
        aircraftType: '',
        serviceClass: 'Economy',
        date: '', // Clear date so user must enter new one
        flightNumber: '',
        returnDate: '',
        checkLandmarks: false,
        hasLayover: true,
        isRoundTrip: false,
        viaAirports: viaAirports.length > 0 ? viaAirports : [''],
        legAirlines: legAirlines,
        legAircraftTypes: legAircraftTypes,
        legServiceClasses: legServiceClasses,
        paymentType: 'money',
        paymentAmount: ''
      });
    } else {
      const singleLeg = flight.legs && flight.legs[0];
      setFormData({
        origin: flight.origin,
        destination: flight.destination,
        airline: flight.airline || (singleLeg ? singleLeg.airline : '') || '',
        aircraftType: flight.aircraftType || (singleLeg ? singleLeg.aircraftType : '') || '',
        serviceClass: flight.serviceClass || (singleLeg ? singleLeg.serviceClass : '') || 'Economy',
        date: '', // Clear date so user must enter new one
        flightNumber: '',
        returnDate: '',
        checkLandmarks: false,
        hasLayover: false,
        isRoundTrip: false,
        viaAirports: [''],
        legAirlines: ['', ''],
        legAircraftTypes: ['', ''],
        legServiceClasses: ['Economy', 'Economy'],
        paymentType: 'money',
        paymentAmount: ''
      });
    }
    setShowForm(true);
  };

  // Handler to create a return flight (reverse origin and destination)
  const handleReverseFlight = (flight) => {
    setEditingFlight(null); // Not editing, creating new
    formSourceRef.current = 'reverse';
    showToast('Flight reversed', { detail: `${flight.destination} → ${flight.origin} · choose a date and save to add it` });
    
    // Check if flight has multiple legs
    const hasMultipleLegs = flight.legs && flight.legs.length > 1;
    
    if (hasMultipleLegs) {
      // Reverse the entire route: destination becomes origin, via airports are reversed
      const reversedLegs = [...flight.legs].reverse();
      // Reversed route D→C→B→A stops at the origin of every original leg but the first.
      const viaAirports = reversedLegs.slice(0, -1).map(leg => leg.origin);
      const legAirlines = reversedLegs.map(leg => leg.airline || '');
      const legAircraftTypes = reversedLegs.map(leg => leg.aircraftType || '');
      const legServiceClasses = reversedLegs.map(leg => leg.serviceClass || 'Economy');
      
      setFormData({
        origin: flight.destination, // Swap
        destination: flight.origin, // Swap
        airline: '',
        aircraftType: '',
        serviceClass: 'Economy',
        date: '', // Clear date so user must enter new one
        flightNumber: '',
        returnDate: '',
        checkLandmarks: false,
        hasLayover: true,
        isRoundTrip: false,
        viaAirports: viaAirports.length > 0 ? viaAirports : [''],
        legAirlines: legAirlines,
        legAircraftTypes: legAircraftTypes,
        legServiceClasses: legServiceClasses,
        paymentType: 'money',
        paymentAmount: ''
      });
    } else {
      const singleLeg = flight.legs && flight.legs[0];
      setFormData({
        origin: flight.destination, // Swap
        destination: flight.origin, // Swap
        airline: flight.airline || (singleLeg ? singleLeg.airline : '') || '',
        aircraftType: flight.aircraftType || (singleLeg ? singleLeg.aircraftType : '') || '',
        serviceClass: flight.serviceClass || (singleLeg ? singleLeg.serviceClass : '') || 'Economy',
        date: '', // Clear date so user must enter new one
        flightNumber: '',
        returnDate: '',
        checkLandmarks: false,
        hasLayover: false,
        isRoundTrip: false,
        viaAirports: [''],
        legAirlines: ['', ''],
        legAircraftTypes: ['', ''],
        legServiceClasses: ['Economy', 'Economy'],
        paymentType: 'money',
        paymentAmount: ''
      });
    }
    setShowForm(true);
  };

  // Handler to edit a specific flight within a group
  const handleEditFlight = (flight) => {
    setEditingFlight(flight);
    formSourceRef.current = null;
    
    // Check if flight has multiple legs
    const hasMultipleLegs = flight.legs && flight.legs.length > 1;
    
    if (hasMultipleLegs) {
      // Extract via airports (middle stops) and leg details from legs
      const viaAirports = [];
      for (let i = 1; i < flight.legs.length; i++) {
        viaAirports.push(flight.legs[i].origin);
      }
      const legAirlines = flight.legs.map(leg => leg.airline || '');
      const legAircraftTypes = flight.legs.map(leg => leg.aircraftType || '');
      const legServiceClasses = flight.legs.map(leg => leg.serviceClass || 'Economy');
      
      setFormData({
        origin: flight.origin,
        destination: flight.destination,
        airline: '',
        aircraftType: '',
        flightNumber: flight.flightNumber || '',
        serviceClass: 'Economy',
        date: flight.date || '',
        returnDate: flight.returnDate || '',
        checkLandmarks: false,
        hasLayover: true,
        isRoundTrip: flight.isRoundTrip || false,
        viaAirports: viaAirports.length > 0 ? viaAirports : [''],
        legAirlines: legAirlines,
        legAircraftTypes: legAircraftTypes,
        legServiceClasses: legServiceClasses,
        paymentType: flight.paymentType || 'money',
        paymentAmount: flight.paymentAmount || ''
      });
    } else {
      const singleLeg = flight.legs && flight.legs[0];
      setFormData({
        origin: flight.origin,
        destination: flight.destination,
        airline: flight.airline || (singleLeg ? singleLeg.airline : '') || '',
        aircraftType: flight.aircraftType || (singleLeg ? singleLeg.aircraftType : '') || '',
        flightNumber: flight.flightNumber || '',
        serviceClass: flight.serviceClass || (singleLeg ? singleLeg.serviceClass : '') || 'Economy',
        date: flight.date || '',
        returnDate: flight.returnDate || '',
        checkLandmarks: false,
        hasLayover: false,
        isRoundTrip: flight.isRoundTrip || false,
        viaAirports: [''],
        legAirlines: ['', ''],
        legAircraftTypes: ['', ''],
        legServiceClasses: ['Economy', 'Economy'],
        paymentType: flight.paymentType || 'money',
        paymentAmount: flight.paymentAmount || ''
      });
    }
    setShowForm(true);
  };

  // Handler to delete a specific flight by unique ID
  const handleDeleteFlight = async (flightId) => {
    if (!flightId) return;
    const target = flightsRef.current.find(x => x.id === flightId);
    if (!target) return;
    const when = target.date ? ` on ${formatDate(target.date)}` : '';
    const what = `${target.origin} → ${target.destination}${when}`;
    const confirmed = await showConfirm(
      `${what} will be removed from your logbook. This cannot be undone.`,
      { title: 'Delete this flight?', danger: true, confirmLabel: 'Delete flight' });
    if (!confirmed) return;

    const updated = flightsRef.current.filter(x => x.id !== flightId);
    commitFlights(updated);
    showToast('Flight deleted', { detail: [`${target.origin} → ${target.destination}`, target.date ? formatDate(target.date) : ''].filter(Boolean).join(' · ') });

    // Stop listing the user as a passenger of a flight they no longer have.
    if (target && authUser && flightMatchingOptIn && registryKey(target) &&
        !updated.some(f => registryKey(f) === registryKey(target))) {
      try { await leaveFlightRegistry(target); } catch (e) { console.error('Registry update failed:', e.code || e.message); }
    }
  };

  // Handle landing page dismissal
  const handleStartAddingFlights = () => {
    localStorage.setItem('landingDismissed', 'true');
    setShowLanding(false);
    if (!authUser) {
      openAuthModal('signup');
    }
  };

  // Show landing page for non-logged-in users who haven't dismissed it
  if (showLanding && !authUser && !authLoading) {
    return (
      <LandingPage
        handleStartAddingFlights={handleStartAddingFlights}
        setShowLanding={setShowLanding}
        openAuthModal={openAuthModal}
        showAuthModal={showAuthModal}
        setShowAuthModal={setShowAuthModal}
        authMode={authMode}
        setAuthMode={setAuthMode}
        authEmail={authEmail}
        setAuthEmail={setAuthEmail}
        authPassword={authPassword}
        setAuthPassword={setAuthPassword}
        authError={authError}
        showPassword={showPassword}
        setShowPassword={setShowPassword}
        handleAuthSubmit={handleAuthSubmit}
      />
    );
  }

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto', padding: '40px 20px', fontFamily: 'sans-serif' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '40px', flexWrap: 'wrap', gap: '15px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h1 style={{ margin: 0 }}>FlightLog</h1>
          <span style={{
            background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
            color: '#fff',
            fontSize: '10px',
            fontWeight: '700',
            padding: '3px 8px',
            borderRadius: '6px',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            boxShadow: '0 2px 4px rgba(99, 102, 241, 0.3)'
          }}>
            Beta
          </span>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Auth UI */}
          {authLoading ? (
            <Loader2 className="animate-spin" size={20} style={{ color: '#888' }} />
          ) : authUser ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {editingNickname ? (
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '6px', 
                  padding: '4px 8px', 
                  background: '#f0fdf4', 
                  borderRadius: '20px'
                }}>
                  <input
                    type="text"
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    maxLength={40}
                    placeholder="Enter nickname"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveNickname();
                      if (e.key === 'Escape') {
                        setEditingNickname(false);
                        setNicknameInput(nickname);
                      }
                    }}
                    style={{
                      border: '1px solid #d1d5db',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      fontSize: '13px',
                      width: '120px',
                      outline: 'none'
                    }}
                  />
                  <button
                    onClick={handleSaveNickname}
                    style={{
                      background: '#10b981',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      cursor: 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    Save
                  </button>
                  <button
                    onClick={() => {
                      setEditingNickname(false);
                      setNicknameInput(nickname);
                    }}
                    style={{
                      background: '#f3f4f6',
                      color: '#666',
                      border: '1px solid #d1d5db',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      cursor: 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div 
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '8px', 
                    padding: '8px 12px', 
                    background: '#f0fdf4', 
                    borderRadius: '20px',
                    fontSize: '13px',
                    color: '#166534',
                    cursor: 'pointer'
                  }}
                  onClick={() => {
                    setNicknameInput(nickname || '');
                    setEditingNickname(true);
                  }}
                  title="Click to edit nickname"
                >
                  <User size={16} />
                  <span style={{ maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {getDisplayName()}
                  </span>
                  <Edit2 size={12} style={{ opacity: 0.6 }} />
                </div>
              )}
              {/* Landmark refresh button — always accessible */}
              <button
                onClick={() => {
                  const flightsToProcess = [
                    ...getFlightsNeedingLandmarkRefresh(flights),
                    ...getFlightsForLandmarkAddition(flights),
                  ];
                  const ids = flightsToProcess.length > 0
                    ? [...new Set(flightsToProcess.map(f => f.id))]
                    : flights.map(f => f.id);
                  handleRefreshLandmarks(ids);
                }}
                disabled={isReprocessing || flights.length === 0}
                title={isReprocessing
                  ? `Processing… ${reprocessProgress.current}/${reprocessProgress.total}`
                  : 'Update landmarks for all flights'}
                style={{
                  background: 'transparent',
                  border: '1px solid #d1d5db',
                  borderRadius: '8px',
                  padding: '7px 9px',
                  cursor: isReprocessing || flights.length === 0 ? 'default' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  color: '#6b7280',
                  opacity: flights.length === 0 ? 0.4 : 1,
                }}
              >
                {isReprocessing
                  ? <Loader2 size={16} className="animate-spin" />
                  : <Mountain size={16} />}
              </button>
              {/* Admin button — visible to all admin users */}
              {isAdmin && (
                <button
                  onClick={() => setShowAdminDashboard(true)}
                  title="Admin Dashboard"
                  style={{
                    background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                    color: '#fff',
                    border: 'none',
                    padding: '8px 14px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: '600',
                    fontSize: '13px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 2px 8px rgba(245,158,11,0.35)'
                  }}
                >
                  <Shield size={15} />
                  Admin
                </button>
              )}
              <button
                onClick={handleLogout}
                style={{
                  background: 'transparent',
                  border: '1px solid #ddd',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '13px',
                  color: '#666'
                }}
              >
                <LogOut size={18} /> Sign Out
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '8px' }}>
              <button 
                onClick={() => openAuthModal('login')}
                style={{ 
                  background: 'transparent', 
                  border: '1px solid #ddd', 
                  padding: '8px 16px', 
                  borderRadius: '8px', 
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '13px'
                }}
              >
                <LogIn size={16} /> Log In
              </button>
              <button 
                onClick={() => openAuthModal('signup')}
                style={{ 
                  background: '#10b981', 
                  color: '#fff',
                  border: 'none', 
                  padding: '8px 16px', 
                  borderRadius: '8px', 
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '13px',
                  fontWeight: '600'
                }}
              >
                <User size={16} /> Sign Up
              </button>
            </div>
          )}
          
          <button
            onClick={handleGmailImport}
            disabled={importing}
            title="Find flight confirmations in your Gmail (read in your browser only)"
            style={{ background: '#4285F4', color: '#fff', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: !importing ? 'pointer' : 'not-allowed', fontWeight: 'bold', fontSize: '13px', display: 'flex', gap: '6px', alignItems:'center', lineHeight: '18px', opacity: !importing ? 1 : 0.6 }}
          >
            {importing ? <Loader2 className="animate-spin" size={18}/> : <Mail size={18}/>}
            {importing ? "Scanning..." : "Add Flights from Gmail"}
          </button>
          <button
            onClick={() => { if (!authUser) { openAuthModal('login'); return; } setShowPasteImport(true); }}
            title="Paste a booking email or drop an .eml file — for Outlook, Yahoo, iCloud and others (read in your browser only)"
            style={{ background: '#fff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px', display: 'flex', gap: '6px', alignItems: 'center', lineHeight: '18px' }}
          >
            <Mail size={18}/> Other email
          </button>
          <button onClick={() => {
            if (!authUser) { openAuthModal('login'); return; }
            setEditingFlight(null);
            setFormData({
              origin: '', destination: '', date: '', returnDate: '', flightNumber: '', aircraftType: '', airline: '',
              serviceClass: 'Economy', checkLandmarks: false, hasLayover: false, isRoundTrip: false,
              viaAirports: [''], legAirlines: ['', ''], legAircraftTypes: ['', ''], legServiceClasses: ['Economy', 'Economy'],
              paymentType: 'money', paymentAmount: ''
            });
            setAirportSuggestions([]);
            setActiveAirportField(null);
            formSourceRef.current = null;
            setShowForm(true);
          }} style={{ background: '#000', color: '#fff', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px', display: 'flex', alignItems: 'center', lineHeight: '18px' }}>
            + Manual Add
          </button>
        </div>
      </header>


	
      {/* Auth Modal */}
      {showAuthModal && (
        <AuthModal
          authMode={authMode}
          setAuthMode={setAuthMode}
          authEmail={authEmail}
          setAuthEmail={setAuthEmail}
          authPassword={authPassword}
          setAuthPassword={setAuthPassword}
          authError={authError}
          showPassword={showPassword}
          setShowPassword={setShowPassword}
          handleLogin={handleLogin}
          handleSignup={handleSignup}
          handleGoogleSignIn={handleGoogleSignIn}
          onClose={() => setShowAuthModal(false)}
        />
      )}

      {/* Info banner for non-authenticated users */}
      {!authLoading && !authUser && (
        <div style={{ 
          background: '#fef3c7', 
          border: '1px solid #f59e0b', 
          borderRadius: '12px', 
          padding: '16px', 
          marginBottom: '30px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap'
        }}>
          <AlertCircle size={20} color="#d97706" />
          <div style={{ flex: 1, minWidth: '200px' }}>
            <strong style={{ color: '#92400e' }}>Sign in to start your logbook.</strong>
            <span style={{ color: '#a16207', marginLeft: '8px' }}>Your flights are saved to your account so you can reach them from any device.</span>
          </div>
          <button 
            onClick={() => openAuthModal('signup')}
            style={{ 
              background: '#f59e0b', 
              color: '#fff', 
              border: 'none', 
              padding: '8px 16px', 
              borderRadius: '6px', 
              cursor: 'pointer',
              fontWeight: '600',
              whiteSpace: 'nowrap'
            }}
          >
            Sign Up Free
          </button>
        </div>
      )}

      {authUser && !emailVerified && (
        <div role="status" data-verify-banner style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '12px', padding: '12px 16px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', color: '#92400e', fontSize: '13px' }}>
          <Mail size={18} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: '220px' }}>
            Please confirm your email address: open the link we sent to <strong>{authUser.email}</strong> (if it is not in your inbox, check your spam folder). Your logbook works meanwhile; the leaderboard, passenger finder and chat unlock by themselves as soon as you have.
          </span>
          <button type="button" disabled={verifyBusy || resendWait > 0} onClick={resendVerificationEmail} data-resend-email style={{ background: '#fff', border: '1px solid #fde68a', color: '#92400e', borderRadius: '6px', padding: '6px 12px', cursor: verifyBusy || resendWait > 0 ? 'not-allowed' : 'pointer', fontWeight: 600, opacity: verifyBusy || resendWait > 0 ? 0.6 : 1 }}>
            {resendWait > 0 ? `Resend email (${resendWait}s)` : 'Resend email'}
          </button>
        </div>
      )}

      {saveError && (
        <div role="alert" style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', padding: '12px 16px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px', color: '#991b1b', fontSize: '13px' }}>
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{saveError}</span>
          <button type="button" onClick={() => authUser && flushFlights(authUser.uid)} style={{ background: '#fff', border: '1px solid #fecaca', color: '#991b1b', borderRadius: '6px', padding: '6px 12px', cursor: 'pointer', fontWeight: 600 }}>Retry</button>
        </div>
      )}

      {/* Gmail Import Progress Modal */}
      {showGmailRange && (
        <GmailDateRangeModal
          onCancel={() => setShowGmailRange(false)}
          onSearch={startGmailScan}
        />
      )}

      {showPasteImport && (
        <EmailPasteImportModal
          onCancel={() => setShowPasteImport(false)}
          onImport={handlePasteImport}
          onOutlook={MICROSOFT_CLIENT_ID ? () => { setShowPasteImport(false); setShowOutlookRange(true); } : undefined}
        />
      )}

      {showOutlookRange && (
        <GmailDateRangeModal provider="outlook" onCancel={() => setShowOutlookRange(false)} onSearch={startOutlookScan} />
      )}

      {importProgress.show && (
        <GmailImportProgressModal importProgress={importProgress} onCancel={cancelGmailScan} />
      )}

      {showImport && (
        <ImportSuggestionsModal
          suggestedFlights={suggestedFlights}
          setSuggestedFlights={setSuggestedFlights}
          setShowImport={setShowImport}
          handleDeleteSuggestion={handleDeleteSuggestion}
          handleSaveOrImport={handleSaveOrImport}
          importSummary={importSummary}
        />
      )}

	      {/* Landmark Detection Banner - Shows for refresh OR initial addition */}
    {flights.length > 0 && !landmarkRefreshDismissed && (() => {
	const flightsNeedingRefresh = getFlightsNeedingLandmarkRefresh(flights);
	const flightsNeedingAddition = getFlightsForLandmarkAddition(flights);
	const totalFlightsToProcess = flightsNeedingRefresh.length + flightsNeedingAddition.length;
	
	if (totalFlightsToProcess === 0) return null;
	
	const isRefresh = flightsNeedingRefresh.length > 0;
	const isAddition = flightsNeedingAddition.length > 0;
	
	return (
	    <div style={{
		     background: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
		     border: '1px solid #10b981',
		     borderRadius: '12px',
		     padding: '16px 20px',
		     marginBottom: '24px',
		     display: 'flex',
		     alignItems: 'center',
		     justifyContent: 'space-between',
		     flexWrap: 'wrap',
		     gap: '12px'
		 }}>
		<div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
		    <div style={{
			     width: '40px',
			     height: '40px',
			     borderRadius: '10px',
			     background: '#10b981',
			     display: 'flex',
			     alignItems: 'center',
			     justifyContent: 'center'
			 }}>
			<Mountain size={20} color="#fff" />
		    </div>
		    <div>
			<div style={{ fontWeight: '600', color: '#065f46', fontSize: '14px' }}>
			    {isRefresh && isAddition 
			     ? 'Detect landmarks on your flights!' 
			     : isRefresh 
			     ? 'Improved landmark detection available!'
			     : 'Add landmarks to your flights!'}
			</div>
			<div style={{ fontSize: '12px', color: '#047857', marginTop: '2px' }}>
			    {isRefresh && isAddition && (
				<>{flightsNeedingRefresh.length} can be refreshed, {flightsNeedingAddition.length} can have landmarks added</>
			    )}
			    {isRefresh && !isAddition && (
				<>{flightsNeedingRefresh.length} flight{flightsNeedingRefresh.length > 1 ? 's' : ''} can be refreshed with improved detection</>
			    )}
			    {!isRefresh && isAddition && (
				<>{flightsNeedingAddition.length} flight{flightsNeedingAddition.length > 1 ? 's' : ''} can have landmarks detected</>
			    )}
			</div>
		    </div>
		</div>
		<div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
		    <button
			onClick={() => {
			    setLandmarkRefreshDismissed(true);
			    localStorage.setItem('landmarkRefreshDismissed', 'true');
			}}
			style={{
			    background: 'transparent',
			    color: '#047857',
			    border: '1px solid #10b981',
			    padding: '8px 16px',
			    borderRadius: '8px',
			    fontWeight: '600',
			    fontSize: '13px',
			    cursor: 'pointer'
			}}
		    >
			Dismiss
		    </button>
		    <button
			onClick={() => {
			    const allIds = [...new Set([
				...flightsNeedingRefresh.map(f => f.id),
				...flightsNeedingAddition.map(f => f.id)
			    ])];
			    handleRefreshLandmarks(allIds);
			}}
			disabled={isReprocessing}
			style={{
			    background: isReprocessing ? '#059669' : 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
			    color: '#fff',
			    border: 'none',
			    padding: '10px 20px',
			    borderRadius: '8px',
			    fontWeight: '600',
			    fontSize: '13px',
			    cursor: isReprocessing ? 'wait' : 'pointer',
			    display: 'flex',
			    alignItems: 'center',
			    gap: '8px',
			    boxShadow: '0 2px 8px rgba(16, 185, 129, 0.3)'
			}}
		    >
			{isReprocessing ? (
			    <>
				<Loader2 className="animate-spin" size={16} />
				Processing... {reprocessProgress.current}/{reprocessProgress.total}
			    </>
			) : (
			    <>
				<Mountain size={16} />
				{isRefresh && isAddition ? 'Process All' : isRefresh ? 'Refresh Landmarks' : 'Add Landmarks'}
			    </>
			)}
		    </button>
		</div>
	    </div>
	);
    })()}
    

	    
      {/* Contest Opt-In Section - Compact Version */}
      {authUser && (
        <div style={{
          background: contestOptIn ? 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)' : '#f8fafc',
          border: contestOptIn ? '1px solid #f59e0b' : '1px solid #e2e8f0',
          borderRadius: '12px',
          padding: '12px 16px',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1 }}>
            <Trophy size={20} color={contestOptIn ? '#f59e0b' : '#94a3b8'} />
            <span style={{ fontSize: '14px', color: '#1e293b', fontWeight: '500' }}>
              {contestOptIn ? '🏆 Competing in Global Contest' : 'Global Travel Contest'}
            </span>
            {!contestOptIn && (
              <span style={{ fontSize: '12px', color: '#64748b' }}>
                — Compare your stats worldwide
              </span>
            )}
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <label style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: contestLoading ? 'wait' : 'pointer',
              padding: '6px 12px',
              background: contestOptIn ? '#fff' : '#f1f5f9',
              borderRadius: '8px',
              border: contestOptIn ? '1px solid #f59e0b' : '1px solid #e2e8f0',
              fontSize: '13px',
              fontWeight: '600',
              color: contestOptIn ? '#92400e' : '#475569',
              opacity: contestLoading ? 0.7 : 1
            }}>
              {contestLoading ? (
                <Loader2 className="animate-spin" size={14} style={{ color: '#f59e0b' }} />
              ) : (
                <input
                  type="checkbox"
                  checked={contestOptIn}
                  onChange={(e) => handleContestOptInToggle(e.target.checked)}
                  style={{
                    width: '16px',
                    height: '16px',
                    cursor: 'pointer',
                    accentColor: '#f59e0b'
                  }}
                />
              )}
              {contestLoading ? '...' : (contestOptIn ? 'Opted In' : 'Opt In')}
            </label>
            
            <button
              onClick={() => setShowLeaderboard(true)}
              style={{
                background: '#1e293b',
                color: '#fff',
                border: 'none',
                padding: '6px 14px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: '600',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Users size={14} />
              Leaderboard
            </button>

          </div>
        </div>
      )}


      <FlightMatchingSection
        authUser={authUser}
        flightMatchingOptIn={flightMatchingOptIn}
        handleFlightMatchingToggle={handleFlightMatchingToggle}
        fellowPassengers={fellowPassengers}
        favoritePassengers={favoritePassengers}
        showFellowPassengers={showFellowPassengers}
        setShowFellowPassengers={setShowFellowPassengers}
        toggleFavoritePassenger={toggleFavoritePassenger}
        openChat={openChat}
      />

      {/* Leaderboard Modal */}
      {showLeaderboard && (
        <LeaderboardModal
          leaderboardData={leaderboardData}
          loadingLeaderboard={loadingLeaderboard}
          leaderboardSortBy={leaderboardSortBy}
          setLeaderboardSortBy={setLeaderboardSortBy}
          setShowLeaderboard={setShowLeaderboard}
          getSortedLeaderboard={getSortedLeaderboard}
          contestOptIn={contestOptIn}
          authUser={authUser}
          contestLoading={contestLoading}
          handleContestOptInToggle={handleContestOptInToggle}
          fetchLeaderboard={fetchLeaderboard}
        />
      )}

      {/* Admin Dashboard Modal */}
      {showAdminDashboard && isAdmin && (
        <AdminDashboard
          authUser={authUser}
          onClose={() => setShowAdminDashboard(false)}
        />
      )}

      {/* Database Update Banner - Shows when flights need reprocessing */}
      {flights.length > 0 && getFlightsNeedingUpdate().length > 0 && (
        <div style={{
          background: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
          border: '1px solid #f59e0b',
          borderRadius: '12px',
          padding: '16px 20px',
          marginBottom: '24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              background: '#f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <AlertCircle size={20} color="#fff" />
            </div>
            <div>
              <div style={{ fontWeight: '600', color: '#92400e', fontSize: '14px' }}>
                New features available for your flights!
              </div>
              <div style={{ fontSize: '12px', color: '#a16207', marginTop: '2px' }}>
                {getFlightsNeedingUpdate().length} flight{getFlightsNeedingUpdate().length > 1 ? 's' : ''} can be updated with country & continent data
              </div>
            </div>
          </div>
          <button
            onClick={handleReprocessDatabase}
            disabled={isReprocessing}
            style={{
              background: isReprocessing ? '#d97706' : 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
              color: '#fff',
              border: 'none',
              padding: '10px 20px',
              borderRadius: '8px',
              fontWeight: '600',
              fontSize: '13px',
              cursor: isReprocessing ? 'wait' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 2px 8px rgba(245, 158, 11, 0.3)'
            }}
          >
            {isReprocessing ? (
              <>
                <Loader2 className="animate-spin" size={16} />
                Updating... {reprocessProgress.current}/{reprocessProgress.total}
              </>
            ) : (
              <>
                <Check size={16} />
                Update All Flights
              </>
            )}
          </button>
        </div>
      )}

      <div style={{ marginTop: '32px' }}>
      <StatsSection
        flights={flights}
        totalFlightLegs={totalFlightLegs}
        totalMiles={totalMiles}
        totalPassengers={totalPassengers}
        uniqueCountries={uniqueCountries}
        uniqueContinents={uniqueContinents}
        uniqueAirports={uniqueAirports}
        totalCarbonKg={totalCarbonKg}
        totalCarbonTons={totalCarbonTons}
        totalFlightCarbonKg={totalFlightCarbonKg}
        totalFlightCarbonTons={totalFlightCarbonTons}
        allFeatures={allFeatures}
        topFeatures={topFeatures}
        allAirlines={allAirlines}
        topAirlines={topAirlines}
        allAircraft={allAircraft}
        topAircraft={topAircraft}
        sortedAlliances={sortedAlliances}
        dominantAlliance={dominantAlliance}
        totalFlightsWithAirlines={totalFlightsWithAirlines}
        sortedClasses={sortedClasses}
        milesByClass={milesByClass}
        sortedCarbonByClass={sortedCarbonByClass}
        paymentStats={paymentStats}
        groupedFlights={groupedFlights}
      />
      </div>


      <FlightListSection
        flights={flights}
        sortMode={sortMode}
        setSortMode={setSortMode}
        sortedGroups={sortedGroups}
        groupedByCountry={groupedByCountry}
        groupedByContinent={groupedByContinent}
        handleEditFlight={handleEditFlight}
        handleDeleteFlight={handleDeleteFlight}
        handleCopyFlight={handleCopyFlight}
        handleReverseFlight={handleReverseFlight}
        handleUpdateFlightNotes={handleUpdateFlightNotes}
        flightMatches={flightMatches}
        flightMatchingOptIn={flightMatchingOptIn}
        openAllianceDropdown={openAllianceDropdown}
        setOpenAllianceDropdown={setOpenAllianceDropdown}
      />
      {/* Modal Form */}
      {showForm && (
        <FlightFormModal
          formData={formData}
          setFormData={setFormData}
          editingFlight={editingFlight}
          airportSuggestions={airportSuggestions}
          setAirportSuggestions={setAirportSuggestions}
          activeAirportField={activeAirportField}
          setActiveAirportField={setActiveAirportField}
          isVerifying={isVerifying}
          statusMsg={statusMsg}
          onSubmit={handleSubmit}
          onClose={() => {
            formSourceRef.current = null;
            setShowForm(false);
            setEditingFlight(null);
            setFormData({
              origin: '', destination: '', date: '', returnDate: '', flightNumber: '', aircraftType: '', airline: '',
              serviceClass: 'Economy', checkLandmarks: false, hasLayover: false, isRoundTrip: false,
              viaAirports: [''], legAirlines: ['', ''], legAircraftTypes: ['', ''], legServiceClasses: ['Economy', 'Economy'],
              paymentType: 'money', paymentAmount: ''
            });
            setAirportSuggestions([]);
            setActiveAirportField(null);
          }}
        />
      )}


      {/* Chat Modal */}
      {chatOpen && chatPartner && (
        <ChatModal
          chatPartner={chatPartner}
          chatMessages={chatMessages}
          chatInput={chatInput}
          setChatInput={setChatInput}
          chatLoading={chatLoading}
          chatError={chatError}
          chatMessagesEndRef={chatMessagesEndRef}
          authUser={authUser}
          closeChat={closeChat}
          sendChatMessage={sendChatMessage}
        />
      )}
    </div>
  );
};


export default FlightTracker;
