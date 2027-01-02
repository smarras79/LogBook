// App Check: proof, attached to every request, that it comes from this website
// running in a real browser (and not from a script using the site's public
// keys). Firebase can then refuse everything else.
//
// It is switched on by pasting the site's reCAPTCHA Enterprise key below
// (README: "App Check"). The key is a public identifier, not a secret.
const CONFIGURED_SITE_KEY = '';

export const APP_CHECK_SITE_KEY = import.meta.env.VITE_APPCHECK_SITE_KEY || CONFIGURED_SITE_KEY;
