'use strict';
const CACHE='fursan-ul-fajr-v3';
const ROOT=self.registration.scope;
const paths=['index.html','icon.svg','manifest.webmanifest','privacy.html'];
const urls=new Map(paths.map(p=>[new URL(p,ROOT).href,p]));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(paths.map(p=>new URL(p,ROOT).href)))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('fursan-ul-fajr-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const req=e.request;if(req.method!=='GET')return;const u=new URL(req.url);if(u.origin!==self.location.origin)return;u.search='';u.hash='';const href=u.href===ROOT?new URL('index.html',ROOT).href:u.href;if(!urls.has(href))return;e.respondWith((async()=>{const c=await caches.open(CACHE);try{const response=await fetch(req);if(response.ok){try{await c.put(href,response.clone())}catch(_){}}return response}catch(err){const cached=await c.match(href);if(cached)return cached;throw err}})())});
