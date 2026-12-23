import './older';
import './spotifyReturn';
import './echo.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { onEcho } from './device';
import { Echo } from './Echo';

document.documentElement.classList.toggle('on-echo', onEcho);

createRoot(document.getElementById('root')!).render(<StrictMode><Echo /></StrictMode>);

// Keeps a copy on the device, so the clock still starts when the internet is down.
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./echo-sw.js', { scope: './echo.html' });
