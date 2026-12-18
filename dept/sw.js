/* Electron Push 학과판 서비스 워커 — 한 번 열면 오프라인에서도 동작
   같은 사이트의 /web/ 앱 캐시는 건드리지 않도록 'ep-dept-' 로 시작하는 캐시만 정리해요. */
const PREFIX='ep-dept-',CACHE=PREFIX+'090006cae7';
const ASSETS=['./','index.html','manifest.webmanifest','privacy-ko.html','privacy-en.html',
  'icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','icons/apple-touch-icon.png'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  const req=e.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin)return;
  if(req.mode==='navigate'){   // 페이지: 네트워크 우선(새 버전 바로 반영), 오프라인이면 캐시
    e.respondWith(fetch(req).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put('index.html',copy));}return res;})
      .catch(()=>caches.match('index.html',{ignoreSearch:true})));
    return;
  }
  e.respondWith(caches.match(req,{ignoreSearch:true}).then(r=>r||fetch(req).then(res=>{
    if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy));}
    return res;
  })));
});
