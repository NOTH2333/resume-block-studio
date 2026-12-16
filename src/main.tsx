import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/workbench.css';
import './styles/resume-print.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
