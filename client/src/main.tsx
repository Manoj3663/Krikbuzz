import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { StaticShowcase } from './components/StaticShowcase';
import './styles.css';

// Register Service Worker for offline PWA scorecard & push notifications
if (import.meta.env.MODE !== 'github-pages' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Ignore SW registration failure in unsupported environments
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {import.meta.env.MODE === 'github-pages' ? <StaticShowcase /> : <App />}
  </StrictMode>
);
