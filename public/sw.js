const cacheName='krikbuzz-BUILD_REV';
const assets=SHELL_FILES;
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(assets);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith('krikbuzz-')&&key!==cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(url.origin!==location.origin || event.request.method!=='GET')return;
  const path=event.request.mode==='navigate'&&PAGE_ROUTES.includes(url.pathname.replace(/\/$/,'')||'/')?'/index.html':url.pathname;
  if(!assets.includes(path))return;
  event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(path))||fetch(event.request)));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil(clients.matchAll({type:'window'}).then(tabs=>tabs[0]?.focus()||clients.openWindow('/')));
});

self.addEventListener('push',event=>{
  if(!event.data)return;
  const {title,body,tag}=event.data.json();
  event.waitUntil(self.registration.showNotification(title,{body,tag,icon:'/icon.svg'}));
});
