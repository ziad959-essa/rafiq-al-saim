const CACHE_NAME = "rafiq-al-saaim-v26";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./data.js",
  "./app.js",
  "./manifest.json",
  "./assets/app-icon.svg",
  "./assets/Gemini_Generated_Image_xqwc0vxqwc0vxqwc.jpeg",
  "./assets/Gemini_Generated_Image_9hchjn9hchjn9hch.jpeg",
  "./assets/Gemini_Generated_Image_pitt91pitt91pitt.jpeg",
  "./assets/Gemini_Generated_Image_xy0duxxy0duxxy0d.jpeg"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put("./index.html", copy));
      return response;
    }).catch(() => caches.match("./index.html")));
    return;
  }

  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
    }
    return response;
  })));
});

self.addEventListener("message", event => {
  if (event.data?.type !== "SHOW_NOTIFICATION") return;
  event.waitUntil(self.registration.showNotification(event.data.title || "رفيق الصائم", {
    body: event.data.body || "تذكيرٌ لطيف بخطوةٍ صالحة.",
    icon: "./assets/app-icon.svg",
    badge: "./assets/app-icon.svg",
    tag: "rafiq-reminder"
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(windowClients => {
    const app = windowClients.find(client => new URL(client.url).origin === self.location.origin);
    return app ? app.focus() : clients.openWindow("./");
  }));
});
