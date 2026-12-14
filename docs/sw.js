const revision = "31d5a778ac06";
const assets = ["assets/KubiModel-CYHfp2yc.js","assets/index-Dy1rP3Ld.css","assets/index-ib6lC6jy.js","assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","assets/inter-greek-ext-wght-normal-DlzME5K_.woff2","assets/inter-greek-wght-normal-CkhJZR-_.woff2","assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","assets/inter-latin-wght-normal-Dx4kXJAl.woff2","assets/inter-vietnamese-wght-normal-CBcvBZtf.woff2"];
const cachePrefix = "kubi-controller-";
const cacheName = `${cachePrefix}${revision}`;
const scope = self.registration.scope;
const shell = ["./", "index.html", "manifest.json", "favicon.svg", "icon-192.png", "icon-512.png", ...assets];
const compiledAssets = new Set(assets.map((asset) => new URL(asset, scope).href));

self.addEventListener("install", (event) => {
  const requests = shell.map((file) => new Request(new URL(file, scope), { cache: "reload" }));
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) =>
      key === "pulsar-c6-v12" || (key.startsWith(cachePrefix) && key !== cacheName)
    ).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(scope) || request.headers.has("Range")) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached && compiledAssets.has(request.url)) return cached;

    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      const url = new URL(request.url);
      if (request.mode === "navigate" && url.search) {
        const page = await cache.match(request, { ignoreSearch: true });
        if (page) return page;
      }
      throw error;
    }
  })());
});
