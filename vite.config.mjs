import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Content-security policy, added to the published page (not the dev server,
// which needs inline scripts for hot reload). It lists the only places the page
// may load code from or talk to, so that an injected script could neither run
// nor send anything (a Gmail token, a logbook) to another server.
// GitHub Pages cannot send response headers, hence the <meta> tag.
//
// Every entry is a specific service the site uses, and script sources are
// limited to the folders the libraries are served from, not whole Google
// hosts (which also serve endpoints that can be abused to run other code).
const contentSecurityPolicy = (emulators) => [
  "default-src 'self'",
  'script-src ' + [
    "'self'",
    'https://accounts.google.com/gsi/',            // Google sign-in for the Gmail import
    'https://apis.google.com/js/',                 // Firebase "Continue with Google" popup helper…
    'https://apis.google.com/_/scs/',              // …and the parts it loads
    'https://maps.googleapis.com/maps/api/',       // Google Maps (landmark names), loaded on demand…
    'https://maps.googleapis.com/maps-api-v3/',    // …and its modules
    'https://www.google.com/recaptcha/',           // App Check (reCAPTCHA)…
    'https://www.gstatic.com/recaptcha/',          // …and its code
  ].join(' '),
  // React sets style attributes, which needs 'unsafe-inline' for styles only
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/",
  "font-src 'self'",
  "img-src 'self' data: https://*.googleusercontent.com https://maps.gstatic.com https://maps.googleapis.com",
  'connect-src ' + [
    "'self'",
    'https://identitytoolkit.googleapis.com',      // Firebase sign-in
    'https://securetoken.googleapis.com',          // Firebase session refresh
    'https://firestore.googleapis.com',            // the database
    'https://us-central1-flightlog-82a3c.cloudfunctions.net', // the site's own server functions
    'https://content-firebaseappcheck.googleapis.com',        // App Check
    'https://www.google.com/recaptcha/',           // App Check (reCAPTCHA)
    'https://accounts.google.com/gsi/',            // Google sign-in for the Gmail import
    'https://oauth2.googleapis.com/revoke',        // handing the Gmail permission back after a scan
    'https://accounts.google.com/o/oauth2/revoke', // (the address older versions of Google's library use for it)
    'https://gmail.googleapis.com/gmail/v1/users/me/', // Gmail import (read-only)
    'https://maps.googleapis.com',                 // Google Maps
    'https://login.microsoftonline.com/common/oauth2/v2.0/', // Outlook import: sign-in
    'https://graph.microsoft.com/v1.0/',           // Outlook import: mailbox (read-only)
    ...(emulators ? ['http://127.0.0.1:9099', 'http://127.0.0.1:8085', 'http://127.0.0.1:5001'] : []),
  ].join(' '),
  // sign-in windows, and the invisible reCAPTCHA frame of App Check
  "frame-src https://accounts.google.com/gsi/ https://flightlog-82a3c.firebaseapp.com https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const cspPlugin = () => ({
  name: 'logbook-csp',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: contentSecurityPolicy(process.env.VITE_USE_EMULATORS === '1'),
    },
    injectTo: 'head-prepend',
  }],
});

// The site is published at https://www.youlog.fly/ (GitHub Pages with the custom
// domain in public/CNAME). VITE_BASE=/LogBook/ builds it for a sub-folder, as the tests do.
export default defineConfig({
  // (with a domain of its own, build with VITE_BASE=/ — see README, "Own domain")
  base: process.env.VITE_BASE || '/',
  plugins: [react(), cspPlugin()],
  server: { port: 3000, open: true },
  build: {
    outDir: 'build',          // what `npm run deploy` publishes
    target: 'es2020',         // works in Safari 14+, Chrome/Edge/Firefox from 2020 on
    chunkSizeWarningLimit: 1200,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
    include: ['src/**/*.test.{js,jsx}'],
  },
});
