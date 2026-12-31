// Landing page of the Microsoft sign-in window. It hands the one-time code back
// to the LogBook tab that opened it (same site only) and closes itself.
// The code alone is useless: redeeming it needs a secret that only that tab holds.
(function () {
  var params = new URLSearchParams((window.location.hash || '').slice(1) || window.location.search.slice(1));
  try { window.history.replaceState(null, '', window.location.pathname); } catch (e) { /* ignore */ }
  var message = {
    type: 'logbook-ms-auth',
    state: params.get('state') || '',
    code: params.get('code') || '',
    error: params.get('error') || '',
  };
  try {
    var channel = new BroadcastChannel('logbook-ms-auth');
    channel.postMessage(message);
    channel.close();
  } catch (e) { /* older browser: fall through to postMessage */ }
  try {
    if (window.opener) window.opener.postMessage(message, window.location.origin);
  } catch (e) { /* ignore */ }
  setTimeout(function () { window.close(); }, 300);
}());
