/* Aplicativo do Cliente — Bergamini Advocacia
   Guarda as telas no celular para abrir rápido. Os dados (pedidos e processos)
   sempre vêm da internet, nunca ficam guardados aqui. */
const VERSAO = "bergamini-app-v4";
const ARQUIVOS = ["./", "./index.html", "./app.js", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png", "../firebase-config.js"];

self.addEventListener("install", ev => {
  ev.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", ev => {
  ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Arquivos do próprio site: tenta a internet primeiro (pega sempre a versão nova)
// e usa a cópia guardada só quando o celular está sem conexão.
self.addEventListener("fetch", ev => {
  const url = new URL(ev.request.url);
  if (ev.request.method !== "GET" || url.origin !== location.origin) return;
  ev.respondWith(
    fetch(ev.request).then(r => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(ev.request, copia)); }
      return r;
    }).catch(() => caches.match(ev.request).then(r => r || caches.match("./index.html")))
  );
});
