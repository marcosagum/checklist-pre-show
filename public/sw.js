// Guarda a página do checklist no aparelho, para abrir mesmo sem sinal.
// Os dados (api/dados, api/doc) nunca passam por aqui: quem cuida deles é a própria página.
const CAIXA = 'ck-pagina-v1';
const ESPERA_MS = 4000; // com sinal ruim, depois disso abre a cópia guardada

self.addEventListener('install', ev => {
  self.skipWaiting();
  ev.waitUntil(caches.open(CAIXA).then(c => c.addAll(['./', 'logo_gl.png'])).catch(() => {}));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CAIXA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function guardar(chave, resp) {
  if (resp && (resp.ok || resp.type === 'opaque')) {
    const copia = resp.clone();
    caches.open(CAIXA).then(c => c.put(chave, copia)).catch(() => {});
  }
  return resp;
}

// A página: tenta a rede primeiro (para pegar versão nova); se demorar ou falhar, usa a cópia
async function pagina(req) {
  const daRede = fetch(req).then(r => guardar('./', r));
  const guardada = await caches.match('./');
  if (!guardada) return daRede;
  const tempo = new Promise(r => setTimeout(() => r(null), ESPERA_MS));
  return (await Promise.race([daRede.catch(() => null), tempo])) || guardada;
}
// Arquivos que não mudam de conteúdo (plantas, fotos e mapas têm nome sorteado): a cópia vale sempre
async function fixo(req) {
  return (await caches.match(req)) || fetch(req).then(r => guardar(req, r));
}
// Fontes: mostra a cópia e atualiza por trás
async function fonte(req) {
  const guardada = await caches.match(req);
  const daRede = fetch(req).then(r => guardar(req, r)).catch(() => guardada);
  return guardada || daRede;
}

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    if (u.pathname.startsWith('/api/arquivo/')) return ev.respondWith(fixo(req));
    if (u.pathname.startsWith('/api/')) return;
    if (req.mode === 'navigate' || u.pathname === '/' || u.pathname === '/index.html') return ev.respondWith(pagina(req));
    if (u.pathname === '/logo_gl.png') return ev.respondWith(fixo(req));
    return;
  }
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') ev.respondWith(fonte(req));
});
