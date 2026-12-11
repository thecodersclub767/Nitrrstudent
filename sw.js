var V = "student-corner-v1";
var CORE = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png",
  "map-ground.png", "map-first.png", "map-second.png", "map-backside.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(V).then(function (c) {
    return Promise.all(CORE.map(function (u) { return c.add(u).catch(function () {}); }));
  }));
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var r = e.request;
  if (r.method !== "GET") return;
  var u = new URL(r.url);
  if (u.origin !== location.origin) return;      /* only our own files */
  if (/\.pdf$/i.test(u.pathname)) return;        /* PDFs always come from the network */
  var isPage = r.mode === "navigate" || /(\/|index\.html)$/.test(u.pathname);
  if (isPage) {                                   /* pages: newest first, cache if offline */
    e.respondWith(fetch(r).then(function (res) {
      var cp = res.clone(); caches.open(V).then(function (c) { c.put(r, cp); }); return res;
    }).catch(function () { return caches.match(r).then(function (m) { return m || caches.match("index.html"); }); }));
    return;
  }
  e.respondWith(caches.match(r).then(function (m) {   /* images etc: cache first, refresh in background */
    var net = fetch(r).then(function (res) {
      var cp = res.clone(); caches.open(V).then(function (c) { c.put(r, cp); }); return res;
    }).catch(function () { return m; });
    return m || net;
  }));
});
