/* ATLAS 3D globe (Three.js r128) */
(function () {
  "use strict";
  var A = (window.ATLAS = window.ATLAS || {});
  var G = (A.Globe = { ok: false, active: true });
  var THREE = window.THREE;
  var renderer, scene, camera, group, earth, overlay, marker, stars, ringGroup, sat;
  var baseTex, ovTex, pickFn, eventFn, canvasEl;
  var evGroup, qGroup, trackGroup, markers = [], quakeRings = [];
  var rotY = -Math.PI / 2 - (20 * Math.PI) / 180, rotX = 0.35, tY = rotY, tX = rotX;
  var dist = 3.6, tDist = 3.6, vY = 0, vX = 0, lastInteract = -1e9, flying = false;
  var pointers = {}, pinch0 = 0, pinchDist0 = 0, down = null;
  var texCache = {};

  function ll2v(lat, lon, r) {
    var la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
    return new THREE.Vector3(r * Math.cos(la) * Math.cos(lo), r * Math.sin(la), -r * Math.cos(la) * Math.sin(lo));
  }
  G.ll2v = ll2v;

  function glowTex(color, core) {
    var k = color + (core ? "c" : "");
    if (texCache[k]) return texCache[k];
    var c = document.createElement("canvas");
    c.width = c.height = 64;
    var x = c.getContext("2d");
    var g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (core) {
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.18, color);
      g.addColorStop(0.45, color + "88");
      g.addColorStop(1, color + "00");
    } else {
      g.addColorStop(0, color + "00");
      g.addColorStop(0.62, color + "00");
      g.addColorStop(0.75, color + "ee");
      g.addColorStop(0.86, color + "00");
    }
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return (texCache[k] = new THREE.CanvasTexture(c));
  }

  function placeholder() {
    var c = document.createElement("canvas");
    c.width = 1024; c.height = 512;
    var x = c.getContext("2d");
    var g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "#0b2a55"); g.addColorStop(0.5, "#0a3570"); g.addColorStop(1, "#0b2a55");
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    x.strokeStyle = "rgba(120,200,255,.22)"; x.lineWidth = 1;
    for (var i = 0; i <= 36; i++) { x.beginPath(); x.moveTo(i * 1024 / 36, 0); x.lineTo(i * 1024 / 36, 512); x.stroke(); }
    for (var j = 0; j <= 18; j++) { x.beginPath(); x.moveTo(0, j * 512 / 18); x.lineTo(1024, j * 512 / 18); x.stroke(); }
    return c;
  }

  function starfield() {
    var g = new THREE.Group();
    var dot = (function () {
      var c = document.createElement("canvas"); c.width = c.height = 32;
      var x = c.getContext("2d"), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.3, "rgba(255,255,255,.6)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
      return new THREE.CanvasTexture(c);
    })();
    [[3200, 0.22], [500, 0.5], [60, 0.95]].forEach(function (s) {
      var n = s[0], pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        var u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = 70 + Math.random() * 60, q = Math.sqrt(1 - u * u);
        pos[i * 3] = r * q * Math.cos(t); pos[i * 3 + 1] = r * u; pos[i * 3 + 2] = r * q * Math.sin(t);
        var w = Math.random();
        var c = w < 0.15 ? [1, 0.85, 0.7] : w < 0.45 ? [0.7, 0.82, 1] : [1, 1, 1];
        var b = 0.5 + Math.random() * 0.5;
        col[i * 3] = c[0] * b; col[i * 3 + 1] = c[1] * b; col[i * 3 + 2] = c[2] * b;
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: s[1], map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    });
    return g;
  }

  function orbitRing(r, tilt, rotz, op) {
    var pts = [];
    for (var i = 0; i <= 256; i++) { var a = (i / 256) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
    var line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x46d3ff, transparent: true, opacity: op, depthWrite: false }));
    var holder = new THREE.Group();
    holder.rotation.x = tilt; holder.rotation.z = rotz;
    holder.add(line);
    return holder;
  }

  G.init = function (canvas) {
    canvasEl = canvas;
    if (!THREE) return false;
    try {
      var probe = document.createElement("canvas");
      var gl = probe.getContext("webgl") || probe.getContext("experimental-webgl");
      if (!gl) return false;
      var lose = gl.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext();
    } catch (e) { return false; }
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
      if (!renderer.getContext()) return false;
    } catch (e) { return false; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 0.01, 500);
    scene.add(new THREE.AmbientLight(0xffffff, 0.82));
    var sun = new THREE.DirectionalLight(0xffffff, 0.6);
    sun.position.set(-3, 2, 4);
    scene.add(sun);

    stars = starfield();
    scene.add(stars);

    group = new THREE.Group();
    scene.add(group);
    baseTex = new THREE.CanvasTexture(placeholder());
    earth = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 72), new THREE.MeshPhongMaterial({ map: baseTex, shininess: 6, specular: 0x1a2233 }));
    group.add(earth);
    overlay = new THREE.Mesh(new THREE.SphereGeometry(1.003, 128, 72), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    overlay.visible = false;
    group.add(overlay);

    trackGroup = new THREE.Group(); evGroup = new THREE.Group(); qGroup = new THREE.Group();
    group.add(trackGroup); group.add(evGroup); group.add(qGroup);

    ringGroup = new THREE.Group();
    var r1 = orbitRing(1.55, 1.15, 0.35, 0.32), r2 = orbitRing(1.95, 1.35, -0.5, 0.16);
    ringGroup.add(r1); ringGroup.add(r2);
    sat = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#bdf3ff", true), transparent: true, depthWrite: false }));
    sat.scale.set(0.07, 0.07, 1);
    r1.add(sat);
    scene.add(ringGroup);

    marker = new THREE.Group();
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.026, 40), new THREE.MeshBasicMaterial({ color: 0x46d3ff, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    var core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#46d3ff", true), transparent: true, depthWrite: false }));
    core.scale.set(0.05, 0.05, 1);
    marker.add(ring); marker.add(core);
    marker.userData.ring = ring;
    marker.visible = false;
    group.add(marker);

    bind();
    resize();
    /* follow every size change: window resize, rotation, mobile URL bar, and the canvas box itself */
    var queue = function () { requestAnimationFrame(resize); };
    window.addEventListener("resize", queue);
    window.addEventListener("orientationchange", function () { queue(); setTimeout(queue, 350); });
    if (window.visualViewport) window.visualViewport.addEventListener("resize", queue);
    if (window.ResizeObserver) new ResizeObserver(queue).observe(canvas);
    G.ok = true;
    requestAnimationFrame(loop);
    return true;
  };

  function fitDist() {
    var w = canvasEl.clientWidth || window.innerWidth, h = canvasEl.clientHeight || window.innerHeight;
    var vf = (40 * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * (w / h));
    var need = 1.32;
    return Math.max(need / Math.tan(vf / 2), need / Math.tan(hf / 2)) * (A.isMobile ? 1.0 : 1.08);
  }
  function resize() {
    if (!renderer) return;
    var w = canvasEl.clientWidth || window.innerWidth, h = canvasEl.clientHeight || window.innerHeight;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    var prevHome = G.home;
    G.home = fitDist();
    /* at the home view, keep the whole globe framed after a rotation */
    if (G._sized && prevHome && Math.abs(tDist - prevHome) < 0.05) tDist = G.home;
    if (!G._sized) { dist = tDist = G.home + 1.6; G._sized = true; setTimeout(function () { tDist = G.home; }, 300); }
  }

  /* ---------- interaction ---------- */
  function interacted() { lastInteract = performance.now(); flying = false; }
  function pt(e) { return { x: e.clientX, y: e.clientY }; }
  function bind() {
    var c = canvasEl;
    c.tabIndex = 0;
    c.addEventListener("pointerdown", function (e) {
      c.setPointerCapture && c.setPointerCapture(e.pointerId);
      pointers[e.pointerId] = pt(e);
      var ids = Object.keys(pointers);
      if (ids.length === 1) { down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 }; }
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y); pinchDist0 = tDist;
        if (down) down.moved = 99;
      }
      vX = vY = 0;
      interacted();
      c.classList.add("dragging");
    });
    c.addEventListener("pointermove", function (e) {
      if (!pointers[e.pointerId]) return;
      var prev = pointers[e.pointerId], now = pt(e);
      pointers[e.pointerId] = now;
      var ids = Object.keys(pointers);
      if (ids.length === 1) {
        var k = 0.0042 * Math.max(0.12, (dist - 1) / 2.6);
        var dx = now.x - prev.x, dy = now.y - prev.y;
        tY += dx * k; tX += dy * k; vY = dx * k; vX = dy * k;
        tX = A.clamp(tX, -1.45, 1.45);
        if (down) down.moved += Math.abs(dx) + Math.abs(dy);
      } else if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0) tDist = A.clamp(pinchDist0 * (pinch0 / d), 1.2, 9);
      }
      interacted();
    });
    function up(e) {
      var wasOne = Object.keys(pointers).length === 1;
      delete pointers[e.pointerId];
      c.classList.remove("dragging");
      if (wasOne && down && down.moved < 7 && performance.now() - down.t < 600 && e.type === "pointerup") pick(e.clientX, e.clientY, e.pointerType === "touch");
      if (!Object.keys(pointers).length) down = null;
    }
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", function (e) {
      e.preventDefault();
      tDist = A.clamp(tDist * (1 + e.deltaY * 0.0012), 1.2, 9);
      interacted();
    }, { passive: false });
    c.addEventListener("keydown", function (e) {
      var s = 0.12 * Math.max(0.15, (dist - 1) / 2.6), used = true;
      if (e.key === "ArrowLeft") tY += s;
      else if (e.key === "ArrowRight") tY -= s;
      else if (e.key === "ArrowUp") tX = A.clamp(tX + s, -1.45, 1.45);
      else if (e.key === "ArrowDown") tX = A.clamp(tX - s, -1.45, 1.45);
      else if (e.key === "+" || e.key === "=") tDist = A.clamp(tDist * 0.85, 1.2, 9);
      else if (e.key === "-") tDist = A.clamp(tDist * 1.15, 1.2, 9);
      else if (e.key === "Enter" || e.key === " ") { var r = c.getBoundingClientRect(); pick(r.left + r.width / 2, r.top + r.height / 2, false); }
      else used = false;
      if (used) { e.preventDefault(); interacted(); }
    });
  }

  var ray = THREE ? new THREE.Raycaster() : null;
  function toScreen(v) {
    var w = v.clone();
    group.localToWorld(w);
    var facing = w.clone().normalize().dot(camera.position.clone().sub(w).normalize()) > 0.05;
    w.project(camera);
    return { x: ((w.x + 1) / 2) * window.innerWidth, y: ((1 - w.y) / 2) * window.innerHeight, facing: facing };
  }
  function pick(x, y, touch) {
    var tol = touch ? 26 : 16, best = null, bd = tol;
    markers.forEach(function (m) {
      if (!m.obj.parent.visible) return;
      var s = toScreen(m.obj.position);
      if (!s.facing) return;
      var d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = m; }
    });
    if (best && eventFn) { eventFn(best.data, best.kind, x, y); return; }
    var ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    var hit = ray.intersectObject(earth)[0];
    if (!hit) return;
    var p = group.worldToLocal(hit.point.clone()).normalize();
    var lat = (Math.asin(p.y) * 180) / Math.PI, lon = (Math.atan2(-p.z, p.x) * 180) / Math.PI;
    if (pickFn) pickFn(lat, lon, x, y);
  }

  /* ---------- public API ---------- */
  G.onPick = function (f) { pickFn = f; };
  G.onEvent = function (f) { eventFn = f; };
  function newTex(src) {
    var t = new THREE.CanvasTexture(src);
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  }
  G.setBase = function (src) {
    if (!G.ok) return;
    var old = baseTex;
    baseTex = newTex(src);
    earth.material.map = baseTex;
    earth.material.needsUpdate = true;
    if (old) old.dispose();
  };
  G.setOverlay = function (src, opacity) {
    if (!G.ok) return;
    if (ovTex) { ovTex.dispose(); ovTex = null; }
    if (!src) { overlay.visible = false; return; }
    ovTex = newTex(src);
    overlay.material.map = ovTex;
    overlay.material.needsUpdate = true;
    overlay.visible = true;
    overlay.userData.target = opacity;
    overlay.material.opacity = A.reducedMotion ? opacity : Math.min(overlay.material.opacity, 0.05);
  };
  G.setOpacity = function (v) { if (G.ok) { overlay.userData.target = v; overlay.material.opacity = v; } };
  G.showEvents = function (on) { if (G.ok) { evGroup.visible = on; trackGroup.visible = on; } };
  G.showQuakes = function (on) { if (G.ok) qGroup.visible = on; };

  function clear(g) { while (g.children.length) { var o = g.children.pop(); if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); } }
  G.setEvents = function (evs) {
    if (!G.ok) return;
    clear(evGroup); clear(trackGroup);
    markers = markers.filter(function (m) { return m.kind !== "event"; });
    evs.forEach(function (e) {
      var c = (A.EVCAT[e.cat] || A.EVCAT.manmade).c;
      var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(c, true), transparent: true, depthWrite: false }));
      s.position.copy(ll2v(e.lat, e.lon, 1.012));
      s.scale.set(0.05, 0.05, 1);
      s.userData.phase = Math.random() * 6.28;
      evGroup.add(s);
      markers.push({ obj: s, data: e, kind: "event" });
      if (e.cat === "severeStorms" && e.track.length > 1) {
        var pts = e.track.map(function (p) { return ll2v(p[0], p[1], 1.008); });
        trackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.75, depthWrite: false })));
      }
    });
  };
  G.setQuakes = function (qs) {
    if (!G.ok) return;
    clear(qGroup);
    quakeRings = [];
    markers = markers.filter(function (m) { return m.kind !== "quake"; });
    qs.forEach(function (q) {
      var size = 0.022 + Math.max(0, q.mag - 4.5) * 0.02;
      var col = q.mag >= 6 ? "#ff4d5e" : q.mag >= 5 ? "#ffb347" : "#ffd34a";
      var core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(col, true), transparent: true, depthWrite: false }));
      core.position.copy(ll2v(q.lat, q.lon, 1.01));
      core.scale.set(size, size, 1);
      var ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(col, false), transparent: true, depthWrite: false }));
      ring.position.copy(core.position);
      ring.userData = { base: size * 2.2, phase: Math.random() };
      qGroup.add(core); qGroup.add(ring);
      quakeRings.push(ring);
      markers.push({ obj: core, data: q, kind: "quake" });
    });
  };
  G.setMarker = function (lat, lon) {
    if (!G.ok) return;
    var p = ll2v(lat, lon, 1.006);
    marker.position.copy(p);
    marker.userData.ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.clone().normalize());
    marker.visible = true;
  };
  G.flyTo = function (lat, lon, zoom) {
    if (!G.ok) return;
    var y = -Math.PI / 2 - (lon * Math.PI) / 180, x = (lat * Math.PI) / 180;
    var d = y - rotY;
    d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    tY = rotY + d; tX = A.clamp(x, -1.45, 1.45);
    if (zoom) tDist = zoom;
    lastInteract = performance.now(); flying = true; vX = vY = 0;
  };
  G.view = function () {
    var lon = ((-rotY - Math.PI / 2) * 180) / Math.PI;
    lon = ((lon + 540) % 360) - 180;
    return { lat: (rotX * 180) / Math.PI, lon: lon, dist: dist };
  };

  var t0 = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    if (!G.active) return;
    var t = (now - t0) / 1000;
    var idle = now - lastInteract > 15000;
    if (!Object.keys(pointers).length) {
      tY += vY; tX = A.clamp(tX + vX, -1.45, 1.45);
      vY *= 0.93; vX *= 0.93;
      if (idle && !A.reducedMotion && !G.hold) tY += 0.0007;
    }
    var ease = A.reducedMotion ? 1 : flying ? 0.06 : 0.18;
    rotY += (tY - rotY) * ease; rotX += (tX - rotX) * ease;
    dist += (tDist - dist) * (A.reducedMotion ? 1 : 0.08);
    group.rotation.set(rotX, rotY, 0);
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);
    if (overlay.visible && overlay.material.opacity < overlay.userData.target) overlay.material.opacity = Math.min(overlay.userData.target, overlay.material.opacity + 0.03);
    if (!A.reducedMotion) {
      stars.rotation.y = t * 0.004;
      sat.position.set(Math.cos(t * 0.35) * 1.55, 0, Math.sin(t * 0.35) * 1.55);
      ringGroup.rotation.y = t * 0.02;
      for (var i = 0; i < quakeRings.length; i++) {
        var r = quakeRings[i], ph = (t * 0.6 + r.userData.phase) % 1;
        var s = r.userData.base * (0.6 + ph * 1.6);
        r.scale.set(s, s, 1);
        r.material.opacity = 1 - ph;
      }
      if (marker.visible) {
        var mp = 1 + 0.25 * Math.sin(t * 4);
        marker.userData.ring.scale.set(mp, mp, mp);
      }
    }
    renderer.render(scene, camera);
  }
})();
