// Decrypts the encrypted game files on request. Only paths under ./site/ are handled.
const BASE = new URL('./', self.location).pathname, SITE = BASE + 'site/';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => { if (e.data === 'reset') state = null; });
function idbGet() { return new Promise(res => { const r = indexedDB.open('dibs', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => res(null); r.onsuccess = () => { const t = r.result.transaction('k').objectStore('k').get('key'); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); }; }); }
async function dec(key, buf) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12)); }
let state = null; const big = new Map();
async function getState() {
  if (state) return state;
  const raw = await idbGet(); if (!raw) return null;
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const m = await dec(key, await (await fetch(BASE + 'enc/m.bin', { cache: 'no-cache' })).arrayBuffer());
  return state = { key, map: JSON.parse(new TextDecoder().decode(m)) };
}
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (u.origin === location.origin && u.pathname.startsWith(SITE)) e.respondWith(handle(e.request, u)); });
async function handle(req, u) {
  let st = null; try { st = await getState(); } catch (_) { }
  if (!st) return req.mode === 'navigate' ? Response.redirect(new URL(BASE, location.origin).href, 302) : new Response('', { status: 401 });
  let p = decodeURIComponent(u.pathname.slice(SITE.length)); if (p === '' || p.endsWith('/')) p += 'index.html';
  const ent = st.map[p]; if (!ent) return new Response('Not found', { status: 404 });
  let buf = big.get(p);
  if (!buf) { buf = await dec(st.key, await (await fetch(BASE + 'enc/' + ent.id + '.bin')).arrayBuffer()); if (ent.type.startsWith('video') || ent.type.startsWith('audio')) big.set(p, buf); }
  const h = { 'Content-Type': ent.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }, n = buf.byteLength;
  const r = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (r && (r[1] || r[2])) {
    let s, en; if (r[1] === '') { s = Math.max(0, n - +r[2]); en = n - 1; } else { s = +r[1]; en = r[2] === '' ? n - 1 : Math.min(+r[2], n - 1); }
    if (s >= n) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${n}` } });
    return new Response(buf.slice(s, en + 1), { status: 206, headers: { ...h, 'Content-Range': `bytes ${s}-${en}/${n}`, 'Content-Length': String(en - s + 1) } });
  }
  return new Response(buf, { status: 200, headers: { ...h, 'Content-Length': String(n) } });
}
