/* ATLAS interface: layers, timeline, analysis, compare, insights */
(function () {
  "use strict";
  var A = window.ATLAS, G = A.Globe, M = A.Map;
  var UI = (A.UI = {});
  var $ = function (id) { return document.getElementById(id); };
  var body = document.body;
  var START = A.parse("2000-02-24");
  var S = { date: null, latest: null, atLatest: true, layerId: "sst", opacity: 0.85, events: true, quakes: true, mode: "globe", playing: false, token: 0, baseDate: null, ovDate: null };
  UI.state = S;
  var TEX_W = A.isSmall ? 2048 : 4096;

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "text") e.textContent = attrs[k];
      else if (k === "cls") e.className = attrs[k];
      else if (k === "style") e.setAttribute("style", attrs[k]);
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  UI.h = h;
  function clearEl(e) { while (e.firstChild) e.removeChild(e.firstChild); }
  var toastT;
  function toast(msg, ms) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove("show"); }, ms || 3200);
  }
  UI.toast = toast;
  function busy(on, msg) { var s = $("spinner"); s.textContent = msg || "loading imagery…"; s.classList.toggle("on", !!on); }
  function hhmm(d) { return d.toISOString().slice(11, 16) + " UTC"; }

  /* charts */
  if (window.Chart) {
    Chart.defaults.color = "#93a4c3";
    Chart.defaults.borderColor = "rgba(130,175,255,0.1)";
    Chart.defaults.font.family = "Inter, system-ui, sans-serif";
    Chart.defaults.font.size = 11;
    Chart.defaults.plugins.legend.labels.boxWidth = 10;
    Chart.defaults.plugins.legend.labels.boxHeight = 10;
    Chart.defaults.plugins.tooltip.backgroundColor = "rgba(4,10,24,.95)";
    Chart.defaults.plugins.tooltip.borderColor = "rgba(130,200,255,.3)";
    Chart.defaults.plugins.tooltip.borderWidth = 1;
    if (A.reducedMotion) Chart.defaults.animation = false;
  }
  var charts = {};
  function chart(id, cfg) {
    if (!window.Chart) return null;
    if (charts[id]) charts[id].destroy();
    var c = $(id);
    if (!c) return null;
    cfg.options = cfg.options || {};
    cfg.options.responsive = true;
    var ch = (charts[id] = new Chart(c, cfg));
    /* keep every chart sized to its box: panels resize, sheets snap, phones rotate */
    if (window.ResizeObserver && c.parentNode) {
      var raf = 0;
      var ro = new ResizeObserver(function () {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(function () {
          if (!c.isConnected || charts[id] !== ch) { ro.disconnect(); return; }
          if (c.parentNode.clientWidth > 0) ch.resize();
        });
      });
      ro.observe(c.parentNode);
    }
    return ch;
  }

  /* ---------- top toolbar ---------- */
  var ICONS = {
    earth: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    temp: '<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>',
    air: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7"/>',
    forest: '<path d="M12 3 6 12h4l-4 6h12l-4-6h4zM12 18v3"/>',
    water: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
    veg: '<path d="M5 19C5 11 11 5 20 5c0 9-6 15-14 15M5 19l7-7"/>',
    fire: '<path d="M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 3 3 5 1-2 1-5 0-9z"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>',
    night: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    events: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  };
  var TOOLS = [["earth", "Earth", "none"], ["temp", "Temperature", "lst"], ["air", "Air", "no2"], ["forest", "Forests", "forest"], ["water", "Water", "rain"], ["veg", "Vegetation", "ndvi"], ["fire", "Fire", "fire"], ["cloud", "Clouds", "cloud"], ["night", "Night", "night"], ["events", "Events", null]];
  function buildTools() {
    var nav = $("tools");
    TOOLS.forEach(function (t) {
      var b = h("button", { type: "button", cls: "tool", "data-tool": t[0], "aria-label": t[1] + " layer" });
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[t[0]] + "</svg>";
      b.appendChild(h("span", { text: t[1] }));
      b.addEventListener("click", function () {
        if (t[2]) { selectLayer(t[2]); if (!A.isMobile && !body.classList.contains("left-open")) openPanel("left-open"); }
        else {
          S.events = S.quakes = true;
          syncMarkers();
          renderOverlays();
          var n = (A.events || []).length, q = (A.quakes || []).length;
          toast(n + " open natural events and " + q + " M4.5+ earthquakes this week");
          openPanel("ins-open");
        }
      });
      nav.appendChild(b);
    });
  }
  function markTools() {
    var L0 = A.layer(S.layerId);
    document.querySelectorAll(".tool").forEach(function (b) {
      var t = TOOLS.filter(function (x) { return x[0] === b.dataset.tool; })[0];
      var on = t[2] ? (L0 && (L0.cat === t[0] || (t[0] === "earth" && L0.id === "none"))) : false;
      if (t[0] === "temp" && L0 && L0.cat === "temp") on = true;
      b.classList.toggle("on", !!on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  /* ---------- panels ---------- */
  var PANELS = ["left-open", "right-open", "ins-open", "cmp-open"];
  var PANEL_EL = { "left-open": "overlays", "right-open": "analysis", "ins-open": "insights", "cmp-open": "compare" };
  /* one panel at a time on phones, landscape phones and narrow desktop windows, so the globe stays visible */
  function exclusive() { return A.isCompact() || window.innerWidth < 1100; }
  function openPanel(cls, snap) {
    if (exclusive()) PANELS.forEach(function (p) { if (p !== cls) body.classList.remove(p); });
    else {
      if (cls === "ins-open") body.classList.remove("right-open");
      if (cls === "right-open") body.classList.remove("ins-open");
      if (cls === "cmp-open") body.classList.remove("left-open");
      if (cls === "left-open") body.classList.remove("cmp-open");
    }
    var was = body.classList.contains(cls);
    body.classList.add(cls);
    closeMenu();
    if (A.isMobile) Sheet.set($(PANEL_EL[cls]), snap || (was ? Sheet.get($(PANEL_EL[cls])) : "half") || "half");
    if (cls === "ins-open") renderInsights();
  }
  UI.openPanel = openPanel;
  document.querySelectorAll("[data-close]").forEach(function (b) {
    b.addEventListener("click", function () { body.classList.remove(b.dataset.close); });
  });

  /* ---------- bottom sheets (portrait phones and tablets): peek, half, full ---------- */
  var Sheet = (function () {
    var cls = {};
    Object.keys(PANEL_EL).forEach(function (k) { cls[PANEL_EL[k]] = k; });
    function metrics(p) {
      var H = p.offsetHeight || window.innerHeight * 0.6;
      var head = p.querySelector(".panel-h");
      var peek = Math.min(H, (head ? head.offsetHeight : 60) + 18);
      var half = Math.min(H, Math.max(peek + 80, Math.round(H * 0.55)));
      return { H: H, peek: peek, half: half, full: H };
    }
    function visibleFor(p, s) { var m = metrics(p); return m[s] || m.half; }
    function apply(p, visible, animate) {
      var m = metrics(p);
      p.style.transition = animate === false ? "none" : "";
      p.style.setProperty("--sy", Math.round(m.H - A.clamp(visible, 0, m.H)) + "px");
    }
    function set(p, s) {
      if (!p) return;
      p.dataset.snap = s;
      apply(p, visibleFor(p, s));
    }
    function get(p) { return p && p.dataset.snap; }
    function relayout() {
      if (!A.isMobile) return;
      Object.keys(cls).forEach(function (id) { var p = $(id); if (p.dataset.snap) { apply(p, visibleFor(p, p.dataset.snap), false); requestAnimationFrame(function () { requestAnimationFrame(function () { p.style.transition = ""; }); }); } });
    }
    Object.keys(cls).forEach(function (id) {
      var p = $(id), head = p.querySelector(".panel-h"), grab = p.querySelector(".grab"), drag = null;
      function start(e) {
        if (!A.isMobile || e.target.closest("button, a, input, select")) return;
        var m = metrics(p);
        drag = { y: e.clientY, v0: visibleFor(p, p.dataset.snap || "half"), t: performance.now(), last: e.clientY, lt: performance.now(), vel: 0, moved: 0, m: m, id: e.pointerId, el: e.currentTarget };
        e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
      }
      function move(e) {
        if (!drag || e.pointerId !== drag.id) return;
        var dy = e.clientY - drag.y, now = performance.now();
        drag.moved = Math.max(drag.moved, Math.abs(dy));
        drag.vel = (e.clientY - drag.last) / Math.max(1, now - drag.lt);
        drag.last = e.clientY; drag.lt = now;
        if (drag.moved > 4) apply(p, drag.v0 - dy, false);
      }
      function end(e) {
        if (!drag || e.pointerId !== drag.id) return;
        var d = drag, m = d.m;
        drag = null;
        var order = ["peek", "half", "full"], cur = d.v0 - (e.clientY - d.y);
        if (d.moved <= 4) { set(p, p.dataset.snap === "full" ? "half" : p.dataset.snap === "half" ? "full" : "half"); return; }
        if (cur < m.peek * 0.6 || (d.vel > 0.9 && p.dataset.snap === "peek")) { body.classList.remove(cls[id]); p.style.transition = ""; return; }
        var best = "half";
        if (Math.abs(d.vel) > 0.6) {
          var i = order.indexOf(p.dataset.snap || "half");
          best = order[A.clamp(i + (d.vel > 0 ? -1 : 1), 0, 2)];
        } else {
          var bd = 1e9;
          order.forEach(function (s) { var dd = Math.abs(m[s] - cur); if (dd < bd) { bd = dd; best = s; } });
        }
        set(p, best);
      }
      [head, grab].forEach(function (el) {
        if (!el) return;
        el.addEventListener("pointerdown", start);
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", end);
        el.addEventListener("pointercancel", end);
      });
    });
    window.addEventListener("resize", A.debounce(relayout, 120));
    return { set: set, get: get, relayout: relayout };
  })();
  UI.Sheet = Sheet;

  /* ---------- compact top bar: expanding search and menu ---------- */
  function closeMenu() {
    body.classList.remove("menu-open");
    $("menuBtn").setAttribute("aria-expanded", "false");
  }
  $("menuBtn").addEventListener("click", function () {
    var open = !body.classList.contains("menu-open");
    body.classList.toggle("menu-open", open);
    $("menuBtn").setAttribute("aria-expanded", open ? "true" : "false");
    if (open) closeSearchBar();
  });
  $("rtools").addEventListener("click", function (e) {
    if (e.target.closest(".ibtn") && A.isCompact()) closeMenu();
  });
  document.addEventListener("pointerdown", function (e) {
    if (body.classList.contains("menu-open") && !e.target.closest("#rtools, #menuBtn")) closeMenu();
  });
  function closeSearchBar() {
    body.classList.remove("search-open");
    $("qBtn").setAttribute("aria-expanded", "false");
    $("qBtn").setAttribute("aria-label", "Search places");
  }
  $("qBtn").addEventListener("click", function () {
    if (body.classList.contains("search-open")) { closeSearchBar(); return; }
    closeMenu();
    body.classList.add("search-open");
    $("qBtn").setAttribute("aria-expanded", "true");
    $("qBtn").setAttribute("aria-label", "Close search");
    setTimeout(function () { $("q").focus(); }, 30);
  });

  /* ---------- compact timeline ---------- */
  function setTlOpen(open) {
    body.classList.toggle("tl-open", open);
    $("tlMore").setAttribute("aria-expanded", open ? "true" : "false");
    $("tlMore").setAttribute("aria-label", open ? "Hide date slider" : "Show date slider");
  }
  $("tlMore").addEventListener("click", function () { setTlOpen(!body.classList.contains("tl-open")); });
  document.querySelector(".tl-date").addEventListener("click", function () { if (A.isCompact()) setTlOpen(!body.classList.contains("tl-open")); });
  (function trackTimeline() {
    var tl = $("timeline");
    function upd() { document.documentElement.style.setProperty("--tl-h", tl.offsetHeight + "px"); Sheet.relayout(); }
    upd();
    if (window.ResizeObserver) new ResizeObserver(upd).observe(tl);
    else window.addEventListener("resize", upd);
  })();

  /* ---------- overlays panel ---------- */
  var legendCache = {};
  function legendFor(L0, wrap) {
    var bar = h("div", { cls: "legend-bar" }), ticks = h("div", { cls: "legend-ticks" }), unit = h("div", { cls: "legend-unit" });
    wrap.appendChild(bar); wrap.appendChild(ticks); wrap.appendChild(unit);
    function fallback() {
      var lg = L0.legend;
      bar.style.background = "linear-gradient(90deg," + lg.stops.join(",") + ")";
      clearEl(ticks);
      ticks.appendChild(h("span", { text: lg.lo })); ticks.appendChild(h("span", { text: lg.hi }));
      unit.textContent = lg.unit;
    }
    if (!L0.legend) { wrap.removeChild(bar); return; }
    fallback();
    if (L0.hansen) return;
    var id = A.gibsId(L0, S.date || A.todayUTC());
    var p = legendCache[id] || (legendCache[id] = A.colormap(id));
    p.then(function (cm) {
      L0.cm = cm;
      bar.style.background = A.cmGradient(cm);
      var first = cm.entries[0].label, last = cm.entries[cm.entries.length - 1].label;
      if (first && last && first.length < 22 && last.length < 22) {
        clearEl(ticks);
        ticks.appendChild(h("span", { text: first })); ticks.appendChild(h("span", { text: last }));
      }
      unit.textContent = (cm.unit || L0.legend.unit) + " · GIBS colormap";
    }).catch(function () { legendCache[id] = null; unit.textContent = L0.legend.unit + " · descriptive scale"; });
  }
  function opacityRow() {
    var r = h("input", { type: "range", min: "0", max: "100", value: String(Math.round(S.opacity * 100)), "aria-label": "Layer opacity" });
    var v = h("span", { text: Math.round(S.opacity * 100) + "%" });
    r.style.setProperty("--p", r.value + "%");
    r.addEventListener("input", function () {
      S.opacity = r.value / 100;
      v.textContent = r.value + "%";
      r.style.setProperty("--p", r.value + "%");
      G.setOpacity(S.opacity);
      M.setOpacity(S.opacity);
    });
    return h("div", { cls: "range" }, [h("span", { text: "Opacity" }), r, v]);
  }
  function renderOverlays() {
    var list = $("ovList");
    clearEl(list);
    ["Climate", "Air", "Land", "Water"].forEach(function (g) {
      var sec = h("div", { cls: "group" }, [h("h3", { text: g })]);
      A.LAYERS.filter(function (l) { return l.group === g; }).forEach(function (L0) {
        var on = L0.id === S.layerId;
        var inp = h("input", { type: "radio", name: "layer", value: L0.id });
        inp.checked = on;
        inp.addEventListener("change", function () { selectLayer(L0.id); });
        var opt = h("div", { cls: "opt" + (on ? " on" : "") }, [
          h("label", {}, [inp, h("span", { cls: "nm" }, [L0.name, h("small", { text: L0.sub })])]),
        ]);
        if (on) {
          var more = h("div", { cls: "more" });
          legendFor(L0, more);
          if (L0.id !== "none") more.appendChild(opacityRow());
          more.appendChild(h("p", { cls: "sci", text: L0.sci }));
          more.appendChild(h("dl", { cls: "meta" }, [
            h("dt", { text: "Satellite" }), h("dd", { text: L0.sat }),
            h("dt", { text: "Instrument" }), h("dd", { text: L0.inst }),
            h("dt", { text: "Resolution" }), h("dd", { text: L0.res }),
            h("dt", { text: "Data date" }), h("dd", { id: "dataDate", text: S.ovDate ? S.ovDate : "loading…" }),
            h("dt", { text: "Source" }), h("dd", { text: L0.credit || (L0.id === "none" ? A.baseFor(S.date || A.todayUTC()).id : A.gibsId(L0, S.date || A.todayUTC())) }),
          ]));
          more.appendChild(h("div", { id: "ovNote" }));
          opt.appendChild(more);
        }
        sec.appendChild(opt);
      });
      list.appendChild(sec);
    });
    /* events group */
    var ev = h("div", { cls: "group" }, [h("h3", { text: "Events" })]);
    [["events", "Natural events", "NASA EONET, open now", "eonet"], ["quakes", "Earthquakes M4.5+", "USGS, past 7 days", "usgs"]].forEach(function (x) {
      var cb = h("input", { type: "checkbox" });
      cb.checked = S[x[0]];
      cb.addEventListener("change", function () { S[x[0]] = cb.checked; syncMarkers(); renderOverlays(); });
      var src = A.sources[x[3]] || {};
      var opt = h("div", { cls: "opt" + (S[x[0]] ? " on" : "") }, [
        h("label", {}, [cb, h("span", { cls: "nm" }, [x[1], h("small", { text: x[2] + (src.msg ? " · " + src.msg : "") })])]),
      ]);
      var more = h("div", { cls: "more" });
      if (x[0] === "events") {
        var cats = {};
        (A.events || []).forEach(function (e) { cats[e.cat] = (cats[e.cat] || 0) + 1; });
        var ul = h("ul", { cls: "evlist" });
        Object.keys(cats).forEach(function (c) {
          var k = A.EVCAT[c] || A.EVCAT.manmade;
          ul.appendChild(h("li", { style: "color:" + k.c }, [h("i"), h("span", { style: "color:var(--text)", text: k.n }), h("b", { style: "color:var(--text)", text: String(cats[c]) })]));
        });
        more.appendChild(ul);
        more.appendChild(h("p", { cls: "sci", text: "The Earth Observatory Natural Event Tracker links each event to its source (InciWeb, JTWC, Smithsonian GVP and others). Storm tracks are drawn from their reported positions." }));
      } else {
        more.appendChild(h("div", { cls: "legend-bar", style: "background:linear-gradient(90deg,#ffd34a,#ffb347,#ff4d5e)" }));
        more.appendChild(h("div", { cls: "legend-ticks" }, [h("span", { text: "M4.5" }), h("span", { text: "M5" }), h("span", { text: "M6+" })]));
        more.appendChild(h("p", { cls: "sci", text: "Point size grows with magnitude; rings pulse to show live seismic activity reported by the USGS National Earthquake Information Center." }));
      }
      if (src.state === "fail") more.appendChild(h("button", { type: "button", cls: "retry", text: "Retry", onclick: function () { (x[0] === "events" ? loadEvents : loadQuakes)(); } }));
      opt.appendChild(more);
      ev.appendChild(opt);
    });
    list.appendChild(ev);
    markTools();
  }
  function setDataDate(txt, note, warn, retry) {
    var d = $("dataDate");
    if (d) d.textContent = txt;
    var n = $("ovNote");
    if (n) {
      clearEl(n);
      if (note) n.appendChild(h("p", { cls: "note" + (warn ? "" : " ok"), text: note }));
      if (retry) n.appendChild(h("button", { type: "button", cls: "retry", text: "Retry", onclick: retry }));
    }
  }

  function selectLayer(id) {
    if (S.layerId === id && S.ovDate) { renderOverlays(); return; }
    S.layerId = id;
    S.ovDate = null;
    renderOverlays();
    loadOverlay();
    if (S.lastPick) layerValue(S.lastPick.lat, S.lastPick.lon);
    var sel = $("cmpLayer");
    if (sel) sel.value = id;
  }
  UI.selectLayer = selectLayer;

  /* ---------- imagery ---------- */
  var baseMem = {};
  function bitmapCanvas(bmp) {
    var c = document.createElement("canvas");
    c.width = TEX_W; c.height = TEX_W / 2;
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    return c;
  }
  function texW() { return S.playing ? (A.isSmall ? 1024 : 2048) : TEX_W; }

  function loadBase(date, latest) {
    var b = A.baseFor(date), key = b.id + A.fmt(date) + texW();
    if (baseMem[key]) { applyBase(baseMem[key], b); return Promise.resolve(baseMem[key]); }
    var W = texW();
    var p = latest ? A.findLatest(b.id, date, 10, W, W / 2, "jpeg") : A.findLatest(b.id, date, 3, W, W / 2, "jpeg");
    return p.then(function (r) {
      if (!r) throw new Error("No true colour imagery near this date");
      var c = bitmapCanvas(r.bitmap);
      var v = { canvas: c, date: r.date };
      var keys = Object.keys(baseMem);
      if (keys.length > 3) delete baseMem[keys[0]];
      baseMem[key] = v;
      applyBase(v, b);
      return v;
    });
  }
  function applyBase(v, b) {
    G.setBase(v.canvas);
    S.baseDate = A.fmt(v.date);
    S.baseName = b.name;
    timelineSub();
  }

  var hansenP = null;
  function loadOverlay() {
    var tok = ++S.token, L0 = A.layer(S.layerId), date = S.date;
    timelineSub();
    if (S.mode === "map") M.setLayers(date, L0, S.opacity, S.atLatest && S.ovFound && L0 && S.ovFound.id === L0.id ? S.ovFound.date : null);
    if (!L0 || L0.id === "none") { G.setOverlay(null); S.ovDate = S.baseDate || "—"; setDataDate(S.ovDate); A.setSource("overlay", "ok"); return Promise.resolve(); }
    if (date < A.parse(L0.start)) {
      G.setOverlay(null);
      S.ovDate = "—";
      setDataDate("—", "This layer starts " + A.pretty(A.parse(L0.start)) + ". Move the timeline forward.", true);
      A.setSource("overlay", "ok");
      return Promise.resolve();
    }
    if (S.mode !== "globe" || !G.ok) {
      S.ovDate = L0.period === "static5" ? A.gibsId(L0, date).slice(-4) : L0.hansen ? "2001–2024" : A.fmt(A.snapDate(L0, date));
      setDataDate(S.ovDate, "Showing map tiles for this date.");
      timelineSub();
      A.setSource("overlay", "ok", L0.name);
      return Promise.resolve();
    }
    busy(true, "loading " + L0.name.toLowerCase() + "…");
    A.setSource("overlay", "load");
    var W = texW(), p;
    if (L0.hansen) {
      p = (hansenP = hansenP || A.hansenCanvas(3, A.isMobile ? 2048 : 4096).catch(function (e) { hansenP = null; throw e; })).then(function (c) { return { canvas: c, label: "2001–2024 (cumulative)" }; });
    } else if (L0.period === "static5") {
      p = A.gibsBitmap(A.gibsId(L0, date), null, W, W / 2, null, "png").then(function (bmp) { return bmp ? { canvas: bitmapCanvas(bmp), label: A.gibsId(L0, date).slice(-4) + " edition" } : null; });
    } else {
      var back = S.atLatest ? 10 : L0.period === "8day" ? 2 : 4;
      var from = S.atLatest && S.latest ? A.addDays(S.latest, 1) : date;
      p = A.findLatest(A.gibsId(L0, date), from, back, W, W / 2, "png", L0).then(function (r) {
        if (r) S.ovFound = { id: L0.id, date: r.date };
        return r ? { canvas: bitmapCanvas(r.bitmap), label: A.fmt(r.date), date: r.date } : null;
      });
    }
    return p.then(function (r) {
      if (tok !== S.token) return;
      busy(false);
      A.setSource("overlay", "ok", L0.name);
      if (!r) {
        G.setOverlay(null);
        S.ovDate = "no data";
        var msg = L0.id === "night" ? "Night lights are not processed for this date yet. Try a date a few weeks or months back." :
          L0.id === "ndvi" ? "No NDVI composite for this period. Older years can be empty in this service; try another date." :
          "No data for this date or the days before it. Try another date.";
        setDataDate("no data", msg, true);
        timelineSub();
        return;
      }
      S.ovDate = r.label;
      G.setOverlay(r.canvas, S.opacity);
      var near = r.date && A.fmt(r.date) !== A.fmt(A.snapDate(L0, date)) && !S.atLatest;
      setDataDate(r.label, near ? "Nearest available: " + r.label + "." : L0.period === "8day" ? "8-day composite starting " + r.label + "." : "", false);
      timelineSub();
    }).catch(function (e) {
      if (tok !== S.token) return;
      busy(false);
      A.setSource("overlay", "fail", "unavailable");
      setDataDate("error", "Could not load this layer (" + (e.message || "network error") + ").", true, function () { loadOverlay(); });
      toast("Layer failed to load. Use Retry in the Overlays panel.");
    });
  }
  UI.refreshLayers = function () {
    if (S.mode === "map") M.setLayers(S.date, A.layer(S.layerId), S.opacity);
    syncMarkers();
  };
  function syncMarkers() {
    G.showEvents(S.events);
    G.showQuakes(S.quakes);
    if (M.ready) { M.setEvents(A.events || [], S.events); M.setQuakes(A.quakes || [], S.quakes); }
  }

  /* ---------- timeline ---------- */
  var range = $("tlRange");
  function dayIndex(d) { return Math.round((d - START) / A.DAY); }
  function setRangeFill() { range.style.setProperty("--p", ((range.value / range.max) * 100).toFixed(2) + "%"); }
  function timelineSub() {
    var L0 = A.layer(S.layerId);
    $("tlDate").textContent = S.date ? A.pretty(S.date) : "—";
    var parts = [];
    if (S.baseName) parts.push(S.baseName.replace(" true colour", "") + " " + (S.baseDate || ""));
    if (L0 && L0.id !== "none") parts.push(L0.name + ": " + (S.ovDate || "…"));
    if (A.isCompact()) {
      /* the compact bar has room for one short fact: the data date of what is on screen */
      var d = L0 && L0.id !== "none" ? S.ovDate : S.baseDate;
      $("tlSub").textContent = (S.atLatest ? "Latest" : "Data") + (d ? " · " + d : "");
    } else $("tlSub").textContent = (S.atLatest ? "LATEST · " : "") + parts.join(" · ");
  }
  function buildTimeline() {
    range.min = 0;
    range.max = dayIndex(S.latest);
    range.value = S.date ? Math.min(dayIndex(S.date), +range.max) : range.max;
    setRangeFill();
    buildTicks();
  }
  /* year labels sit where their date falls on the slider, so the spacing matches real time */
  function buildTicks() {
    var ticks = $("tlTicks");
    clearEl(ticks);
    if (!S.latest) return;
    var total = dayIndex(S.latest);
    if (total <= 0) return;
    var wide = (ticks.clientWidth || range.clientWidth || 600) >= 460;
    var step = wide ? 5 : 10, gap = wide ? 0.07 : 0.12;
    var add = function (label, idx, now) {
      var f = idx / total;
      var t = h("button", { type: "button", cls: "tick" + (now ? " now" : ""), text: label, "aria-label": now ? "Jump to latest" : "Jump to " + label,
        onclick: function () { if (now) { $("latestBtn").click(); return; } range.value = idx; range.dispatchEvent(new Event("input")); } });
      t.style.left = "calc(9px + (100% - 18px) * " + f.toFixed(4) + ")";
      ticks.appendChild(t);
    };
    for (var y = 2000; y <= S.latest.getUTCFullYear(); y += step) {
      var idx = Math.max(0, dayIndex(A.parse(y + "-01-01")));
      if (1 - idx / total < gap) continue;
      add(String(y), idx, false);
    }
    add("Now", total, true);
  }
  window.addEventListener("resize", A.debounce(buildTicks, 200));
  $("tlMore") && $("tlMore").addEventListener("click", function () { setTimeout(buildTicks, 60); });
  var reload = A.debounce(function () { loadAll(false); }, 450);
  range.addEventListener("input", function () {
    stopPlay();
    S.date = A.addDays(START, +range.value);
    S.atLatest = +range.value >= +range.max;
    setRangeFill();
    timelineSub();
    reload();
  });
  function setDate(d, latest) {
    S.date = d;
    S.atLatest = !!latest;
    range.value = dayIndex(d);
    setRangeFill();
    timelineSub();
  }
  function loadAll(latest) {
    var tasks = [];
    if (S.mode === "globe" && G.ok) tasks.push(loadBase(S.date, latest).catch(function () { toast("No true colour imagery near " + A.pretty(S.date)); }));
    tasks.push(loadOverlay());
    return Promise.all(tasks);
  }
  $("latestBtn").addEventListener("click", function () {
    stopPlay();
    var newest = A.addDays(A.todayUTC(), -1);
    if (S.baseDate == null && newest > S.latest) { S.latest = newest; buildTimeline(); }
    setDate(S.latest, true);
    loadAll(true);
  });
  function stopPlay() {
    if (!S.playing) return;
    S.playing = false;
    var b = $("playBtn");
    b.setAttribute("aria-label", "Play");
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>';
  }
  function playStep() {
    if (!S.playing) return;
    var st = $("tlStep").value;
    var n = st === "day" ? A.addDays(S.date, 1) : st === "month" ? A.addMonths(S.date, 1) : A.addMonths(S.date, 12);
    if (n > S.latest) { stopPlay(); toast("Reached the latest imagery"); return; }
    setDate(n, n >= S.latest);
    var t0 = performance.now();
    loadAll(false).then(function () {
      setTimeout(playStep, Math.max(250, 900 - (performance.now() - t0)));
    });
  }
  $("playBtn").addEventListener("click", function () {
    if (S.playing) { stopPlay(); loadAll(S.atLatest); return; }
    if (S.atLatest) {
      var st = $("tlStep").value;
      setDate(st === "day" ? A.addDays(S.latest, -30) : st === "month" ? A.addMonths(S.latest, -24) : A.parse("2001-" + A.fmt(S.latest).slice(5)), false);
    }
    S.playing = true;
    var b = $("playBtn");
    b.setAttribute("aria-label", "Pause");
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
    loadAll(false).then(function () { setTimeout(playStep, 600); });
  });

  /* ---------- globe / map mode ---------- */
  function setMode(mode) {
    if (mode === S.mode) return;
    if (mode === "map" && !M.init()) { toast("The 2D map library did not load. Check your connection."); return; }
    S.mode = mode;
    body.classList.toggle("mode-map", mode === "map");
    $("mGlobe").classList.toggle("on", mode === "globe");
    $("mMap").classList.toggle("on", mode === "map");
    $("mGlobe").setAttribute("aria-pressed", mode === "globe");
    $("mMap").setAttribute("aria-pressed", mode === "map");
    G.active = mode === "globe";
    if (mode === "map") {
      if (G.ok) {
        var v = G.view();
        M.map.setView([A.clamp(v.lat, -70, 70), v.lon], A.clamp(Math.round(9 - v.dist * 1.6), 2, 8), { animate: false });
      }
      setTimeout(M.invalidate, 50);
      if (S.lastPick) M.setMarker(S.lastPick.lat, S.lastPick.lon);
      syncMarkers();
      loadOverlay();
    } else {
      if (M.inCompare()) M.exitCompare(true);
      body.classList.remove("cmp-open");
      if (M.ready && G.ok) { var c = M.center(); G.flyTo(c.lat, c.lon); }
      loadAll(S.atLatest);
    }
  }
  UI.setMode = setMode;
  $("mGlobe").addEventListener("click", function () { setMode("globe"); });
  $("mMap").addEventListener("click", function () { setMode("map"); });

  /* ---------- search ---------- */
  var q = $("q"), qres = $("qres");
  function closeSearch() { qres.classList.remove("open"); clearEl(qres); }
  function goPlace(r) {
    closeSearch();
    q.value = r.name;
    q.blur();
    closeSearchBar();
    flyTo(r.latitude, r.longitude, 2.0, 8);
    analyse(r.latitude, r.longitude, { name: r.name, sub: [r.admin1, r.country].filter(Boolean).join(", ") }, true);
  }
  var doSearch = A.debounce(function () {
    var v = q.value.trim();
    if (v.length < 2) { closeSearch(); return; }
    A.geocode(v).then(function (rs) {
      clearEl(qres);
      if (!rs.length) qres.appendChild(h("li", {}, [h("button", { type: "button", text: "No places found" })]));
      rs.forEach(function (r) {
        qres.appendChild(h("li", { role: "option" }, [h("button", { type: "button", onclick: function () { goPlace(r); } }, [r.name, h("small", { text: [r.admin1, r.country].filter(Boolean).join(", ") + " · " + r.latitude.toFixed(2) + ", " + r.longitude.toFixed(2) })])]));
      });
      qres.classList.add("open");
      UI._first = rs[0];
    }).catch(function () {
      clearEl(qres);
      qres.appendChild(h("li", {}, [h("button", { type: "button", text: "Search unavailable. Tap to retry.", onclick: doSearch })]));
      qres.classList.add("open");
    });
  }, 320);
  q.addEventListener("input", doSearch);
  q.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && UI._first) goPlace(UI._first);
    if (e.key === "Escape") { closeSearch(); if (body.classList.contains("search-open")) { closeSearchBar(); $("qBtn").focus(); } }
    if (e.key === "ArrowDown") { var b = qres.querySelector("button"); if (b) { b.focus(); e.preventDefault(); } }
  });
  qres.addEventListener("keydown", function (e) {
    var bs = Array.prototype.slice.call(qres.querySelectorAll("button")), i = bs.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && i < bs.length - 1) { bs[i + 1].focus(); e.preventDefault(); }
    if (e.key === "ArrowUp") { (i > 0 ? bs[i - 1] : q).focus(); e.preventDefault(); }
    if (e.key === "Escape") { closeSearch(); q.focus(); }
  });
  document.addEventListener("pointerdown", function (e) { if (!e.target.closest(".search")) closeSearch(); });

  function flyTo(lat, lon, gd, mz) {
    if (S.mode === "globe" && G.ok) G.flyTo(lat, lon, gd);
    else M.flyTo(lat, lon, mz);
  }

  /* ---------- event popup ---------- */
  function showEvent(d, kind, x, y) {
    var pop = $("pop"), pb = $("popBody");
    clearEl(pb);
    if (kind === "quake") {
      var col = d.mag >= 6 ? "#ff4d5e" : d.mag >= 5 ? "#ffb347" : "#ffd34a";
      pb.appendChild(h("span", { cls: "tag", style: "color:" + col, text: "Earthquake · M" + d.mag.toFixed(1) }));
      pb.appendChild(h("h4", { text: d.place || "Earthquake" }));
      pb.appendChild(h("p", { text: new Date(d.time).toUTCString().replace("GMT", "UTC") }));
      pb.appendChild(h("p", { text: "Depth " + Math.round(d.depth) + " km · " + d.lat.toFixed(2) + ", " + d.lon.toFixed(2) + (d.tsunami ? " · tsunami flag" : "") }));
      pb.appendChild(h("p", {}, [h("a", { href: d.url, target: "_blank", rel: "noopener", text: "USGS event page ↗" })]));
    } else {
      var c = A.EVCAT[d.cat] || A.EVCAT.manmade;
      pb.appendChild(h("span", { cls: "tag", style: "color:" + c.c, text: c.n }));
      pb.appendChild(h("h4", { text: d.title }));
      pb.appendChild(h("p", { text: "Last update " + (d.date ? A.pretty(new Date(d.date)) : "—") + (d.mag ? " · " + d.mag : "") }));
      pb.appendChild(h("p", { text: d.lat.toFixed(2) + ", " + d.lon.toFixed(2) + (d.srcId ? " · source " + d.srcId : "") }));
      if (d.link) pb.appendChild(h("p", {}, [h("a", { href: d.link, target: "_blank", rel: "noopener", text: "Details ↗" })]));
    }
    pb.appendChild(h("button", { type: "button", cls: "btn", style: "margin-top:8px;width:100%", text: "Analyse this place", onclick: function () { pop.classList.remove("open"); analyse(d.lat, d.lon); } }));
    pop.style.left = A.clamp(x + 14, 8, window.innerWidth - 300) + "px";
    pop.style.top = A.clamp(y - 40, 70, window.innerHeight - 300) + "px";
    pop.classList.add("open");
    $("popX").focus();
  }
  UI.showEvent = showEvent;
  $("popX").addEventListener("click", function () { $("pop").classList.remove("open"); });

  /* ---------- region analysis ---------- */
  var anTok = 0;
  function card(title, src, kids) {
    return h("div", { cls: "card" }, [h("h4", {}, [title, src ? h("span", { text: src }) : null])].concat(kids || []));
  }
  function skel(n) { var a = []; for (var i = 0; i < (n || 2); i++) a.push(h("div", { cls: "skel", style: "width:" + (60 + Math.random() * 40) + "%" })); return a; }
  function fail(el, msg, retry) {
    clearEl(el);
    el.appendChild(h("p", { cls: "err", text: msg }));
    if (retry) el.appendChild(h("button", { type: "button", cls: "retry", text: "Retry", onclick: retry }));
  }

  var analyse = A.debounce(function (lat, lon, known) { runAnalysis(lat, lon, known); }, 350);
  UI.analyse = function (lat, lon, known) { analyse(lat, lon, known); };

  function runAnalysis(lat, lon, known, quiet) {
    lon = ((lon + 540) % 360) - 180;
    var tok = ++anTok;
    S.lastPick = { lat: lat, lon: lon, known: known };
    G.setMarker(lat, lon);
    if (M.ready) M.setMarker(lat, lon);
    if (!quiet) { $("pop").classList.remove("open"); openPanel("right-open"); }
    var b = $("anBody");
    clearEl(b);
    var place = h("div", { cls: "place" }, [h("h3", { text: known ? known.name : "Locating…" }), h("p", { text: (known && known.sub ? known.sub + " · " : "") + Math.abs(lat).toFixed(3) + "°" + (lat >= 0 ? "N" : "S") + ", " + Math.abs(lon).toFixed(3) + "°" + (lon >= 0 ? "E" : "W") })]);
    b.appendChild(place);
    var wx = h("div", {}, skel(2)), aq = h("div", {}, skel(3)), lv = h("div", { id: "layerVal" }, skel(1)), cl = h("div", {}, skel(4));
    b.appendChild(card("Weather now", "Open-Meteo", [wx]));
    b.appendChild(card("Air quality", "Open-Meteo · CAMS", [aq]));
    b.appendChild(card("Current layer here", "NASA GIBS", [lv]));
    b.appendChild(card("Climate since 1950", "ERA5 via Open-Meteo", [cl]));

    if (!known) A.placeName(lat, lon).then(function (p) {
      if (tok !== anTok) return;
      place.firstChild.textContent = p.name;
      place.lastChild.textContent = (p.sub ? p.sub + " · " : "") + Math.abs(lat).toFixed(3) + "°" + (lat >= 0 ? "N" : "S") + ", " + Math.abs(lon).toFixed(3) + "°" + (lon >= 0 ? "E" : "W");
    }).catch(function () { if (tok === anTok) place.firstChild.textContent = "Selected point"; });

    function doWx() {
      A.weather(lat, lon).then(function (j) {
        if (tok !== anTok) return;
        var c = j.current || {}, u = j.current_units || {};
        clearEl(wx);
        wx.appendChild(h("div", { cls: "kv" }, [
          h("div", {}, [h("b", { text: c.temperature_2m != null ? c.temperature_2m.toFixed(1) + "°" : "—" }), h("small", { text: "Air temp, °C" })]),
          h("div", {}, [h("b", { text: c.relative_humidity_2m != null ? c.relative_humidity_2m + "%" : "—" }), h("small", { text: "Humidity" })]),
          h("div", {}, [h("b", { text: c.wind_speed_10m != null ? Math.round(c.wind_speed_10m) + "" : "—" }), h("small", { text: "Wind, " + (u.wind_speed_10m || "km/h") })]),
          h("div", {}, [h("b", { text: c.precipitation != null ? c.precipitation + "" : "—" }), h("small", { text: "Precip, " + (u.precipitation || "mm") })]),
          h("div", {}, [h("b", { text: c.cloud_cover != null ? c.cloud_cover + "%" : "—" }), h("small", { text: "Cloud cover" })]),
          h("div", {}, [h("b", { text: j.elevation != null ? Math.round(j.elevation) + "" : "—" }), h("small", { text: "Elevation, m" })]),
        ]));
        wx.appendChild(h("p", { cls: "src", text: "Model time " + (c.time || "").replace("T", " ") + " local (" + (j.timezone_abbreviation || j.timezone || "") + ")" }));
      }).catch(function () { if (tok === anTok) fail(wx, "Weather is unavailable right now.", doWx); });
    }
    function doAq() {
      A.air(lat, lon).then(function (j) {
        if (tok !== anTok) return;
        var c = j.current || {}, cat = A.aqiCat(c.us_aqi);
        clearEl(aq);
        aq.appendChild(h("div", { cls: "aqi" }, [
          h("div", { cls: "ring", style: "color:" + cat.c }, [h("span", { text: c.us_aqi != null ? String(Math.round(c.us_aqi)) : "—" })]),
          h("p", {}, [h("strong", { text: cat.t }), "US AQI, current hour"]),
        ]));
        var f = function (v) { return v == null ? "—" : v < 10 ? v.toFixed(1) : String(Math.round(v)); };
        aq.appendChild(h("div", { cls: "kv" }, [
          h("div", {}, [h("b", { text: f(c.pm2_5) }), h("small", { text: "PM2.5 µg/m³" })]),
          h("div", {}, [h("b", { text: f(c.pm10) }), h("small", { text: "PM10 µg/m³" })]),
          h("div", {}, [h("b", { text: f(c.nitrogen_dioxide) }), h("small", { text: "NO₂ µg/m³" })]),
          h("div", {}, [h("b", { text: f(c.ozone) }), h("small", { text: "O₃ µg/m³" })]),
          h("div", {}, [h("b", { text: f(c.carbon_monoxide) }), h("small", { text: "CO µg/m³" })]),
        ]));
        var hr = j.hourly || {};
        if (hr.time && hr.time.length) {
          var id = "aqChart" + tok;
          aq.appendChild(h("div", { cls: "chartbox", style: "height:140px;margin-top:10px" }, [h("canvas", { id: id, role: "img", "aria-label": "US AQI forecast for the next 3 days" })]));
          chart.call(null, id, {
            type: "line",
            data: { labels: hr.time.map(function (t) { return t.slice(5, 13).replace("T", " ") + "h"; }), datasets: [{ label: "US AQI", data: hr.us_aqi, borderColor: "#46d3ff", backgroundColor: "rgba(70,211,255,.12)", fill: true, pointRadius: 0, borderWidth: 1.6, tension: 0.35, segment: { borderColor: function (ctx) { return A.aqiCat(ctx.p1.parsed.y).c; } } }] },
            options: { maintainAspectRatio: false, plugins: { legend: { display: false }, title: { display: true, text: "US AQI forecast, next 3 days", align: "start", color: "#93a4c3", font: { size: 11, weight: "500" } } }, scales: { x: { ticks: { maxTicksLimit: 6, maxRotation: 0 }, grid: { display: false } }, y: { beginAtZero: true, ticks: { maxTicksLimit: 4 } } } },
          });
        }
      }).catch(function () { if (tok === anTok) fail(aq, "Air quality is unavailable right now.", doAq); });
    }
    function doClimate() {
      A.climate(lat, lon).then(function (r) {
        if (tok !== anTok) return;
        clearEl(cl);
        var ys = r.years;
        if (ys.length < 10) { fail(cl, "Not enough complete years of reanalysis data here."); return; }
        var x = ys.map(function (d) { return d.year; }), t = ys.map(function (d) { return d.temp; }), p = ys.map(function (d) { return d.precip; });
        var ft = A.lsq(x, t), fp = A.lsq(x, p);
        var base = ys.filter(function (d) { return d.year < 1960; }), recent = ys.slice(-10);
        var mean = function (a, k) { return a.reduce(function (s, d) { return s + d[k]; }, 0) / a.length; };
        var since = base.length ? mean(recent, "temp") - mean(base, "temp") : null;
        var dec = ft.m * 10, pdec = (fp.m * 10 / mean(ys, "precip")) * 100;
        var sgn = function (v, d) { return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(d); };
        cl.appendChild(h("div", { cls: "trend" }, [
          h("div", {}, [h("b", { text: sgn(dec, 2) + " °C" }), h("small", { text: "per decade, " + x[0] + "–" + x[x.length - 1] })]),
          h("div", {}, [h("b", { text: since != null ? sgn(since, 1) + " °C" : "—" }), h("small", { text: "warming since the 1950s" })]),
        ]));
        var id1 = "tChart" + tok, id2 = "pChart" + tok;
        cl.appendChild(h("div", { cls: "chartbox" }, [h("canvas", { id: id1, role: "img", "aria-label": "Yearly mean temperature since " + x[0] + " with a linear trend of " + sgn(dec, 2) + " °C per decade" })]));
        cl.appendChild(h("div", { cls: "trend", style: "margin-top:12px" }, [
          h("div", {}, [h("b", { style: "color:#46d3ff", text: Math.round(mean(ys, "precip")) + " mm" }), h("small", { text: "mean yearly precipitation" })]),
          h("div", {}, [h("b", { style: "color:#46d3ff", text: sgn(pdec, 1) + "%" }), h("small", { text: "precipitation trend per decade" })]),
        ]));
        cl.appendChild(h("div", { cls: "chartbox" }, [h("canvas", { id: id2, role: "img", "aria-label": "Yearly precipitation since " + x[0] + " with linear trend" })]));
        cl.appendChild(h("p", { cls: "src", text: "Complete years only. Trend: ordinary least squares. ERA5 reanalysis grid cell nearest the point." }));
        var common = { maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, plugins: { legend: { display: true, position: "top", align: "end" } }, scales: { x: { type: "linear", min: x[0], max: x[x.length - 1], ticks: { stepSize: 10, callback: function (v) { return String(v); } }, grid: { display: false } }, y: { ticks: { maxTicksLimit: 5 } } } };
        chart(id1, {
          type: "line",
          data: { datasets: [
            { label: "Yearly mean °C", data: ys.map(function (d) { return { x: d.year, y: +d.temp.toFixed(2) }; }), borderColor: "#ff8a4c", backgroundColor: "rgba(255,138,76,.1)", fill: true, pointRadius: 0, borderWidth: 1.5, tension: 0.3 },
            { label: "Trend", data: [{ x: x[0], y: +(ft.m * x[0] + ft.b).toFixed(2) }, { x: x[x.length - 1], y: +(ft.m * x[x.length - 1] + ft.b).toFixed(2) }], borderColor: "#ffffff", borderDash: [4, 4], borderWidth: 1.2, pointRadius: 0 },
          ] },
          options: JSON.parse(JSON.stringify(common)),
        });
        var o2 = JSON.parse(JSON.stringify(common));
        o2.scales.y.beginAtZero = true;
        o2.scales.x.ticks.callback = function (v) { return String(v); };
        var o1 = charts[id1]; if (o1) { o1.options.scales.x.ticks.callback = function (v) { return String(v); }; o1.update("none"); }
        chart(id2, {
          type: "bar",
          data: { datasets: [
            { type: "line", label: "Trend", data: [{ x: x[0], y: Math.round(fp.m * x[0] + fp.b) }, { x: x[x.length - 1], y: Math.round(fp.m * x[x.length - 1] + fp.b) }], borderColor: "#ffffff", borderDash: [4, 4], borderWidth: 1.2, pointRadius: 0 },
            { label: "Yearly precipitation, mm", data: ys.map(function (d) { return { x: d.year, y: Math.round(d.precip) }; }), backgroundColor: "rgba(70,211,255,.55)", borderRadius: 2, barPercentage: 1, categoryPercentage: 0.9 },
          ] },
          options: o2,
        });
      }).catch(function (e) {
        if (tok !== anTok) return;
        fail(cl, e && e.status === 429 ? "The climate archive is busy (rate limit). Wait a minute, then retry." : "Climate history is unavailable right now.", doClimate);
      });
    }
    doWx(); doAq(); doClimate(); layerValue(lat, lon);
  }

  function layerValue(lat, lon) {
    var el = $("layerVal");
    if (!el) return;
    var L0 = A.layer(S.layerId), tok = anTok;
    clearEl(el);
    if (!L0 || L0.id === "none") {
      el.appendChild(h("p", { cls: "sci", style: "margin:0", text: "True colour imagery (" + (S.baseName || "MODIS/VIIRS") + ", " + (S.baseDate || "latest") + "). Pick a data layer to read its value at this point." }));
      return;
    }
    if (L0.hansen) {
      el.appendChild(h("p", { cls: "sci", style: "margin:0", text: "Pink marks 30 m pixels where tree cover was lost between 2001 and 2024. Switch to Map view and zoom in to see individual clearings here." }));
      el.appendChild(h("button", { type: "button", cls: "btn", style: "margin-top:8px", text: "Zoom in on map", onclick: function () { setMode("map"); M.flyTo(lat, lon, 10); } }));
      return;
    }
    el.appendChild(h("div", { cls: "skel" }));
    var date = /^\d{4}-\d{2}-\d{2}$/.test(S.ovDate || "") ? A.parse(S.ovDate) : A.snapDate(L0, S.date);
    var id = A.gibsId(L0, S.date), d = 0.04;
    var bbox = [lat - d, lon - d, lat + d, lon + d].map(function (v) { return v.toFixed(4); }).join(",");
    Promise.all([
      A.fetchT(A.wms(id, L0.period === "static5" ? null : date, 9, 9, bbox, "png"), { mode: "cors" }, 15000).then(function (r) { return r.blob(); }).then(createImageBitmap),
      (L0.cm ? Promise.resolve(L0.cm) : A.colormap(id).then(function (c) { L0.cm = c; return c; })).catch(function () { return null; }),
    ]).then(function (r) {
      if (tok !== anTok) return;
      var c = document.createElement("canvas"); c.width = c.height = 9;
      var x = c.getContext("2d"); x.drawImage(r[0], 0, 0, 9, 9);
      var px = x.getImageData(4, 4, 1, 1).data;
      clearEl(el);
      if (px[3] < 30) {
        el.appendChild(h("p", { cls: "sci", style: "margin:0", text: L0.name + ": no data at this point on " + (S.ovDate || A.fmt(date)) + " (cloud cover, orbit gap, or outside the layer's coverage such as land for an ocean layer)." }));
        return;
      }
      var hit = r[1] ? A.cmLookup(r[1], px[0], px[1], px[2]) : null;
      var label = hit ? hit.label : "colour " + "rgb(" + px[0] + "," + px[1] + "," + px[2] + ")";
      el.appendChild(h("div", { cls: "layerval" }, [
        h("i", { style: "background:rgb(" + px[0] + "," + px[1] + "," + px[2] + ")" }),
        h("p", {}, [h("strong", { text: label + (hit && r[1].unit && label.indexOf(r[1].unit) < 0 ? " " + r[1].unit : "") }), h("br"), L0.name + " · " + (S.ovDate || A.fmt(date))]),
      ]));
      el.appendChild(h("p", { cls: "src", text: hit ? "Read from the image colour matched to the GIBS colormap; approximate." : "Compare the colour with the legend in the Overlays panel." }));
    }).catch(function () {
      if (tok !== anTok) return;
      fail(el, "Could not read this layer here.", function () { layerValue(lat, lon); });
    });
  }

  /* ---------- compare time ---------- */
  function lastMonthDay(m, d) {
    var y = S.latest.getUTCFullYear(), t = new Date(Date.UTC(y, m - 1, d));
    if (t > S.latest) t = new Date(Date.UTC(y - 1, m - 1, d));
    return t;
  }
  function presets() {
    return [
      { k: "aral", name: "Aral Sea 2000 vs latest", sub: "True colour · 45°N 60°E", a: A.parse("2000-08-20"), b: lastMonthDay(8, 20), layer: "none", center: [45, 60], zoom: 6 },
      { k: "poopo", name: "Lake Poopó drying, Bolivia", sub: "True colour · 18.8°S 67.1°W", a: A.parse("2000-07-20"), b: lastMonthDay(7, 20), layer: "none", center: [-18.8, -67.1], zoom: 8 },
      { k: "rondonia", name: "Amazon deforestation, Rondônia", sub: "True colour + Hansen loss · 10.5°S 63°W", a: A.parse("2000-07-25"), b: lastMonthDay(7, 25), layer: "none", hansen: true, center: [-10.5, -63], zoom: 7 },
      { k: "deadsea", name: "Dead Sea shrinking", sub: "True colour · 31.5°N 35.5°E", a: A.parse("2000-06-10"), b: lastMonthDay(6, 10), layer: "none", center: [31.5, 35.5], zoom: 9 },
      { k: "mead", name: "Lake Mead drought", sub: "True colour · 36.2°N 114.4°W", a: A.parse("2000-07-10"), b: lastMonthDay(7, 10), layer: "none", center: [36.2, -114.4], zoom: 9 },
      { k: "aus", name: "Australia fires 2019", sub: "1 Sep vs 31 Dec 2019 · fires overlay", a: A.parse("2019-09-01"), b: A.parse("2019-12-31"), layer: "fire", center: [-34, 150], zoom: 6 },
      { k: "arctic", name: "Arctic sea ice, September", sub: "Sep 2012 record low vs latest Sep", a: A.parse("2012-09-16"), b: lastMonthDay(9, 16), layer: "none", center: [78, 10], zoom: 3 },
    ];
  }
  function fillCmpLayers() {
    var sel = $("cmpLayer");
    A.LAYERS.forEach(function (L0) { sel.appendChild(h("option", { value: L0.id, text: L0.name })); });
    sel.value = S.layerId;
  }
  function renderPresets() {
    var box = $("presets");
    clearEl(box);
    presets().forEach(function (p) {
      box.appendChild(h("button", { type: "button", cls: "preset", "data-k": p.k, onclick: function () { runPreset(p); } }, [h("b", { text: p.name }), h("small", { text: p.sub + " · " + A.fmt(p.a) + " → " + A.fmt(p.b) })]));
    });
  }
  function cmpMode() { var b = document.querySelector("#cmpMode .on"); return b ? b.dataset.m : "swipe"; }
  function startCompare(spec) {
    if (!M.init()) { toast("The 2D map library did not load."); return; }
    stopPlay();
    if (S.mode !== "map") setMode("map");
    var mode = cmpMode();
    spec.mode = mode === "diff" ? "swipe" : mode;
    spec.layer = A.layer(spec.layerId || "none");
    spec.opacity = S.opacity;
    $("cmpA").value = A.fmt(spec.a);
    $("cmpB").value = A.fmt(spec.b);
    $("cmpLayer").value = spec.layer.id;
    $("tagA").textContent = "A · " + A.pretty(spec.a);
    $("tagB").textContent = "B · " + A.pretty(spec.b);
    $("diffOut").textContent = "";
    setTimeout(function () {
      M.compare(spec);
      if (mode === "diff") setTimeout(runDiff, 900);
    }, 80);
    if (A.isMobile) Sheet.set($("compare"), "peek");
    else if (A.isCompact()) body.classList.remove("cmp-open");
  }
  function runPreset(p) {
    document.querySelectorAll(".preset").forEach(function (b) { b.classList.toggle("on", b.dataset.k === p.k); });
    startCompare({ a: p.a, b: p.b, layerId: p.layer, hansen: p.hansen, center: p.center, zoom: A.isMobile ? Math.max(2, p.zoom - 1) : p.zoom });
  }
  function runDiff() {
    var out = $("diffOut");
    clearEl(out);
    out.appendChild(h("span", { text: "Computing pixel difference…" }));
    M.difference().then(function (r) {
      clearEl(out);
      if (!r.valid) { out.appendChild(h("span", { cls: "err", text: "No overlapping pixels with data in this view." })); return; }
      out.appendChild(h("b", { text: r.pct.toFixed(1) + "%" }));
      out.appendChild(document.createTextNode(" of pixels changed noticeably in this view (mean colour change " + r.mean.toFixed(1) + "%)."));
      out.appendChild(h("div", { cls: "heat" }));
      out.appendChild(h("div", { cls: "legend-ticks" }, [h("span", { text: "no change" }), h("span", { text: "large change" })]));
      out.appendChild(h("p", { cls: "src", text: "Clouds and snow also count as change in true colour; compare cloud-free dates for the clearest result." }));
    }).catch(function (e) {
      clearEl(out);
      out.appendChild(h("span", { cls: "err", text: e.message || "Difference failed." }));
      out.appendChild(h("button", { type: "button", cls: "retry", text: "Retry", onclick: runDiff }));
    });
  }
  $("cmpMode").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    document.querySelectorAll("#cmpMode button").forEach(function (x) { x.classList.toggle("on", x === b); });
    if (!M.inCompare()) { $("cmpRun").click(); return; }
    if (b.dataset.m === "diff") { M.setMode("swipe"); runDiff(); }
    else { M.setMode(b.dataset.m); $("diffOut").textContent = ""; }
  });
  $("cmpRun").addEventListener("click", function () {
    var a = $("cmpA").value, b = $("cmpB").value;
    if (!a || !b) { toast("Choose both dates"); return; }
    var c = S.mode === "map" && M.ready ? M.center() : G.ok ? (function () { var v = G.view(); return { lat: v.lat, lon: v.lon, zoom: 5 }; })() : { lat: 20, lon: 0, zoom: 3 };
    startCompare({ a: A.parse(a), b: A.parse(b), layerId: $("cmpLayer").value, center: [c.lat, c.lon], zoom: c.zoom });
  });
  $("cmpAuto").addEventListener("click", function () {
    var L0 = A.layer(S.layerId), a, b;
    var seasonal = ["lst", "sst", "ndvi", "cloud", "soil", "rain", "aod", "no2"].indexOf(L0.id) >= 0;
    if (seasonal) {
      var y = S.latest.getUTCFullYear() - (S.latest.getUTCMonth() < 7 ? 1 : 0);
      a = A.snapDate(L0, A.parse(y + "-01-17")); b = A.snapDate(L0, A.parse(y + "-07-12"));
      toast(L0.name + ": winter vs summer " + y);
    } else if (L0.id === "pop") { a = A.parse("2000-06-01"); b = A.parse("2020-06-01"); }
    else if (L0.id === "forest") { a = A.parse("2000-07-25"); b = lastMonthDay(7, 25); }
    else if (L0.id === "night") { b = A.addMonths(S.latest, -2); a = A.addMonths(b, -12); }
    else { b = S.latest; a = A.addMonths(S.latest, -12); toast(L0.name + ": one year apart"); }
    var c = S.mode === "map" && M.ready ? M.center() : G.ok ? (function () { var v = G.view(); return { lat: v.lat, lon: v.lon, zoom: 3 }; })() : { lat: 20, lon: 0, zoom: 3 };
    startCompare({ a: a, b: b, layerId: L0.id, center: [c.lat, c.lon], zoom: Math.min(c.zoom, 4) });
  });
  $("cmpBtn").addEventListener("click", function () {
    if (body.classList.contains("cmp-open")) { body.classList.remove("cmp-open"); return; }
    openPanel("cmp-open");
    if (!$("cmpA").value) { $("cmpA").value = "2000-08-20"; $("cmpB").value = A.fmt(S.latest || A.addDays(A.todayUTC(), -1)); }
  });
  $("cmpClose").addEventListener("click", function () {
    body.classList.remove("cmp-open");
    if (M.inCompare()) { M.exitCompare(); document.querySelectorAll(".preset").forEach(function (b) { b.classList.remove("on"); }); }
  });

  /* ---------- insights ---------- */
  function stripes(rows) {
    var c = $("stripes"), w = c.clientWidth || 380, hgt = 46, dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = w * dpr; c.height = hgt * dpr;
    var x = c.getContext("2d"), n = rows.length, bw = (w * dpr) / n;
    var BL = [[8, 48, 107], [33, 113, 181], [107, 174, 214], [198, 219, 239], [255, 255, 255], [252, 187, 161], [251, 106, 74], [203, 24, 29], [103, 0, 13]];
    rows.forEach(function (r, i) {
      var t = A.clamp((r.anom + 0.6) / 1.9, 0, 1) * (BL.length - 1), k = Math.min(BL.length - 2, Math.floor(t)), f = t - k;
      var a = BL[k], b = BL[k + 1];
      x.fillStyle = "rgb(" + [0, 1, 2].map(function (j) { return Math.round(a[j] + (b[j] - a[j]) * f); }).join(",") + ")";
      x.fillRect(Math.floor(i * bw), 0, Math.ceil(bw) + 1, hgt * dpr);
    });
  }
  var insDone = false;
  function renderInsights() {
    var g = A.gistemp;
    if (g && !insDone) {
      insDone = true;
      var rows = g.rows.filter(function (r) { return !r.partial; });
      var part = g.rows.filter(function (r) { return r.partial; })[0];
      requestAnimationFrame(function () { stripes(rows); });
      if (window.ResizeObserver && !UI._stripesRO) {
        var sw = 0;
        UI._stripesRO = new ResizeObserver(function () {
          var w = $("stripes").clientWidth;
          if (w && w !== sw && A.gistemp) { sw = w; stripes(A.gistemp.rows.filter(function (r) { return !r.partial; })); }
        });
        UI._stripesRO.observe($("stripes"));
      }
      var x = rows.map(function (r) { return r.year; }), y = rows.map(function (r) { return r.anom; });
      var rec = rows.filter(function (r) { return r.year >= 1975; }), f = A.lsq(rec.map(function (r) { return r.year; }), rec.map(function (r) { return r.anom; }));
      chart("gisChart", {
        type: "line",
        data: { datasets: [
          { label: "Annual anomaly °C", data: rows.map(function (r) { return { x: r.year, y: r.anom }; }), borderColor: "#ff8a4c", pointRadius: 0, borderWidth: 1.5, tension: 0.25, fill: { target: { value: 0 }, above: "rgba(255,84,104,.18)", below: "rgba(70,140,255,.18)" } },
          { label: "Trend since 1975", data: [{ x: 1975, y: +(f.m * 1975 + f.b).toFixed(2) }, { x: x[x.length - 1], y: +(f.m * x[x.length - 1] + f.b).toFixed(2) }], borderColor: "#ffffff", borderDash: [4, 4], borderWidth: 1.2, pointRadius: 0 },
        ] },
        options: { maintainAspectRatio: false, interaction: { mode: "nearest", intersect: false, axis: "x" }, plugins: { legend: { align: "end" } },
          scales: { x: { type: "linear", min: x[0], max: x[x.length - 1], ticks: { stepSize: 20, callback: function (v) { return String(v); } }, grid: { display: false } }, y: { ticks: { callback: function (v) { return (v > 0 ? "+" : "") + v.toFixed(1) + "°"; }, maxTicksLimit: 6 } } } },
      });
      $("gisSrc").textContent = "NASA GISTEMP v4 · " + (g.live ? "live from data.giss.nasa.gov" : "bundled copy");
      var warm = rows.slice().sort(function (a, b) { return b.anom - a.anom; })[0];
      $("gisNote").textContent = "Annual mean (J-D) land-ocean anomaly vs 1951–1980, °C, " + x[0] + "–" + x[x.length - 1] + ". Warmest year: " + warm.year + " (+" + warm.anom.toFixed(2) + " °C). Trend since 1975: +" + (f.m * 10).toFixed(2) + " °C per decade." + (part ? " " + part.year + " so far (" + part.partial + " months): +" + part.anom.toFixed(2) + " °C." : "");
    }
    renderFacts();
  }
  function renderFacts() {
    var evs = A.events || [], qs = A.quakes || [], g = A.gistemp;
    var fx = $("facts");
    clearEl(fx);
    var add = function (v, t) { fx.appendChild(h("div", { cls: "fact" }, [h("b", { text: v }), h("small", { text: t })])); };
    var rows = g ? g.rows.filter(function (r) { return !r.partial; }) : [];
    if (rows.length) {
      var last = rows[rows.length - 1];
      add("+" + last.anom.toFixed(2) + " °C", last.year + " vs 1951–1980 average");
      var top10 = rows.slice().sort(function (a, b) { return b.anom - a.anom; }).slice(0, 10);
      var after = top10.filter(function (r) { return r.year >= 2014; }).length;
      add(after + " of 10", "warmest years on record are since 2014");
    }
    add(String(evs.length), "open natural events now");
    add(String(qs.length), "M4.5+ earthquakes in 7 days");
    var fires = evs.filter(function (e) { return e.cat === "wildfires"; }).length;
    if (evs.length) add(Math.round((fires / evs.length) * 100) + "%", "of open events are wildfires");
    if (qs.length) {
      var deep = qs.filter(function (q) { return q.depth > 300; }).length;
      add(String(deep), "deep quakes (>300 km) this week");
    }
    $("factTime").textContent = "as of " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    var ul = $("evCounts");
    clearEl(ul);
    var cats = {};
    evs.forEach(function (e) { cats[e.cat] = (cats[e.cat] || 0) + 1; });
    var keys = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; });
    var max = keys.length ? cats[keys[0]] : 1;
    if (!keys.length) ul.appendChild(h("li", {}, [h("span", { text: A.sources.eonet && A.sources.eonet.state === "fail" ? "EONET is unavailable right now." : "No open events." })]));
    keys.forEach(function (k) {
      var c = A.EVCAT[k] || A.EVCAT.manmade;
      ul.appendChild(h("li", { style: "color:" + c.c + ";flex-wrap:wrap" }, [h("i"), h("span", { style: "color:var(--text)", text: c.n }), h("b", { style: "color:var(--text)", text: String(cats[k]) }), h("div", { cls: "bar", style: "width:" + (cats[k] / max) * 100 + "%;flex-basis:100%" })]));
    });

    var bq = $("bigQuake");
    clearEl(bq);
    if (!qs.length) { bq.appendChild(h("p", { cls: "err", text: A.sources.usgs && A.sources.usgs.state === "fail" ? "USGS feed is unavailable right now." : "No M4.5+ earthquakes this week." })); return; }
    var big = qs.slice().sort(function (a, b) { return b.mag - a.mag; })[0];
    bq.appendChild(h("div", { cls: "aqi" }, [
      h("div", { cls: "ring", style: "color:" + (big.mag >= 6 ? "#ff4d5e" : "#ffb347") }, [h("span", { text: big.mag.toFixed(1) })]),
      h("p", {}, [h("strong", { text: big.place || "Unknown location" }), new Date(big.time).toUTCString().slice(0, 22) + " UTC · depth " + Math.round(big.depth) + " km"]),
    ]));
    bq.appendChild(h("div", { cls: "two" }, [
      h("button", { type: "button", cls: "btn", text: "Show on globe", onclick: function () { flyTo(big.lat, big.lon, 2.4, 6); if (A.isMobile) body.classList.remove("ins-open"); } }),
      h("a", { cls: "btn", href: big.url, target: "_blank", rel: "noopener", style: "display:grid;place-items:center;text-decoration:none", text: "USGS page ↗" }),
    ]));
  }
  $("insBtn").addEventListener("click", function () {
    if (body.classList.contains("ins-open")) body.classList.remove("ins-open"); else openPanel("ins-open");
  });
  $("layersBtn").addEventListener("click", function () {
    if (body.classList.contains("left-open")) body.classList.remove("left-open"); else openPanel("left-open");
  });

  /* ---------- about ---------- */
  var lastFocus;
  function openAbout() { lastFocus = document.activeElement; $("about").classList.add("open"); $("aboutX").focus(); }
  function closeAbout() { $("about").classList.remove("open"); if (lastFocus) lastFocus.focus(); }
  $("aboutBtn").addEventListener("click", openAbout);
  $("aboutX").addEventListener("click", closeAbout);
  $("about").addEventListener("click", function (e) { if (e.target === $("about")) closeAbout(); });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if ($("about").classList.contains("open")) closeAbout();
    else if ($("pop").classList.contains("open")) $("pop").classList.remove("open");
  });
  $("logo").addEventListener("click", function (e) {
    e.preventDefault();
    if (S.mode === "globe" && G.ok) G.flyTo(20, 10, G.home);
    else if (M.ready) M.flyTo(20, 10, 3);
  });

  /* ---------- status + loader ---------- */
  var loaderDone = false;
  function finishLoader() {
    if (loaderDone) return;
    loaderDone = true;
    $("loader").classList.add("done");
    if (!A.isCompact() && !body.classList.contains("right-open")) setTimeout(function () { toast("Tap anywhere on Earth to analyse it · drag to rotate · scroll to zoom", 5000); }, 600);
    if (A.isCompact()) { body.classList.remove("left-open"); setTimeout(function () { toast("Tap anywhere on Earth to analyse it", 4000); }, 600); }
  }
  $("skipLoad").addEventListener("click", finishLoader);
  document.addEventListener("atlas:source", function (e) {
    var d = e.detail, li = document.querySelector('#ldList li[data-k="' + d.key + '"]');
    if (li) {
      li.dataset.s = d.state;
      li.querySelector("b").textContent = d.state === "ok" ? (d.msg ? "✓ " + d.msg : "✓ ready") : d.state === "fail" ? "offline" : "loading";
    }
    updateStatus();
    var keys = ["imagery", "overlay", "eonet", "usgs", "gistemp"];
    if (keys.every(function (k) { return A.sources[k] && A.sources[k].state !== "load"; })) setTimeout(finishLoader, 450);
  });
  function updateStatus() {
    var bad = Object.keys(A.sources).filter(function (k) { return A.sources[k].state === "fail"; });
    var st = $("status");
    st.classList.toggle("warn", bad.length > 0);
    var t = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    $("statusTxt").textContent = (bad.length ? "Live · " + bad.length + " feed" + (bad.length > 1 ? "s" : "") + " offline · " : "Live · ") + "updated " + t;
  }

  function loadEvents() {
    return A.loadEonet().then(function (evs) { G.setEvents(evs); syncMarkers(); renderOverlays(); if (body.classList.contains("ins-open")) renderFacts(); })
      .catch(function () { renderOverlays(); toast("NASA EONET is not responding. Retry from the Overlays panel."); });
  }
  function loadQuakes() {
    return A.loadQuakes().then(function (qs) { G.setQuakes(qs); syncMarkers(); renderOverlays(); if (body.classList.contains("ins-open")) renderFacts(); })
      .catch(function () { renderOverlays(); toast("USGS feed is not responding. Retry from the Overlays panel."); });
  }

  /* ---------- boot ---------- */
  function boot() {
    if (A.isCompact()) body.classList.remove("left-open");
    buildTools();
    fillCmpLayers();
    var gl = G.init($("globe"));
    G.onPick(function (lat, lon) { analyse(lat, lon); });
    G.onEvent(function (d, kind, x, y) { showEvent(d, kind, x, y); });
    if (!gl) {
      if (M.init()) {
        S.mode = "map";
        body.classList.add("mode-map");
        $("mGlobe").classList.remove("on"); $("mMap").classList.add("on");
        document.querySelector(".right-tools .seg").style.display = "none";
        toast("3D globe needs WebGL, so ATLAS switched to the 2D map.", 5000);
      }
    }
    S.date = A.addDays(A.todayUTC(), -1);
    renderOverlays();
    A.setSource("imagery", "load");
    var b = A.baseFor(S.date), W = gl ? texW() : 512;
    var deep = function (offs) {
      if (!offs.length) return Promise.resolve(null);
      var d = A.addDays(A.todayUTC(), -offs[0]);
      return A.findLatest(A.baseFor(d).id, d, 3, W, W / 2, "jpeg").then(function (r) { return r || deep(offs.slice(1)); });
    };
    A.findLatest(b.id, S.date, 10, W, W / 2, "jpeg").then(function (r) { return r || deep([15, 30, 60, 120, 240, 365, 730]); }).then(function (r) {
      if (!r) throw new Error("no imagery found");
      b = A.baseFor(r.date);
      S.latest = r.date;
      setDate(r.date, true);
      buildTimeline();
      renderPresets();
      if (gl) {
        var c = bitmapCanvas(r.bitmap), v = { canvas: c, date: r.date };
        baseMem[b.id + A.fmt(r.date) + W] = v;
        applyBase(v, b);
      }
      A.setSource("imagery", "ok", A.fmt(r.date));
      loadOverlay();
    }).catch(function (e) {
      S.latest = A.addDays(A.todayUTC(), -2);
      setDate(S.latest, true);
      buildTimeline();
      renderPresets();
      A.setSource("imagery", "fail", "unavailable");
      A.setSource("overlay", "fail", "waiting for imagery");
      $("tlSub").textContent = "Satellite imagery unavailable · tap LATEST to retry";
      toast("NASA GIBS imagery could not be reached. Tap LATEST to retry.", 6000);
    });
    loadEvents();
    loadQuakes();
    A.loadGistemp().catch(function () {});
    setTimeout(finishLoader, 16000);
    setInterval(function () { refreshAll(false); }, 15 * 60000);
    var onResize = A.debounce(function () {
      if (M.ready) M.invalidate();
      timelineSub();
      if (exclusive()) {
        var open = PANELS.filter(function (p) { return body.classList.contains(p); });
        open.slice(0, -1).forEach(function (p) { body.classList.remove(p); });
      }
      if (!A.isCompact()) { closeMenu(); closeSearchBar(); }
    }, 200);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", function () { setTimeout(onResize, 300); });
  }

  /* ---------- refresh: every feed again, on demand and every 15 minutes ---------- */
  var refreshing = false;
  function refreshAll(manual) {
    if (refreshing) return;
    if (!manual && document.hidden) { UI._stale = true; return; }
    refreshing = true;
    var btn = $("refreshBtn");
    btn.disabled = true;
    btn.classList.add("spin");
    A.store.drop(["wx:", "aq:", "pn:"]);
    var jobs = [loadEvents(), loadQuakes(), A.loadGistemp().then(function () { insDone = false; if (body.classList.contains("ins-open")) renderInsights(); }).catch(function () {})];
    /* look for newer satellite imagery; follow it when the timeline is at the latest date */
    var from = A.addDays(A.todayUTC(), -1);
    jobs.push(A.findLatest(A.baseFor(from).id, from, 3, 512, 256, "jpeg").then(function (r) {
      if (!r || !S.latest || r.date <= S.latest) return;
      var follow = S.atLatest;
      S.latest = r.date;
      buildTimeline();
      if (follow) { setDate(S.latest, true); return loadAll(true); }
      range.value = dayIndex(S.date);
      setRangeFill();
    }).catch(function () {}));
    if (S.lastPick && body.classList.contains("right-open")) runAnalysis(S.lastPick.lat, S.lastPick.lon, S.lastPick.known, true);
    Promise.all(jobs).then(function () {
      refreshing = false;
      btn.disabled = false;
      btn.classList.remove("spin");
      updateStatus();
      if (manual) toast("Live data refreshed");
    });
  }
  UI.refresh = refreshAll;
  $("refreshBtn").addEventListener("click", function () { refreshAll(true); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && UI._stale) { UI._stale = false; refreshAll(false); } });
  boot();
})();
