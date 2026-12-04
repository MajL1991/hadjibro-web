const CACHE_PREFIX = "hadjibro-shell-";
const CACHE_NAME = CACHE_PREFIX + "4";
const appScope = self.registration.scope;
const files = ["./", "./index.html", "./styles.css", "./model.js", "./app.js",
  "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
const staticURLs = new Set(files.map(path => new URL(path, appScope).href));
const documents = new Set(["./", "./index.html"].map(path => new URL(path, appScope).href));

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const responses = await Promise.all([...staticURLs].map(async url => {
      const response = await fetch(url, { cache: "reload", credentials: "same-origin", redirect: "error" });
      if (!response.ok || (documents.has(url)
          && !(await response.clone().text()).includes('<meta name="application-name" content="HadjiBro">'))) {
        throw new Error("HadjiBro shell could not be cached");
      }
      return [url, response];
    }));
    await Promise.all(responses.map(([url, response]) => cache.put(url, response)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || !staticURLs.has(event.request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(event.request.url)) || fetch(event.request);
  })());
});
