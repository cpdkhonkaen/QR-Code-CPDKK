'use strict';
// Keep sessions, redirects, and private QR data off the offline cache.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
    const req = event.request;
    if (req.mode !== 'navigate' || !req.url.startsWith(self.registration.scope)) return;
    event.respondWith(fetch(req).catch(()=>new Response(
        '<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CPDKK Smart Tools</title><main style="text-align:center;font:18px system-ui;margin-top:20vh"><h1>CPDKK Smart Tools</h1><p>กรุณาเชื่อมต่ออินเทอร์เน็ต</p><a href="">ลองอีกครั้ง</a></main></html>',
        {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
    )));
});
