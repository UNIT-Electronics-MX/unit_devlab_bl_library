const version = "1.2.1";
const revision = "d2e563343ada";
const entry = "assets/index-y2K6EGUX.js";
const assets = ["assets/KubiModel-DTJaLVPa.js","assets/index-DOo6F-6M.css","assets/index-y2K6EGUX.js","assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","assets/inter-greek-ext-wght-normal-DlzME5K_.woff2","assets/inter-greek-wght-normal-CkhJZR-_.woff2","assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","assets/inter-latin-wght-normal-Dx4kXJAl.woff2","assets/inter-vietnamese-wght-normal-CBcvBZtf.woff2"];
const shell = ["index.html","manifest.json","favicon.svg","icon-192.png","icon-512.png","assets/KubiModel-DTJaLVPa.js","assets/index-DOo6F-6M.css","assets/index-y2K6EGUX.js","assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","assets/inter-greek-ext-wght-normal-DlzME5K_.woff2","assets/inter-greek-wght-normal-CkhJZR-_.woff2","assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","assets/inter-latin-wght-normal-Dx4kXJAl.woff2","assets/inter-vietnamese-wght-normal-CBcvBZtf.woff2"];
const scope = self.registration.scope;
const indexUrl = new URL("index.html", scope);
const assetsUrl = new URL("assets/", scope).href;
const cachePrefix = `kubi-pwa:${new URL(scope).pathname}:`;
const cacheName = `${cachePrefix}${revision}`;
const compiledAssets = new Set(assets.map((asset) => new URL(asset, scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const requests = shell.map((file) => new Request(new URL(file, scope), { cache: "reload" }));
    const cache = await caches.open(cacheName);
    try {
      await cache.addAll(requests);
      const index = await cache.match(indexUrl);
      if (!index || !(await index.text()).includes(`src="./${entry}"`)) {
        throw new Error("The app shell and the service worker are from different builds.");
      }
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "KUBI_GET_VERSION") {
    event.source?.postMessage({ type: "KUBI_VERSION", version });
  }
  if (event.data === "KUBI_ACTIVATE_UPDATE") {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // A tab that stays open can still request chunks from a previous build.
    const older = keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName);
    await Promise.all(older.slice(0, -2).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(scope) || request.headers.has("Range")) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const url = new URL(request.url);
    if (request.mode === "navigate" && (url.pathname === indexUrl.pathname || url.pathname === new URL(scope).pathname)) {
      const index = await cache.match(indexUrl);
      if (index) return index;
    }

    const cached = await cache.match(request);
    if (cached && compiledAssets.has(request.url)) return cached;
    if (!cached && request.url.startsWith(assetsUrl)) {
      const olderAsset = await caches.match(request);
      if (olderAsset) return olderAsset;
    }

    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      if (request.mode === "navigate" && url.search) {
        const page = await cache.match(request, { ignoreSearch: true });
        if (page) return page;
      }
      throw error;
    }
  })());
});
