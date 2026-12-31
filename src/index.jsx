import React from 'react';
import './i18n';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AppDialogHost } from './components/AppDialog';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
    <AppDialogHost />
  </React.StrictMode>
);
