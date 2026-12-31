import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Content-security policy, added to the published page (not the dev server,
// which needs inline scripts for hot reload). It lists the only places the page
// may load code from or talk to, so that an injected script could neither run
// nor send anything (a Gmail token, a logbook) to another server.
// GitHub Pages cannot send response headers, hence the <meta> tag.
const contentSecurityPolicy = (emulators) => [
  "default-src 'self'",
  // Google sign-in (GIS + Firebase popup helper) and, on demand, Google Maps
  "script-src 'self' https://accounts.google.com https://apis.google.com https://www.gstatic.com https://maps.googleapis.com",
  // React sets style attributes, which needs 'unsafe-inline' for styles only
  "style-src 'self' 'unsafe-inline' https://accounts.google.com https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https://*.googleusercontent.com https://*.gstatic.com https://*.googleapis.com",
  // Firebase (sign-in, database), Gmail and Maps are all under googleapis.com
  // (cloudfunctions.net: the admin-only "delete user" function)
  "connect-src 'self' https://*.googleapis.com https://accounts.google.com https://*.gstatic.com https://us-central1-flightlog-82a3c.cloudfunctions.net" +
    // Outlook import: Microsoft sign-in (token request) and the mailbox API
    ' https://login.microsoftonline.com https://graph.microsoft.com' +
    (emulators ? ' http://127.0.0.1:9099 http://127.0.0.1:8085 http://127.0.0.1:5001' : ''),
  "frame-src https://accounts.google.com https://flightlog-82a3c.firebaseapp.com",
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

// The site is published at https://smarras79.github.io/LogBook/
export default defineConfig({
  base: '/LogBook/',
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
