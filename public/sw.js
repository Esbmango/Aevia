/* Only the public, data-free offline page and its script are cached. Account data always uses the network. */
const CACHE = 'aevia-offline-v5';
const OFFLINE = '/offline.html';
const OFFLINE_SCRIPT = '/offline.js';
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const [page,script]=await Promise.all([fetch(OFFLINE,{cache:'reload'}),fetch(OFFLINE_SCRIPT,{cache:'reload'})]);
  if(!page.ok||page.redirected||!page.headers.get('Content-Type')?.includes('text/html'))throw Error('Offline page unavailable');
  if(!script.ok||script.redirected||!/javascript/.test(script.headers.get('Content-Type')||''))throw Error('Offline script unavailable');
  // CACHE is unique per release. If either write fails, remove only the cache this install created, so no
  // half-filled version is left behind; the active version's cache and unrelated caches are never touched.
  const fresh=!(await caches.has(CACHE)),cache=await caches.open(CACHE);
  try{await cache.put(OFFLINE,page);await cache.put(OFFLINE_SCRIPT,script)}catch(error){if(fresh)await caches.delete(CACHE);throw error}
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{const names=await caches.keys();await Promise.all(names.filter(n=>n.startsWith('aevia-offline-')&&n!==CACHE).map(n=>caches.delete(n)));await self.clients.claim()})());
});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 // The offline page's own script, read only from this release's cache (never another version's).
 if(request.method==='GET'&&request.mode!=='navigate'&&url.origin===self.location.origin&&url.pathname===OFFLINE_SCRIPT&&!url.search){event.respondWith(caches.match(OFFLINE_SCRIPT,{cacheName:CACHE}).then(r=>r||fetch(request)));return;}
 // Do not intercept API calls, auth callbacks, POSTs, RSC fetches, or third-party requests.
 if(request.method!=='GET'||request.mode!=='navigate'||url.origin!==self.location.origin||url.pathname!=='/')return;
 event.respondWith(fetch(request).catch(async()=>await caches.match(OFFLINE,{cacheName:CACHE})||new Response('AETIVA is offline. Reconnect and reload.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})));
});
