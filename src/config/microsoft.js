// Microsoft (Outlook / Hotmail / Live / Microsoft 365) mailbox link.
//
// The "Application (client) ID" of the app registration in the Microsoft Entra
// admin centre. A public identifier, like the Google client ID; the browser
// flow (authorization code + PKCE) uses no client secret.
// While it is empty the Outlook option is simply not offered.
const CONFIGURED_CLIENT_ID = ''; // paste the Application (client) ID here
export const MICROSOFT_CLIENT_ID = import.meta.env.VITE_MICROSOFT_CLIENT_ID || CONFIGURED_CLIENT_ID;

// Read-only access to the signed-in person's own mail. No offline_access, so
// Microsoft issues no refresh token: access ends by itself within about an hour.
export const MICROSOFT_SCOPE = 'https://graph.microsoft.com/Mail.Read';

// Where Microsoft sends the sign-in window back to (must be registered as a
// "Single-page application" redirect URI).
export const microsoftRedirectUri = () => new URL(`${import.meta.env.BASE_URL}ms-auth.html`, window.location.origin).href;
