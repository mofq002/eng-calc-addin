import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StartupGate } from './components/StartupGate';
import './styles.css';

function mountApp() {
  const container = document.getElementById('root');
  if (!container) return;
  createRoot(container).render(
    <StrictMode>
      <StartupGate />
    </StrictMode>
  );
}

if (typeof Office !== 'undefined' && typeof Office.onReady === 'function') {
  Office.onReady(() => {
    mountApp();
  });
} else {
  mountApp();
}
