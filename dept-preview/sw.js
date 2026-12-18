/* Electron Push 학과판 서비스 워커 — 한 번 열면 오프라인에서도 동작
   같은 사이트의 /web/ 앱 캐시는 건드리지 않도록 'ep-study-preview-' 로 시작하는 캐시만 정리해요. */
const PREFIX='ep-study-preview-',CACHE=PREFIX+'6ec6436f5e66';
const ASSETS=['./','index.html','study.css','study.js','manifest.webmanifest','privacy-ko.html','privacy-en.html',
  'icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','icons/apple-touch-icon.png'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  const req=e.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin)return;
  if(!url.href.startsWith(self.registration.scope))return;
  // Never cache a privacy page under the application's entry point.
  const key=url.pathname===new URL('./',self.registration.scope).pathname?'index.html':req;
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(req.mode!=='navigate'){
      const hit=await cache.match(key,{ignoreSearch:true});
      if(hit)return hit;
    }
    try{
      const res=await fetch(req);
      if(res.ok)await cache.put(key,res.clone()).catch(()=>{});
      return res;
    }catch(err){
      const hit=await cache.match(key,{ignoreSearch:true});
      if(hit)return hit;
      throw err;
    }
  })());
});
