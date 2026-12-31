const V='v12',PICS='pics-v3',CORE=['./','index.html','platform.js','logic.js','app.js','exercises.json','anatomy.json','manifest.webmanifest','icon-192.png','icon-180.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(CORE.map(u=>new Request(u,{cache:'reload'})))).then(()=>{caches.open(PICS).then(c=>c.add('pics/stretch-2.json')).catch(()=>{});return self.skipWaiting()})));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V&&x!==PICS).map(x=>caches.delete(x)))).then(()=>clients.claim())));
// Own files: newest from the network, saved copy when offline or slow. Fonts: saved copy first. GitHub calls are never cached.
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET')return;
 if(u.hostname.endsWith('gstatic.com')||u.hostname==='fonts.googleapis.com')return e.respondWith(caches.match(e.request).then(m=>m||fetch(e.request).then(r=>{const c=r.clone();caches.open(V).then(x=>x.put(e.request,c));return r})));
 if(u.origin!==location.origin)return;
 if(/\/(pics|clips)\//.test(u.pathname))return e.respondWith(caches.open(PICS).then(async c=>{const m=await c.match(e.request);if(m)return m;const r=await fetch(e.request);if(r.ok)c.put(e.request,r.clone());return r}));
 e.respondWith((async()=>{const c=await caches.open(V),m=await c.match(e.request,{ignoreSearch:true}),n=fetch(u.href,{cache:'no-cache'}).then(r=>{if(r.ok)c.put(e.request,r.clone());return r});if(!m)return n;n.catch(()=>{});return Promise.race([n.catch(()=>m),new Promise(r=>setTimeout(()=>r(m),2500))])})())});
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch{}e.waitUntil(self.registration.showNotification(d.title||'Lifting log',{body:d.body||'Open your lifting log.',icon:'icon-192.png',tag:d.tag||'workout',data:{url:d.url||'./'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>l[0]?l[0].focus():clients.openWindow(e.notification.data.url)))});
