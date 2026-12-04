import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App';
import ErrorBoundary from './ui/ErrorBoundary';
import './ui/styles.css';
import { startHistory } from './state/history';

startHistory();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// acceso de depuración (sólo en desarrollo)
if (import.meta.env.DEV) import('./state/store').then(({ useStore }) => ((window as unknown as { __store: unknown }).__store = useStore));
