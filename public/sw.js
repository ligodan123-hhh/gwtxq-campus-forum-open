/* 校园同学圈 — 最小可用离线 Service Worker
 * 策略（安全优先，避免陈旧内容）：
 * - 不拦截 /api/* 请求（永远走网络，不缓存）
 * - 导航请求（页面跳转）：network-first，离线时回退到 /offline
 * - 同源静态资源（图标/字体/构建 chunk）：cache-first + 后台更新
 * - 版本化缓存，activate 时清理旧缓存
 */
const VERSION = "gdufs-v1";
const STATIC_CACHE = `${VERSION}-static`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.add(OFFLINE_URL))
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
            .filter((key) => key.startsWith("gdufs-") && key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // 只处理 GET；跳过 API、跨域、non-HTTP
  if (request.method !== "GET" || url.origin !== self.location.origin || !url.protocol.startsWith("http")) {
    return;
  }
  if (url.pathname.startsWith("/api/")) return;

  // 导航请求：network-first，离线回退
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match(OFFLINE_URL)),
        ),
    );
    return;
  }

  // 静态资源：cache-first（图片/字体/JS/CSS chunk）
  if (
    url.pathname.match(/\.(?:png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf|css|js)$/) ||
    url.pathname.startsWith("/brand/")
  ) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
