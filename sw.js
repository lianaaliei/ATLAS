/* ATLAS service worker: caches the app shell only; live data always goes to the network */
var SHELL = "atlas-shell-v4";
var FILES = ["./", "index.html", "atlas.css", "atlas-data.js", "atlas-globe.js", "atlas-map.js", "atlas-ui.js", "chart.js", "gistemp_global.csv", "manifest.json"];
var LIBS = ["cdnjs.cloudflare.com", "unpkg.com", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", function (e) {
  /* cache each file on its own, so one missing file never blocks the install */
  e.waitUntil(caches.open(SHELL).then(function (c) {
    return Promise.all(FILES.map(function (f) { return c.add(f).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== SHELL; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin === self.location.origin) {
    /* network first, so a new version and fresh files always win; the cache is the offline fallback */
    e.respondWith(fetch(req).then(function (r) {
      if (r.ok) { var copy = r.clone(); caches.open(SHELL).then(function (c) { c.put(req, copy); }); }
      return r;
    }).catch(function () { return caches.match(req).then(function (m) { return m || caches.match("index.html"); }); }));
    return;
  }
  if (LIBS.indexOf(url.hostname) >= 0) {
    /* versioned libraries and fonts: cache first */
    e.respondWith(caches.match(req).then(function (m) {
      return m || fetch(req).then(function (r) {
        if (r.ok || r.type === "opaque") { var copy = r.clone(); caches.open(SHELL).then(function (c) { c.put(req, copy); }); }
        return r;
      });
    }));
  }
  /* everything else (NASA, Open-Meteo, USGS, EONET, BigDataCloud, Hansen) goes straight to the network */
});
