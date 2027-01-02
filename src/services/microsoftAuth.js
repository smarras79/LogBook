// Microsoft sign-in for the Outlook import, done by hand so that nothing is
// stored: OAuth 2.0 authorization-code flow with PKCE, in a pop-up window.
// The access token lives only in the variable returned to the caller.

const AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';

export class MicrosoftAuthError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MicrosoftAuthError';
    this.code = code; // 'popup' | 'cancelled' | 'denied' | 'failed'
  }
}

const base64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomString = (n = 48) => base64Url(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

// Waits for the sign-in window to come back to ms-auth.html (same site).
const waitForRedirect = (popup, state, timeoutMs) => new Promise((resolve, reject) => {
  let channel = null;
  let closedSince = 0;
  const finish = (fn, value) => {
    clearInterval(poll); clearTimeout(timer);
    window.removeEventListener('message', onMessage);
    if (channel) channel.close();
    try { popup.close(); } catch (e) { /* ignore */ }
    fn(value);
  };
  const accept = (data) => {
    if (!data || data.type !== 'logbook-ms-auth' || data.state !== state) return;
    if (data.code) finish(resolve, data.code);
    else finish(reject, new MicrosoftAuthError(data.error === 'access_denied' ? 'denied' : 'failed', 'Microsoft sign-in was not completed.'));
  };
  const onMessage = (event) => { if (event.origin === window.location.origin) accept(event.data); };
  window.addEventListener('message', onMessage);
  try { channel = new BroadcastChannel('logbook-ms-auth'); channel.onmessage = (event) => accept(event.data); } catch (e) { /* not available */ }
  // closed without an answer (give a late message a moment to arrive)
  const poll = setInterval(() => {
    let closed = false;
    try { closed = popup.closed; } catch (e) { closed = false; }
    if (!closed) { closedSince = 0; return; }
    if (!closedSince) closedSince = Date.now();
    else if (Date.now() - closedSince > 1500) finish(reject, new MicrosoftAuthError('cancelled', 'The sign-in window was closed.'));
  }, 400);
  const timer = setTimeout(() => finish(reject, new MicrosoftAuthError('cancelled', 'Microsoft sign-in timed out.')), timeoutMs);
});

/**
 * Opens the Microsoft sign-in window and resolves to a short-lived, read-only
 * access token. MUST be called directly from a click (the first thing it does,
 * before anything asynchronous, is open the window — otherwise browsers block it).
 */
export const requestMicrosoftToken = async ({ clientId, scope, redirectUri, timeoutMs = 180000, fetchImpl = (...a) => fetch(...a) }) => {
  const popup = window.open('about:blank', 'logbook-ms-auth', 'popup=yes,width=520,height=640');
  if (!popup) throw new MicrosoftAuthError('popup', 'The Microsoft sign-in window was blocked.');

  try {
    const verifier = randomString(64);
    const state = randomString(24);
    const challenge = base64Url(await sha256(verifier));
    const query = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      response_mode: 'fragment',
      redirect_uri: redirectUri,
      scope,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    popup.location.href = `${AUTHORITY}/authorize?${query}`;

    const code = await waitForRedirect(popup, state, timeoutMs);

    let res;
    try {
      res = await fetchImpl(`${AUTHORITY}/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          code_verifier: verifier,
          scope,
        }).toString(),
      });
    } catch (e) {
      throw new MicrosoftAuthError('failed', 'Could not reach Microsoft. Check your connection.');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) throw new MicrosoftAuthError('failed', 'Microsoft sign-in failed.');
    return body.access_token;
  } catch (e) {
    try { popup.close(); } catch (_) { /* ignore */ }
    throw e;
  }
};
