// MyMemo service worker: keeps the app working offline.
// VERSION changes automatically on every build, so phones always see an update.
const VERSION='mymemo-c5788a23';
const FILES=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png'];
self.addEventListener('install',e=>{
  // cache:'reload' skips the browser's HTTP cache, so an update never stores stale copies
  e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION&&k.startsWith('mymemo-')||k.startsWith('greenmemo-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
// fonts live in their own cache, which survives app updates
const FONTS='mymemofonts-1';
// cache first, network as fallback; fonts are cached the first time they load
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url),font=/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  // only the app's own files and fonts; Google Drive and sign-in calls always go to the network
  if(!font&&u.origin!==location.origin)return;
  // app files ignore ?query; font URLs differ only by their query, so they must match exactly
  e.respondWith(caches.match(r,{ignoreSearch:!font}).then(hit=>hit||fetch(r).then(res=>{
    if(res.ok&&font){const cp=res.clone();caches.open(FONTS).then(c=>c.put(r,cp))}
    return res}).catch(()=>r.mode==='navigate'?caches.match('index.html'):Response.error())));
});
