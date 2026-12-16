import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/workbench.css';
import './styles/resume-print.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
