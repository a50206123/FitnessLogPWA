// 每次修改前端檔案都要把版本號加一
const CACHE = 'fitness-v8';

// 需要預先快取的應用程式外殼（App Shell）資源
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './pwa-update.js',
  './calendar.js',
  './history.js',
  './equipment.js',
  './equipment-link.js',
  './log-editor.js',
  './share.js',
  './logic.js',
  './store.js',
  './demo-data.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// 安裝階段：預先快取應用程式外殼
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL))
  );
});

// 啟用階段：刪除舊版本快取並接管現有頁面
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// 接收頁面訊息：支援立即啟用新版 Service Worker
self.addEventListener('message', (event) => {
  if (
    event.data === 'SKIP_WAITING' ||
    (event.data && event.data.type === 'SKIP_WAITING')
  ) {
    self.skipWaiting();
  }
});

/**
 * 導覽請求與首頁（index.html）改走 network-first，讓一鍵更新能立刻拿到新版 HTML
 * @param {Request} request
 * @param {URL} url
 * @returns {boolean}
 */
function isNetworkFirst(request, url) {
  if (request.mode === 'navigate') return true;
  const name = url.pathname.split('/').pop();
  return name === '' || name === 'index.html';
}

/**
 * 將成功的網路回應寫入快取（失敗時忽略）
 * @param {Cache} cache
 * @param {Request} request
 * @param {Response} response
 */
function putCache(cache, request, response) {
  if (response && (response.ok || response.type === 'opaque')) {
    cache.put(request, response.clone());
  }
}

// 攔截請求：同源導覽用 network-first；其他同源 GET 用 cache-first 並背景更新；
// Firebase CDN 用 stale-while-revalidate；其餘（googleapis／firestore）不攔截
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;
  const isFirebaseCdn =
    url.origin === 'https://www.gstatic.com' &&
    url.pathname.startsWith('/firebasejs/');

  if (!isSameOrigin && !isFirebaseCdn) {
    // googleapis / firestore 等其他外部請求不攔截
    return;
  }

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const networkPromise = fetch(request)
        .then((response) => {
          putCache(cache, request, response);
          return response;
        })
        .catch(() => null);

      // 導覽與 index.html：先網路，失敗才用快取
      if (isSameOrigin && isNetworkFirst(request, url)) {
        const networkResponse = await networkPromise;
        if (networkResponse) return networkResponse;
        return (
          (await cache.match(request)) ||
          (await cache.match('./index.html')) ||
          (await cache.match('./')) ||
          Response.error()
        );
      }

      // 其他同源 GET 與 Firebase CDN：cache-first，並在背景更新快取
      const cached = await cache.match(request);
      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const networkResponse = await networkPromise;
      return networkResponse || Response.error();
    })
  );
});
