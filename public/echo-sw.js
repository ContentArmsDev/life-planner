// The newest version when there is internet, and the last one seen when there isn't.
const STORE = 'echo-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Only this site's own files. Your plan and Spotify always go straight to the network.
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = url.origin + url.pathname;
  const fetched = async () => {
    const res = await fetch(e.request);
    if (res.ok) await (await caches.open(STORE)).put(key, res.clone());
    return res;
  };
  const kept = () => caches.match(key);
  const newest = async () => {
    const fresh = fetched();
    const slow = new Promise((_, no) => setTimeout(no, 5000));
    try { return await Promise.race([fresh, slow]); } catch { return (await kept()) ?? fresh; }
  };
  // Built files have a new name for each version, so a kept one is never out of date.
  e.respondWith(url.pathname.includes('/assets/') ? kept().then((hit) => hit ?? fetched()) : newest());
});
