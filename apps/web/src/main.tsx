import './lib/zod-without-eval';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { App } from './app/app';
import { routes } from './app/router/routes';
import { takeLinkToken } from './lib/link-token';
import { forgetStateOfRepeatedAddress } from './lib/repeated-address';
import './styles/app.css';

const container = document.getElementById('root');
if (!container) throw new Error('index.html has no element with the ID "root"');

// Before the router reads the address and the state.
takeLinkToken();
forgetStateOfRepeatedAddress();

createRoot(container).render(
  <StrictMode>
    <App router={createBrowserRouter(routes)} />
  </StrictMode>,
);
