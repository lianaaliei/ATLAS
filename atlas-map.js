/* ATLAS 2D map (Leaflet) and Compare Time */
(function () {
  "use strict";
  var A = (window.ATLAS = window.ATLAS || {});
  var M = (A.Map = { ready: false });
  var map, map2, baseL, ovL, evLayer, qLayer, pin, cmp = null, syncing = false, divX = null;

  function wmts(id, dateStr, ext, level, opts) {
    var n = parseInt(String(level).replace(/\D/g, ""), 10) || 9;
    var url = A.GIBS + "/wmts/epsg3857/best/" + id + "/default/" + dateStr + "/GoogleMapsCompatible_" + level + "/{z}/{y}/{x}." + ext;
    var o = Object.assign({ maxNativeZoom: n, maxZoom: 13, bounds: [[-85.06, -180], [85.06, 180]], noWrap: false, crossOrigin: true, attribution: '<a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>' }, opts || {});
    /* Recent dates and sparse layers are often missing from the WMTS tile sets (404s), while WMS
       answers every request with an image, so the map draws GIBS through its WMS endpoint. */
    if (M.preferWms !== false) {
      var wp = { layers: id, format: ext === "jpg" ? "image/jpeg" : "image/png", transparent: ext !== "jpg", version: "1.1.1", crossOrigin: true, maxZoom: 13, attribution: o.attribution, bounds: o.bounds };
      if (o.opacity != null) wp.opacity = o.opacity;
      if (o.pane) wp.pane = o.pane;
      if (dateStr !== "default") wp.time = dateStr;
      return L.tileLayer.wms(A.GIBS + "/wms/epsg3857/best/wms.cgi", wp);
    }
    var layer = L.tileLayer(url, o);
    /* fall back to WMS when the WMTS tile set does not answer */
    var ok = 0, bad = 0, swapped = false;
    layer.on("tileload", function () { ok++; });
    layer.on("tileerror", function () {
      bad++;
      if (!swapped && bad >= 4 && ok === 0 && layer._map) {
        swapped = true;
        var m = layer._map;
        var p = { layers: id, format: ext === "jpg" ? "image/jpeg" : "image/png", transparent: ext !== "jpg", version: "1.1.1", crossOrigin: true, opacity: o.opacity == null ? 1 : o.opacity, pane: o.pane || "tilePane", maxZoom: 13 };
        if (dateStr !== "default") p.time = dateStr;
        var w = L.tileLayer.wms(A.GIBS + "/wms/epsg3857/best/wms.cgi", p);
        layer.fallback = w;
        w.addTo(m);
        if (layer.parentGroup) layer.parentGroup.addLayer(w);
      }
    });
    var setOp = layer.setOpacity;
    layer.setOpacity = function (v) { setOp.call(layer, v); if (layer.fallback) layer.fallback.setOpacity(v); return layer; };
    var onRemove = layer.onRemove;
    layer.onRemove = function (m) { if (layer.fallback && layer.fallback._map) layer.fallback.remove(); return onRemove.call(layer, m); };
    return layer;
  }
  M.wmts = wmts;

  function baseLayer(date, opts) {
    var b = A.baseFor(date);
    return wmts(b.id, A.fmt(date), "jpg", b.level, opts);
  }
  function dataLayer(L0, date, opts) {
    if (!L0 || L0.id === "none") return null;
    if (!L0.hansen && L0.period !== "static5" && date < A.parse(L0.start)) return null;
    if (L0.hansen) return L.tileLayer(A.HANSEN, Object.assign({ maxNativeZoom: 12, maxZoom: 13, crossOrigin: true, attribution: "Hansen/UMD/Google/USGS/NASA GFC v1.12" }, opts || {}));
    var static_ = L0.period === "static5";
    return wmts(A.gibsId(L0, date), static_ ? "default" : A.fmt(A.snapDate(L0, date)), "png", L0.level || "Level9", opts);
  }
  M.dataLayer = dataLayer;

  M.init = function () {
    if (M.ready) return true;
    if (!window.L) return false;
    map = L.map("map", { zoomControl: false, worldCopyJump: true, minZoom: 2, maxZoom: 13, zoomSnap: 0.5, preferCanvas: false }).setView([20, 10], 3);
    L.control.zoom({ position: "topright" }).addTo(map);
    map.attributionControl.setPrefix(false);
    map.createPane("cmpA").style.zIndex = 250;
    map.createPane("cmpB").style.zIndex = 260;
    map.createPane("diff").style.zIndex = 420;
    evLayer = L.layerGroup().addTo(map);
    qLayer = L.layerGroup().addTo(map);
    map.on("click", function (e) {
      var ll = e.latlng.wrap();
      if (A.UI) A.UI.analyse(ll.lat, ll.lng);
    });
    map.on("move zoom resize", clip);
    M.ready = true;
    M.map = map;
    return true;
  };

  M.setLayers = function (date, L0, opacity, ovDate) {
    if (!M.ready || cmp) return;
    if (baseL) map.removeLayer(baseL);
    if (ovL) map.removeLayer(ovL);
    baseL = baseLayer(date).addTo(map);
    ovL = dataLayer(L0, ovDate || date, { opacity: opacity });
    if (ovL) ovL.addTo(map);
  };
  M.setOpacity = function (v) { if (ovL) ovL.setOpacity(v); };

  M.setEvents = function (evs, on) {
    if (!M.ready) return;
    evLayer.clearLayers();
    if (!on) return;
    evs.forEach(function (e) {
      var c = A.EVCAT[e.cat] || A.EVCAT.manmade;
      var el = document.createElement("div");
      el.className = "ev-hit";
      var pinEl = document.createElement("div");
      pinEl.className = "ev-pin";
      pinEl.style.setProperty("--c", c.c);
      pinEl.textContent = c.g;
      el.appendChild(pinEl);
      var mk = L.marker([e.lat, e.lon], { icon: L.divIcon({ html: el, className: "", iconSize: [44, 44] }), keyboard: true, title: e.title, alt: c.n + ": " + e.title });
      mk.on("click", function (ev) { L.DomEvent.stopPropagation(ev); var p = map.latLngToContainerPoint([e.lat, e.lon]); A.UI.showEvent(e, "event", p.x, p.y); });
      evLayer.addLayer(mk);
      if (e.cat === "severeStorms" && e.track.length > 1) evLayer.addLayer(L.polyline(e.track, { color: c.c, weight: 2, opacity: 0.8, interactive: false }));
    });
  };
  M.setQuakes = function (qs, on) {
    if (!M.ready) return;
    qLayer.clearLayers();
    if (!on) return;
    qs.forEach(function (q) {
      var col = q.mag >= 6 ? "#ff4d5e" : q.mag >= 5 ? "#ffb347" : "#ffd34a";
      var c = L.circleMarker([q.lat, q.lon], { radius: 3 + (q.mag - 4.5) * 4, color: col, weight: 1.5, fillColor: col, fillOpacity: 0.45, className: "qk" });
      c.on("click", function (ev) { L.DomEvent.stopPropagation(ev); var p = map.latLngToContainerPoint([q.lat, q.lon]); A.UI.showEvent(q, "quake", p.x, p.y); });
      qLayer.addLayer(c);
    });
  };
  M.setMarker = function (lat, lon) {
    if (!M.ready) return;
    if (pin) pin.setLatLng([lat, lon]);
    else pin = L.marker([lat, lon], { icon: L.divIcon({ className: "", html: '<div class="click-pin"></div>', iconSize: [18, 18] }), interactive: false }).addTo(map);
  };
  M.flyTo = function (lat, lon, z) {
    if (!M.ready) return;
    if (A.reducedMotion) map.setView([lat, lon], z || Math.max(map.getZoom(), 6));
    else map.flyTo([lat, lon], z || Math.max(map.getZoom(), 6), { duration: 1.4 });
  };
  M.invalidate = function () { if (map) map.invalidateSize(); if (map2) map2.invalidateSize(); clip(); };
  M.center = function () { var c = map.getCenter().wrap(); return { lat: c.lat, lon: c.lng, zoom: map.getZoom() }; };

  /* ---------- Compare Time ---------- */
  function sideGroup(spec, date, pane) {
    var g = L.layerGroup();
    var b = baseLayer(date, { pane: pane });
    b.parentGroup = g;
    g.addLayer(b);
    var d = dataLayer(spec.layer, date, { pane: pane, opacity: spec.opacity == null ? 0.85 : spec.opacity });
    if (d) { d.parentGroup = g; g.addLayer(d); }
    if (spec.hansen && !(spec.layer && spec.layer.hansen)) {
      var h = dataLayer(A.layer("forest"), date, { pane: pane, opacity: 0.9 });
      g.addLayer(h);
    }
    return g;
  }
  function clip() {
    if (!map) return;
    var pa = map.getPane("cmpA"), pb = map.getPane("cmpB");
    if (!cmp || cmp.mode !== "swipe") { pa.style.clip = ""; pb.style.clip = ""; return; }
    var size = map.getSize();
    if (divX == null) divX = size.x / 2;
    divX = A.clamp(divX, 0, size.x);
    var nw = map.containerPointToLayerPoint([0, 0]), se = map.containerPointToLayerPoint(size);
    var cx = map.containerPointToLayerPoint([divX, 0]).x;
    pa.style.clip = "rect(" + [nw.y, cx, se.y, nw.x].join("px,") + "px)";
    pb.style.clip = "rect(" + [nw.y, se.x, se.y, cx].join("px,") + "px)";
    var d = document.getElementById("divider");
    d.style.left = divX + "px";
    d.setAttribute("aria-valuenow", Math.round((divX / size.x) * 100));
  }
  (function bindDivider() {
    var d = document.getElementById("divider"), dragging = false;
    d.addEventListener("pointerdown", function (e) { dragging = true; d.setPointerCapture(e.pointerId); e.preventDefault(); });
    d.addEventListener("pointermove", function (e) {
      if (!dragging || !map) return;
      divX = e.clientX - map.getContainer().getBoundingClientRect().left;
      clip();
    });
    d.addEventListener("pointerup", function () { dragging = false; });
    d.addEventListener("pointercancel", function () { dragging = false; });
    d.addEventListener("keydown", function (e) {
      if (!map) return;
      var s = map.getSize().x * 0.04;
      if (e.key === "ArrowLeft") { divX -= s; clip(); e.preventDefault(); }
      if (e.key === "ArrowRight") { divX += s; clip(); e.preventDefault(); }
    });
  })();

  function sync(src, dst) {
    src.on("move", function () {
      if (syncing || !dst) return;
      syncing = true;
      dst.setView(src.getCenter(), src.getZoom(), { animate: false });
      syncing = false;
    });
  }

  M.compare = function (spec) {
    if (!M.init()) return;
    M.exitCompare(true);
    if (baseL) map.removeLayer(baseL);
    if (ovL) map.removeLayer(ovL);
    baseL = ovL = null;
    cmp = { spec: spec, mode: spec.mode || "swipe" };
    cmp.gA = sideGroup(spec, spec.a, "cmpA").addTo(map);
    if (spec.center) map.setView([spec.center[0], spec.center[1]], spec.zoom || 6, { animate: false });
    M.setMode(cmp.mode);
  };
  M.setMode = function (mode) {
    if (!cmp) return;
    cmp.mode = mode;
    var body = document.body;
    body.classList.add("cmp-on");
    body.classList.toggle("cmp-swipe", mode === "swipe" || mode === "diff");
    body.classList.toggle("cmp-side", mode === "side");
    if (cmp.gB2 && map2) { map2.removeLayer(cmp.gB2); cmp.gB2 = null; }
    if (cmp.gB) { map.removeLayer(cmp.gB); cmp.gB = null; }
    if (mode === "side") {
      setTimeout(function () {
        if (!map2) {
          map2 = L.map("map2", { zoomControl: false, attributionControl: false, worldCopyJump: true, minZoom: 2, maxZoom: 13, zoomSnap: 0.5 });
          map2.createPane("cmpB").style.zIndex = 260;
          map2.setView(map.getCenter(), map.getZoom(), { animate: false });
          sync(map, map2); sync(map2, map);
          map2.on("click", function (e) { var ll = e.latlng.wrap(); A.UI.analyse(ll.lat, ll.lng); });
        }
        map.invalidateSize(); map2.invalidateSize();
        map2.setView(map.getCenter(), map.getZoom(), { animate: false });
        cmp.gB2 = sideGroup(cmp.spec, cmp.spec.b, "cmpB").addTo(map2);
        M.invalidate();
      }, 30);
    } else {
      cmp.gB = sideGroup(cmp.spec, cmp.spec.b, "cmpB").addTo(map);
      setTimeout(M.invalidate, 30);
    }
    if (mode !== "diff") M.clearDiff();
    clip();
  };
  M.inCompare = function () { return !!cmp; };
  M.clearDiff = function () { if (cmp && cmp.diff) { map.removeLayer(cmp.diff); cmp.diff = null; } };
  M.exitCompare = function (quiet) {
    if (!cmp) return;
    M.clearDiff();
    if (cmp.gA) map.removeLayer(cmp.gA);
    if (cmp.gB) map.removeLayer(cmp.gB);
    if (cmp.gB2 && map2) map2.removeLayer(cmp.gB2);
    cmp = null;
    document.body.classList.remove("cmp-on", "cmp-swipe", "cmp-side");
    clip();
    setTimeout(M.invalidate, 30);
    if (!quiet && A.UI) A.UI.refreshLayers();
  };

  /* pixel difference heatmap of the current view */
  var INF = [[0, 0, 4], [59, 15, 112], [140, 41, 129], [222, 73, 104], [254, 159, 109], [252, 253, 191]];
  function ramp(t) {
    var x = A.clamp(t, 0, 1) * (INF.length - 1), i = Math.min(INF.length - 2, Math.floor(x)), f = x - i, a = INF[i], b = INF[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }
  M.difference = function () {
    if (!cmp) return Promise.reject(new Error("Start a comparison first."));
    var bd = map.getBounds();
    var s = Math.max(-85, bd.getSouth()), n = Math.min(85, bd.getNorth());
    var w = bd.getWest(), e = bd.getEast();
    if (e - w > 360) { w = -180; e = 180; }
    var c = (w + e) / 2;
    if (c > 180 || c < -180) { var sh = Math.round(c / 360) * 360; w -= sh; e -= sh; }
    w = Math.max(-180, w); e = Math.min(180, e);
    var W = A.isMobile ? 640 : 1024, H = Math.round(A.clamp(W * (n - s) / (e - w), 96, 1024));
    var bbox = [s, w, n, e].map(function (v) { return v.toFixed(4); }).join(",");
    var L0 = cmp.spec.layer, id, fmt;
    if (!L0 || L0.id === "none" || L0.hansen) { id = null; fmt = "jpeg"; } else { id = A.gibsId(L0, cmp.spec.a); fmt = "png"; }
    function get(date) {
      var lid = id || A.baseFor(date).id;
      var d = L0 && L0.period === "static5" ? null : L0 && id ? A.snapDate(L0, date) : date;
      return A.gibsBitmap(lid, d, W, H, bbox, fmt);
    }
    return Promise.all([get(cmp.spec.a), get(cmp.spec.b)]).then(function (r) {
      if (!r[0] || !r[1]) throw new Error("One of the dates has no imagery for this view. Try another date.");
      var ca = document.createElement("canvas"), cb = document.createElement("canvas"), co = document.createElement("canvas");
      ca.width = cb.width = co.width = W; ca.height = cb.height = co.height = H;
      var xa = ca.getContext("2d"), xb = cb.getContext("2d"), xo = co.getContext("2d");
      xa.drawImage(r[0], 0, 0, W, H); xb.drawImage(r[1], 0, 0, W, H);
      var da = xa.getImageData(0, 0, W, H).data, db = xb.getImageData(0, 0, W, H).data;
      var out = xo.createImageData(W, H), o = out.data, valid = 0, changed = 0, sum = 0;
      for (var i = 0; i < da.length; i += 4) {
        if (da[i + 3] < 20 || db[i + 3] < 20) continue;
        if (fmt === "jpeg" && da[i] + da[i + 1] + da[i + 2] < 6 && db[i] + db[i + 1] + db[i + 2] < 6) continue;
        var dr = da[i] - db[i], dg = da[i + 1] - db[i + 1], dbb = da[i + 2] - db[i + 2];
        var d = Math.sqrt(dr * dr + dg * dg + dbb * dbb) / 441.7;
        valid++; sum += d;
        if (d > 0.18) changed++;
        var col = ramp(Math.min(1, d * 2.2));
        o[i] = col[0]; o[i + 1] = col[1]; o[i + 2] = col[2]; o[i + 3] = Math.round(A.clamp(d * 3, 0, 1) * 235);
      }
      xo.putImageData(out, 0, 0);
      M.clearDiff();
      cmp.diff = L.imageOverlay(co.toDataURL("image/png"), [[s, w], [n, e]], { pane: "diff", opacity: 0.9 }).addTo(map);
      return { pct: valid ? (changed / valid) * 100 : 0, mean: valid ? (sum / valid) * 100 : 0, valid: valid };
    });
  };
})();
