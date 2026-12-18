import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { initWindowFocusTracking, unlockNotificationAudio } from './lib/desktop';

unlockNotificationAudio();
initWindowFocusTracking();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
