const CACHE_NAME = "ansho-loop-v3-study-transfer1-audit1-guide1-full1-read2-safe3";
const SHARE_CACHE = "ansho-loop-share-v1";
const BASE_URL = new URL("./", self.location.href);
const SHARE_DATA_URL = new URL("./__shared_data__", BASE_URL).href;
const APP_SHELL = [
  "./study.css",
  "./transfer.js",
  "./study.js",
  "./material.js",
  "./recite.jpg",

  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
].map((path) => new URL(path, BASE_URL).href);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("ansho-loop-") && key !== CACHE_NAME && key !== SHARE_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Web Share Target: Keep などから POST された内容を Cache Storage に一時保存
  if (request.method === "POST" && url.pathname.endsWith("/share/")) {
    event.respondWith(
      (async () => {
        const formData = await request.formData();
        const payload = {
          title: String(formData.get("title") || ""),
          text: String(formData.get("text") || ""),
          url: String(formData.get("url") || ""),
        };
        const cache = await caches.open(SHARE_CACHE);
        await cache.put(
          SHARE_DATA_URL,
          new Response(JSON.stringify(payload), {
            headers: { "Content-Type": "application/json; charset=utf-8" },
          }),
        );
        return Response.redirect(BASE_URL.href, 303);
      })(),
    );
    return;
  }

  if (request.method !== "GET") return;

  if (url.href === SHARE_DATA_URL) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHARE_CACHE);
        return (
          (await cache.match(SHARE_DATA_URL)) || new Response("共有データはありません", { status: 404 })
        );
      })(),
    );
    return;
  }

  const scope = BASE_URL.href,
    assets = new Set(APP_SHELL);

  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  url.search = "";
  // The directory and index.html share one offline copy.
  const key = url.href === scope ? new URL("index.html", scope).href : url.href;
  if (!assets.has(key)) return;
  event.respondWith(
    (async () => {
      let response;
      try {
        response = await fetch(request, { cache: "no-cache" });
      } catch {
        return (await caches.match(key, { cacheName: CACHE_NAME })) || Response.error();
      }
      if (response.status === 200 && !response.redirected) {
        const copy = response.clone();
        event.waitUntil(
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(key, copy))
            .catch(() => {}),
        );
      }
      return response;
    })(),
  );
});
