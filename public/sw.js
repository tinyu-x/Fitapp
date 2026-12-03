const CACHE='fittrack-v3.0.10';
const shell=['./','./index.html','./style.css','./manifest.json','./icon.png',
  ...['app','state','original','legacy-migration','plan-versions','coach','settings','cloud','merge','icons','retained'].map(name=>'./src/'+name+'.mjs')];
const urls=new Set(shell.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE)
  .then(cache=>cache.addAll(shell.map(path=>new Request(path,{cache:'reload'}))))
  .then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys()
  .then(keys=>Promise.all(keys.filter(key=>key==='fittrack-v2'||key.startsWith('fittrack-v3.')&&key!==CACHE).map(key=>caches.delete(key))))
  .then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url),scope=new URL(self.registration.scope);
  if(request.method!=='GET'||url.origin!==scope.origin)return;
  if(request.mode==='navigate' && [scope.pathname,scope.pathname+'index.html'].includes(url.pathname)){
    event.respondWith(fetch(request).catch(()=>caches.open(CACHE).then(cache=>cache.match('./index.html'))));
  }else if(urls.has(url.href)){
    event.respondWith(caches.open(CACHE).then(cache=>cache.match(request)).then(r=>r??fetch(request)));
  }
});
self.addEventListener('push',event=>{
  let message;
  try{message=event.data?.json();}catch{}
  if(!message)return;
  event.waitUntil(Promise.all([
    self.registration.showNotification('FitTrack',{body:String(message.body??''),icon:'./icon.png',tag:message.tag,data:{url:message.url}}),
    self.navigator.setAppBadge?.(1)?.catch(()=>{})
  ]));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=new URL(event.notification.data?.url??'./',self.registration.scope);
  if(url.origin!==self.location.origin)return;
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
    const existing=clients.find(c=>c.url.startsWith(self.registration.scope));
    if(existing){await existing.navigate(url.href);return existing.focus();}
    return self.clients.openWindow(url.href);
  }));
});
