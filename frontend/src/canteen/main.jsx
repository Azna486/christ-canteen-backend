import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { setTokenKey } from '../api.js';
import { AuthProvider } from '../auth.jsx';
import App from './App.jsx';
import '../index.css';

// The Canteen Portal keeps its own login, separate from the student app.
setTokenKey('canteen_portal_token');

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename="/canteen">
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
