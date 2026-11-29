import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App, { ROUTER_FUTURE } from './App.jsx';
import { SessionProvider } from './session/SessionContext.jsx';
import './styles.css';

/** Carpeta donde está publicado el sitio, sin la barra final ('' en la raíz). Viene de BASE_PATH. */
const basename = import.meta.env.BASE_URL.replace(/\/+$/, '');

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename={basename} future={ROUTER_FUTURE}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </React.StrictMode>
);
