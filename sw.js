const CACHE_NAME = "fifa-world-cup-26-v13";
const PAGE = "./";
const ALBUM = "./src/data/album.json";
const APP_SHELL = [
  "./manifest.webmanifest",
  "./assets/icon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/fonts/archivo.woff2",
  "./src/styles.css",
  ALBUM,
  "./src/js/album-view.js",
  "./src/js/app.js",
  "./src/js/collection.js",
  "./src/js/export.js",
  "./src/js/match-list.js",
  "./src/js/parser.js",
  "./src/js/sheet.js",
  "./src/js/storage.js",
  "./src/js/structured-list.js",
  "./src/js/templates.js"
];

const fresh = (url) => new Request(url, { cache: "no-cache" });

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all([cachePage(cache), cache.addAll(APP_SHELL.map(fresh))]);

  const album = await (await cache.match(ALBUM)).json();
  await cache.addAll(album.sections.map((section) => fresh(`./assets/flags/${section.id}.svg`)));
}

// O navegador recusa abrir uma pagina guardada a partir de um redirecionamento, entao ela e guardada limpa.
async function cachePage(cache) {
  const response = await fetch(fresh(PAGE));
  if (!response.ok) throw new Error(`${PAGE}: ${response.status}`);
  await cache.put(PAGE, response.redirected ? new Response(response.body, response) : response);
}

function openPage(event) {
  return fetch(event.request)
    .then((response) => (response.redirected ? fetch(response.url) : response))
    .catch(() => caches.open(CACHE_NAME).then((cache) => cache.match(PAGE)));
}

// Icones, bandeiras e fonte so mudam junto com CACHE_NAME: saem do cache sem esperar a rede.
async function cacheFirst(event) {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(event.request)) || networkFirst(event);
}

async function networkFirst(event) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(event.request);
    if (response.ok && !response.redirected && response.type === "basic") event.waitUntil(cache.put(event.request, response.clone()));
    return response;
  } catch {
    return (await cache.match(event.request)) || Response.error();
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;

  if (event.request.mode === "navigate") event.respondWith(openPage(event));
  else if (url.pathname.includes("/assets/")) event.respondWith(cacheFirst(event));
  else event.respondWith(networkFirst(event));
});
