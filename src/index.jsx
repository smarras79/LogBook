import React from 'react';
import './styles/theme.css';
import { applyTheme, getTheme } from './utils/theme';
import './i18n';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AppDialogHost } from './components/AppDialog';

applyTheme(getTheme());

const root = ReactDOM.createRoot(document.getElementById('root'));

// Refuse to run inside another site's frame: a page that embeds LogBook
// invisibly could trick a signed-in visitor into clicking its buttons
// (GitHub Pages cannot send the header that normally prevents this).
let framed = false;
try { framed = window.self !== window.top; } catch (_) { framed = true; }

if (framed) {
  root.render(
    <p data-framed style={{ fontFamily: 'sans-serif', padding: '24px' }}>
      LogBook cannot be shown inside another page.{' '}
      <a href={window.location.href} target="_top" rel="noopener noreferrer">Open LogBook</a>
    </p>
  );
} else {
  root.render(
    <React.StrictMode>
      <App />
      <AppDialogHost />
    </React.StrictMode>
  );
}
