/* Only a public, data-free offline page is cached. Account data always uses the network. */
const CACHE = 'aevia-offline-v2';
const OFFLINE = '/offline.html';
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{const response=await fetch(OFFLINE,{cache:'reload'});if(!response.ok||response.redirected||!response.headers.get('Content-Type')?.includes('text/html'))throw Error('Offline page unavailable');const cache=await caches.open(CACHE);await cache.put(OFFLINE,response)})());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{const names=await caches.keys();await Promise.all(names.filter(n=>n.startsWith('aevia-offline-')&&n!==CACHE).map(n=>caches.delete(n)));await self.clients.claim()})());
});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 // Do not intercept API calls, auth callbacks, POSTs, RSC fetches, or third-party requests.
 if(request.method!=='GET'||request.mode!=='navigate'||url.origin!==self.location.origin||url.pathname!=='/')return;
 event.respondWith(fetch(request).catch(async()=>await caches.match(OFFLINE)||new Response('AETIVA is offline. Reconnect and reload.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})));
});
