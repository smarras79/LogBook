// Firebase configuration and initialization
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  connectAuthEmulator
} from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyBN3khxqaQpC8Ws9EQ7syvnPC_rLasMOL0",
  authDomain: "flightlog-82a3c.firebaseapp.com",
  projectId: "flightlog-82a3c",
  storageBucket: "flightlog-82a3c.firebasestorage.app",
  messagingSenderId: "959347389178",
  appId: "1:959347389178:web:f175b4aac3b755b71d8f43",
  measurementId: "G-CDV75B04DY"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Local end-to-end testing only (scripts/e2e.js): a build made with
// VITE_USE_EMULATORS=1 talks to the Firebase emulators instead of the
// real project. Normal builds (npm run build / npm run deploy) never do.
if (import.meta.env.VITE_USE_EMULATORS === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8085);
}

export const googleProvider = new GoogleAuthProvider();
// Force Google to show account picker every time
googleProvider.setCustomParameters({ prompt: 'select_account' });

// OAuth client for the Gmail import ("LogBook Gmail import" in the flightlog-82a3c project).
// A public identifier; the browser flow uses no client secret.
export const GOOGLE_CLIENT_ID = "959347389178-v5rbl2cvdc0ra4crko3lb5508u351qe7.apps.googleusercontent.com";
export const GOOGLE_API_KEY = "AIzaSyArv6AbTjFIM_nuCm4VKZAZTdfP_y2G0ag";
export const SCOPES = "https://www.googleapis.com/auth/gmail.readonly";
