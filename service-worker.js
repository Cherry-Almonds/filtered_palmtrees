// Offline cache for the Risk Game PWA.
//
// Release procedure: bump CACHE_VERSION on every release that changes
// any cached file. The new cache is filled during install; the old
// cache keeps serving the app until the new service worker activates,
// so a bad update does not leave the installed app with half a build.
// To roll back, redeploy the previous tagged release with its cache
// version, or bump the version again with the old files restored.

const CACHE_VERSION = "risk-game-v75";
const CACHE_NAME = `risk-game-cache-${CACHE_VERSION}`;

// Every file the game needs offline. Keep this list complete:
// tests/pwa.test.js checks that each entry exists in the repo.
const ASSETS = [
  "./",
  "./index.html",
  "./css/styles.css",
  "./js/main.js",
  "./js/settings.js",
  "./js/map-data.js",
  "./js/us-map-data.js",
  "./js/us-map-shapes.js",
  "./js/europe-map-shapes.js",
  "./js/europe-grey-land.js",
  "./js/europe84-map-data.js",
  "./js/europe84-shapes.js",
  "./js/europe-map-data.js",
  "./js/game-state.js",
  "./js/rules.js",
  "./js/rng.js",
  "./js/ai.js",
  "./js/cards.js",
  "./js/save.js",
  "./js/map-shapes.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith("risk-game-cache-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// Allow the page to activate a waiting update when the user accepts it.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Page navigations: network first so updates are seen when online,
  // cached index.html when offline (including GitHub Pages subpaths).
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Static assets: network first when online so code updates are
  // never masked by a stale cache, cache fallback when offline.
  // Cache-first here caused old JS to run against new HTML after
  // patch updates until the user accepted the update prompt.
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
