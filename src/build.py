# Builds the MyMemo home-screen app (served by GitHub Pages from the repo root)
# from src/index.html.  Run:  python3 src/build.py
import json, os, hashlib
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
src = open('src/index.html', encoding='utf-8').read()
# Google Drive sync code lives in its own files (tested with Node) and is inlined into the one page
sync = ''.join(open('src/'+f, encoding='utf-8').read() for f in ['sync-core.js', 'sync-drive.js', 'sync-engine.js'])
src = src.replace('<!--SYNC-->', '<script>\n' + sync + '</script>')
head = '''<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="MyMemo">
<meta name="apple-mobile-web-app-status-bar-style" content="default">'''
ver = hashlib.sha1(src.encode()).hexdigest()[:8]
open('index.html','w',encoding='utf-8').write(src.replace('<!--PWA-->', head+'\n<meta name="app-version" content="'+ver+'">'))

json.dump({"name":"MyMemo","short_name":"MyMemo","start_url":"./","scope":"./","display":"standalone",
  "background_color":"#eef5ef","theme_color":"#a9cdb0","orientation":"any",
  "description":"Memos you can type, draw and layer pictures on, stored on your device.",
  "icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png"},
           {"src":"icon-512.png","sizes":"512x512","type":"image/png"},
           {"src":"icon-maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]},
  open('manifest.webmanifest','w'), indent=1)

if not all(os.path.exists(f) for f in ['icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png']):
    from PIL import Image, ImageDraw
    def icon(size, maskable=False, rounded=True):
        S=1024; im=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(im)
        if rounded and not maskable: d.rounded_rectangle([0,0,S-1,S-1],radius=220,fill='#a9cdb0')
        else: d.rectangle([0,0,S,S],fill='#a9cdb0')
        k = .72 if maskable else .86; o=(1-k)*S/2; f=lambda v: o+v*k
        # paper sheet
        d.rounded_rectangle([f(250),f(170),f(730),f(830)],radius=int(60*k),fill='#ffffff')
        for i,y in enumerate([330,430,530]):
            d.rounded_rectangle([f(330),f(y-14),f(650 if i<2 else 520),f(y+14)],radius=int(14*k),fill='#cfe3d4')
        # pen
        pen=[(f(560),f(780)),(f(830),f(510)),(f(900),f(580)),(f(630),f(850)),(f(540),f(870))]
        d.polygon(pen,fill='#2f6b45')
        d.polygon([(f(560),f(780)),(f(630),f(850)),(f(540),f(870))],fill='#e8775b')
        return im.resize((size,size),Image.LANCZOS)
    icon(192).save('icon-192.png'); icon(512).save('icon-512.png')
    icon(512,maskable=True).save('icon-maskable-512.png')
    bg=Image.new('RGB',(180,180),'#a9cdb0'); bg.paste(icon(180,rounded=False).convert('RGB')); bg.save('apple-touch-icon.png')

open('sw.js','w').write('''// MyMemo service worker: keeps the app working offline.
// VERSION changes automatically on every build, so phones always see an update.
const VERSION='mymemo-%s';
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
  const u=new URL(r.url),font=/^fonts\\.(googleapis|gstatic)\\.com$/.test(u.hostname);
  // only the app's own files and fonts; Google Drive and sign-in calls always go to the network
  if(!font&&u.origin!==location.origin)return;
  // app files ignore ?query; font URLs differ only by their query, so they must match exactly
  e.respondWith(caches.match(r,{ignoreSearch:!font}).then(hit=>hit||fetch(r).then(res=>{
    if(res.ok&&font){const cp=res.clone();caches.open(FONTS).then(c=>c.put(r,cp))}
    return res}).catch(()=>r.mode==='navigate'?caches.match('index.html'):Response.error())));
});
''' % ver)
# Android app (Capacitor, in native/): the same page without the home-screen-app (PWA) parts
os.makedirs('native/www', exist_ok=True)
open('native/www/index.html','w',encoding='utf-8').write(src.replace('<!--PWA-->', '<meta name="app-version" content="'+ver+'">'))
# Windows app (Tauri, in desktop/): the same page
os.makedirs('desktop/www', exist_ok=True)
open('desktop/www/index.html','w',encoding='utf-8').write(src.replace('<!--PWA-->', '<meta name="app-version" content="'+ver+'">'))
print('built', ver)
