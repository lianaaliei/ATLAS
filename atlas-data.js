/* ATLAS data layer: sources, fetching, caching, colormaps, analysis helpers */
(function () {
  "use strict";
  var A = (window.ATLAS = window.ATLAS || {});

  /* ---------- utilities ---------- */
  var DAY = 86400000;
  A.DAY = DAY;
  A.todayUTC = function () {
    var n = new Date();
    return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
  };
  A.fmt = function (d) { return d.toISOString().slice(0, 10); };
  A.parse = function (s) { var p = s.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); };
  A.addDays = function (d, n) { return new Date(d.getTime() + n * DAY); };
  A.addMonths = function (d, n) {
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
    var t = new Date(Date.UTC(y, m, 1));
    var last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    t.setUTCDate(Math.min(day, last));
    return t;
  };
  A.pretty = function (d) {
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  };
  A.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  A.debounce = function (fn, ms) {
    var t;
    return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); };
  };
  A.reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* layouts: "sheet" (portrait phones and tablets up to 1100px: bottom sheets), "land" (landscape phones: narrow side panels), "desk" */
  var mm = function (q) { return window.matchMedia ? window.matchMedia(q) : { matches: false, addEventListener: function () {} }; };
  var mqSheet = mm("(orientation: portrait) and (max-width: 1100px)");
  var mqLand = mm("(orientation: landscape) and (max-height: 520px)");
  A.layout = function () { return mqSheet.matches ? "sheet" : mqLand.matches ? "land" : "desk"; };
  Object.defineProperty(A, "isMobile", { get: function () { return mqSheet.matches; } });
  A.isCompact = function () { return mqSheet.matches || mqLand.matches; };
  A.isSmall = mm("(max-width: 900px), (max-height: 520px)").matches;

  /* memory cache + optional localStorage (may be unavailable) */
  var mem = {};
  A.store = {
    get: function (k) {
      if (k in mem) return mem[k];
      try { var v = window.localStorage.getItem("atlas:" + k); if (v) return (mem[k] = JSON.parse(v)); } catch (e) {}
      return null;
    },
    set: function (k, v, persist) {
      mem[k] = v;
      if (persist) { try { window.localStorage.setItem("atlas:" + k, JSON.stringify(v)); } catch (e) {} }
    },
    /* forget session values whose key starts with one of the prefixes, so the next read refetches */
    drop: function (prefixes) {
      Object.keys(mem).forEach(function (k) {
        if (prefixes.some(function (p) { return k.indexOf(p) === 0; })) delete mem[k];
      });
    },
  };

  A.fetchT = function (url, opts, ms) {
    opts = opts || {};
    var ctl = window.AbortController ? new AbortController() : null;
    if (ctl) opts.signal = ctl.signal;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 20000);
    return fetch(url, opts).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) { var e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
      return r;
    }, function (e) { clearTimeout(timer); throw e; });
  };
  A.json = function (url, ms, tries) {
    tries = tries == null ? 2 : tries;
    return A.fetchT(url, {}, ms).then(function (r) { return r.json(); }).catch(function (e) {
      if (tries > 1 && e.status !== 400) {
        return new Promise(function (res) { setTimeout(res, 900); }).then(function () { return A.json(url, ms, tries - 1); });
      }
      throw e;
    });
  };

  /* ---------- source status registry ---------- */
  A.sources = {};
  A.setSource = function (key, state, msg) {
    A.sources[key] = { state: state, msg: msg || "", at: new Date() };
    document.dispatchEvent(new CustomEvent("atlas:source", { detail: { key: key, state: state, msg: msg } }));
  };

  /* ---------- layers ---------- */
  var GIBS = "https://gibs.earthdata.nasa.gov";
  A.GIBS = GIBS;
  A.BASES = {
    modis: { id: "MODIS_Terra_CorrectedReflectance_TrueColor", name: "MODIS Terra true colour", level: "Level9", start: "2000-02-24" },
    viirs: { id: "VIIRS_SNPP_CorrectedReflectance_TrueColor", name: "VIIRS SNPP true colour", level: "Level9", start: "2015-11-24" },
  };
  A.baseFor = function (date) { return date >= A.parse("2016-01-01") ? A.BASES.viirs : A.BASES.modis; };

  var G = function (stops) { return stops; };
  A.LAYERS = [
    { id: "none", group: "Climate", name: "True colour only", sub: "No data overlay", cat: "earth", period: "daily", start: "2000-02-24",
      sci: "Corrected reflectance from MODIS (Terra, 2000–2015) and VIIRS (Suomi NPP, 2016–today): the planet as a camera in orbit sees it, cloud cover included.", sat: "Terra · Suomi NPP", inst: "MODIS · VIIRS", res: "250 m · 375 m" },
    { id: "lst", gibs: "MODIS_Terra_Land_Surface_Temp_Day", group: "Climate", name: "Land surface temperature", sub: "Daytime, MODIS Terra", cat: "temp", period: "daily", start: "2000-02-24", level: "Level7",
      sci: "Thermal infrared radiance converted to the skin temperature of the ground (not air temperature), measured on the ~10:30 am overpass. Clouds leave gaps.", sat: "Terra", inst: "MODIS bands 31–32", res: "1 km",
      legend: { stops: G(["#2b0b5c", "#2c5bd6", "#2fc1d3", "#9be15d", "#f6e04b", "#f08a24", "#c4161c"]), lo: "−25", hi: "45", unit: "°C" } },
    { id: "sst", gibs: "GHRSST_L4_MUR_Sea_Surface_Temperature", group: "Climate", name: "Sea surface temperature", sub: "GHRSST MUR L4", cat: "temp", period: "daily", start: "2002-06-01", level: "Level7",
      sci: "A gap-free daily ocean temperature analysis blending infrared and microwave satellites with buoys, from the Multi-scale Ultra-high Resolution project at NASA JPL.", sat: "Multi-mission", inst: "MODIS, AMSR2, AVHRR, VIIRS", res: "1 km",
      legend: { stops: G(["#1d0b6b", "#2154c9", "#22b0d6", "#5fd68e", "#f4e04d", "#f28a2e", "#b5172b"]), lo: "−2", hi: "32", unit: "°C" } },
    { id: "ssta", gibs: "GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies", group: "Climate", name: "Sea temperature anomaly", sub: "vs 2003–2014 mean", cat: "temp", period: "daily", start: "2002-06-01", level: "Level7",
      sci: "How much warmer or cooler today's sea surface is than the long-term mean for the same day. Marine heatwaves and El Niño show up in red.", sat: "Multi-mission", inst: "GHRSST MUR", res: "1 km",
      legend: { stops: G(["#08306b", "#2171b5", "#9ecae1", "#f7f7f7", "#fcae91", "#de2d26", "#67000d"]), lo: "−5", hi: "+5", unit: "°C anomaly" } },
    { id: "cloud", gibs: "MODIS_Terra_Cloud_Top_Temp_Day", group: "Climate", name: "Cloud top temperature", sub: "Daytime, MODIS Terra", cat: "cloud", period: "daily", start: "2000-02-24", level: "Level6",
      sci: "The temperature at the top of clouds. Very cold tops mean tall storm clouds reaching high into the troposphere.", sat: "Terra", inst: "MODIS", res: "5 km",
      legend: { stops: G(["#ffffff", "#c9b6ff", "#6f5bd6", "#2d6fd1", "#36b6c9", "#9fe08a"]), lo: "−80", hi: "+20", unit: "°C" } },
    { id: "no2", gibs: "OMI_Nitrogen_Dioxide_Tropo_Column", group: "Air", name: "Nitrogen dioxide", sub: "Tropospheric column, OMI", cat: "air", period: "daily", start: "2004-10-01", level: "Level6",
      sci: "NO₂ comes mostly from burning fuel in traffic, power plants and industry. OMI measures sunlight absorbed by NO₂ in the lower atmosphere.", sat: "Aura", inst: "Ozone Monitoring Instrument", res: "13 × 24 km",
      legend: { stops: G(["#fff7bc", "#fec44f", "#fe9929", "#ec7014", "#cc4c02", "#8c2d04"]), lo: "low", hi: "high", unit: "molecules/cm²" } },
    { id: "aod", gibs: "MODIS_Combined_Value_Added_AOD", group: "Air", name: "Aerosols (AOD)", sub: "MODIS Terra + Aqua", cat: "air", period: "daily", start: "2000-02-24", level: "Level6",
      sci: "Aerosol optical depth: how much smoke, dust, sea salt and haze dim sunlight passing through the atmosphere. Above 1 is very hazy.", sat: "Terra · Aqua", inst: "MODIS Dark Target + Deep Blue", res: "10 km",
      legend: { stops: G(["#fffccc", "#f7d97a", "#f2a344", "#d66a28", "#9b3416", "#5a1407"]), lo: "0", hi: "1+", unit: "unitless" } },
    { id: "ndvi", gibs: "MODIS_Terra_NDVI_8Day", group: "Land", name: "Vegetation (NDVI)", sub: "8-day composite", cat: "veg", period: "8day", start: "2000-02-18", level: "Level9",
      sci: "Normalized Difference Vegetation Index compares red and near-infrared light. Healthy leaves reflect infrared strongly, so greener means more active vegetation.", sat: "Terra", inst: "MODIS", res: "250 m",
      legend: { stops: G(["#8c6b3f", "#c8b57a", "#e9e6a6", "#9fd36b", "#3d9b35", "#0b5a1e"]), lo: "0", hi: "1", unit: "NDVI" } },
    { id: "forest", hansen: true, group: "Land", name: "Forest loss 2001–2024", sub: "Hansen Global Forest Change", cat: "forest", period: "static", start: "2000-01-01",
      sci: "Tree cover loss detected in Landsat imagery at 30 m: any stand-replacing disturbance, from clearing for farms to fire and logging. Static, cumulative 2001–2024.", sat: "Landsat 5, 7, 8, 9", inst: "TM · ETM+ · OLI", res: "30 m",
      credit: "Hansen/UMD/Google/USGS/NASA Global Forest Change v1.12",
      legend: { stops: G(["#ff9db0", "#ff3d6e", "#d4004f"]), lo: "2001", hi: "2024", unit: "year of loss" } },
    { id: "fire", gibs: "MODIS_Combined_Thermal_Anomalies_All", group: "Land", name: "Fires and hot spots", sub: "MODIS thermal anomalies", cat: "fire", period: "daily", start: "2000-11-01", level: "Level9",
      sci: "Pixels much hotter than their surroundings in the 4 µm infrared band: active fires, volcanoes and gas flares, from Terra and Aqua.", sat: "Terra · Aqua", inst: "MODIS", res: "1 km",
      legend: { stops: G(["#ffe08a", "#ff9d2e", "#ff4a1c", "#b30000"]), lo: "low", hi: "high", unit: "fire confidence" } },
    { id: "night", gibs: "VIIRS_SNPP_DayNightBand_At_Sensor_Radiance", group: "Land", name: "Night lights", sub: "VIIRS Day/Night Band", cat: "night", period: "daily", start: "2016-01-01", level: "Level8",
      sci: "A low-light sensor that sees city lights, fishing fleets, gas flares and moonlit clouds. Recent dates may not be processed yet.", sat: "Suomi NPP", inst: "VIIRS DNB", res: "750 m",
      legend: { stops: G(["#000000", "#2a2a3a", "#7d6f4f", "#e8c36a", "#ffffff"]), lo: "dark", hi: "bright", unit: "radiance" } },
    { id: "pop", gibs: "GPW_Population_Density", group: "Land", name: "Population density", sub: "SEDAC GPW v4, 5-year", cat: "night", period: "static5", start: "2000-01-01", level: "Level7",
      sci: "Gridded Population of the World: census counts spread over a grid. Snaps to the nearest edition (2000, 2005, 2010, 2015, 2020) at or before the timeline date.", sat: "Census data", inst: "SEDAC GPW v4", res: "1 km",
      legend: { stops: G(["#fff5eb", "#fdd0a2", "#fd8d3c", "#d94801", "#7f2704"]), lo: "1", hi: "1000+", unit: "people/km²" } },
    { id: "soil", gibs: "SMAP_L4_Analyzed_Root_Zone_Soil_Moisture", group: "Water", name: "Root-zone soil moisture", sub: "SMAP L4", cat: "water", period: "daily", start: "2015-03-31", level: "Level6",
      sci: "Water in the top metre of soil, from SMAP's L-band radiometer combined with a land model. Key for drought and crop stress.", sat: "SMAP", inst: "L-band radiometer", res: "9 km",
      legend: { stops: G(["#8c510a", "#d8b365", "#f6e8c3", "#c7eae5", "#5ab4ac", "#01665e"]), lo: "dry", hi: "wet", unit: "m³/m³" } },
    { id: "rain", gibs: "IMERG_Precipitation_Rate", group: "Water", name: "Precipitation rate", sub: "GPM IMERG", cat: "water", period: "daily", start: "2000-06-01", level: "Level6",
      sci: "Rain and snow rate merged from the GPM satellite constellation's microwave and infrared sensors, every 30 minutes.", sat: "GPM constellation", inst: "IMERG", res: "10 km",
      legend: { stops: G(["#a6e3ff", "#3aa0ff", "#2f5bea", "#7a2fd0", "#d02fb6", "#ff3b3b"]), lo: "0.1", hi: "50", unit: "mm/hr" } },
  ];
  A.layer = function (id) { for (var i = 0; i < A.LAYERS.length; i++) if (A.LAYERS[i].id === id) return A.LAYERS[i]; return null; };

  /* the date a layer can actually be requested for */
  A.snapDate = function (L, date) {
    if (L.period === "8day") {
      var y = date.getUTCFullYear();
      var j1 = Date.UTC(y, 0, 1);
      var doy = Math.floor((date.getTime() - j1) / DAY);
      return new Date(j1 + Math.floor(doy / 8) * 8 * DAY);
    }
    return date;
  };
  A.gibsId = function (L, date) {
    if (L.period === "static5") {
      var y = A.clamp(Math.floor(date.getUTCFullYear() / 5) * 5, 2000, 2020);
      return L.gibs + "_" + y;
    }
    return L.gibs;
  };
  A.wms = function (id, date, w, h, bbox, fmt, crs) {
    crs = crs || "EPSG:4326";
    var path = crs === "EPSG:4326" ? "epsg4326" : "epsg3857";
    var u = GIBS + "/wms/" + path + "/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=" + id +
      "&CRS=" + crs + "&BBOX=" + (bbox || "-90,-180,90,180") + "&WIDTH=" + w + "&HEIGHT=" + h +
      "&FORMAT=" + (fmt === "jpeg" ? "image/jpeg" : "image/png") + "&TRANSPARENT=" + (fmt === "jpeg" ? "false" : "true");
    if (date) u += "&TIME=" + A.fmt(date);
    return u;
  };
  /* returns ImageBitmap, or null when the server sent an empty image for that date */
  A.gibsBitmap = function (id, date, w, h, bbox, fmt) {
    var url = A.wms(id, date, w, h, bbox, fmt);
    return A.fetchT(url, { mode: "cors" }, 45000).then(function (r) { return r.blob(); }).then(function (b) {
      var min = fmt === "jpeg" ? Math.max(6000, w * h * 0.04) : 2000;
      if (b.size <= min) return null;
      if (b.type && b.type.indexOf("image") !== 0) return null;
      return createImageBitmap(b).then(function (bmp) { return hasData(bmp, fmt) ? bmp : null; });
    });
  };
  /* reject images that decode but hold no data: all transparent, or (true colour) nearly all black */
  function hasData(bmp, fmt) {
    try {
      var W = 128, H = 64, c = document.createElement("canvas");
      c.width = W; c.height = H;
      var x = c.getContext("2d");
      x.drawImage(bmp, 0, 0, W, H);
      var d = x.getImageData(0, 0, W, H).data, n = 0;
      for (var i = 0; i < d.length; i += 4) {
        if (fmt === "jpeg" ? d[i] + d[i + 1] + d[i + 2] > 24 : d[i + 3] > 10) n++;
      }
      return fmt === "jpeg" ? n > W * H * 0.08 : n > 0;
    } catch (e) { return true; }
  }
  /* walk back day by day (or 8-day period) from `from` until data exists */
  A.findLatest = function (id, from, maxBack, w, h, fmt, L) {
    var tries = [];
    var d = from;
    for (var i = 0; i < maxBack; i++) {
      var s = L ? A.snapDate(L, d) : d;
      if (!tries.length || A.fmt(tries[tries.length - 1]) !== A.fmt(s)) tries.push(s);
      d = A.addDays(d, L && L.period === "8day" ? -8 : -1);
    }
    var k = 0;
    function next() {
      if (k >= tries.length) return Promise.resolve(null);
      var dt = tries[k++];
      return A.gibsBitmap(id, dt, w, h, null, fmt).then(function (bmp) {
        return bmp ? { date: dt, bitmap: bmp } : next();
      });
    }
    return next();
  };

  /* ---------- GIBS colormaps (legend + value lookup) ---------- */
  A.colormap = function (id) {
    var key = "cm:" + id;
    var c = A.store.get(key);
    if (c) return Promise.resolve(c);
    /* the GIBS colormap service does not send CORS headers, so browsers cannot read it:
       the app uses its descriptive legends instead of requesting a file that always fails */
    if (A.cmBlocked !== false) return Promise.reject(new Error("colormaps unavailable"));
    return A.fetchT(GIBS + "/colormaps/v1.3/" + id + ".xml", {}, 15000).catch(function (e) {
      if (!e.status) A.cmBlocked = true;
      throw e;
    }).then(function (r) { return r.text(); }).then(function (txt) {
      var xml = new DOMParser().parseFromString(txt, "application/xml");
      var maps = xml.getElementsByTagName("ColorMap");
      var entries = [], unit = "", title = "";
      for (var m = 0; m < maps.length; m++) {
        var es = maps[m].getElementsByTagName("ColorMapEntry");
        var got = [];
        for (var i = 0; i < es.length; i++) {
          var e = es[i];
          if (e.getAttribute("transparent") === "true") continue;
          var rgb = (e.getAttribute("rgb") || "").split(",").map(Number);
          if (rgb.length < 3) continue;
          got.push({ rgb: rgb, label: e.getAttribute("label") || e.getAttribute("value") || "" });
        }
        if (got.length > entries.length) {
          entries = got;
          unit = maps[m].getAttribute("units") || "";
          title = maps[m].getAttribute("title") || "";
        }
      }
      if (entries.length < 2) throw new Error("no colormap entries");
      var out = { entries: entries, unit: unit, title: title };
      A.store.set(key, out, true);
      return out;
    });
  };
  A.cmGradient = function (cm) {
    var n = cm.entries.length, stops = [], k = Math.min(24, n);
    for (var i = 0; i < k; i++) {
      var e = cm.entries[Math.round((i / (k - 1)) * (n - 1))];
      stops.push("rgb(" + e.rgb.join(",") + ") " + ((i / (k - 1)) * 100).toFixed(1) + "%");
    }
    return "linear-gradient(90deg," + stops.join(",") + ")";
  };
  A.cmLookup = function (cm, r, g, b) {
    var best = null, bd = 1e9;
    for (var i = 0; i < cm.entries.length; i++) {
      var e = cm.entries[i].rgb;
      var d = (e[0] - r) * (e[0] - r) + (e[1] - g) * (e[1] - g) + (e[2] - b) * (e[2] - b);
      if (d < bd) { bd = d; best = cm.entries[i]; }
    }
    return best && bd < 2500 ? best : null;
  };

  /* ---------- Hansen forest loss, stitched to an equirectangular canvas ---------- */
  A.HANSEN = "https://storage.googleapis.com/earthenginepartners-hansen/tiles/gfc_v1.12/loss_alpha/{z}/{x}/{y}.png";
  A.hansenCanvas = function (z, outW) {
    var n = Math.pow(2, z), T = 256, merc = document.createElement("canvas");
    merc.width = merc.height = n * T;
    var mctx = merc.getContext("2d");
    var jobs = [];
    for (var x = 0; x < n; x++) for (var y = 0; y < n; y++) (function (x, y) {
      var url = A.HANSEN.replace("{z}", z).replace("{x}", x).replace("{y}", y);
      jobs.push(A.fetchT(url, { mode: "cors" }, 30000).then(function (r) { return r.blob(); }).then(createImageBitmap).then(function (bm) {
        mctx.drawImage(bm, x * T, y * T);
        return 1;
      }).catch(function () { return 0; }));
    })(x, y);
    return Promise.all(jobs).then(function (ok) {
      if (ok.reduce(function (a, b) { return a + b; }, 0) === 0) throw new Error("no Hansen tiles");
      var W = outW, H = outW / 2, out = document.createElement("canvas");
      out.width = W; out.height = H;
      var ctx = out.getContext("2d");
      var S = n * T;
      for (var py = 0; py < H; py++) {
        var lat = 90 - ((py + 0.5) / H) * 180;
        if (Math.abs(lat) > 85) continue;
        var r = (lat * Math.PI) / 180;
        var my = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * S;
        ctx.drawImage(merc, 0, Math.floor(my), S, 1, 0, py, W, 1);
      }
      return out;
    });
  };

  /* ---------- Open-Meteo, place names ---------- */
  A.rkey = function (lat, lon) { return lat.toFixed(1) + "," + lon.toFixed(1); };
  function cached(prefix, lat, lon, fn) {
    var k = prefix + A.rkey(lat, lon), c = A.store.get(k);
    if (c) return Promise.resolve(c);
    return fn().then(function (v) { A.store.set(k, v); return v; });
  }
  A.weather = function (lat, lon) {
    return cached("wx:", lat, lon, function () {
      return A.json("https://api.open-meteo.com/v1/forecast?latitude=" + lat.toFixed(3) + "&longitude=" + lon.toFixed(3) +
        "&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation,cloud_cover&timezone=auto", 15000);
    });
  };
  A.air = function (lat, lon) {
    return cached("aq:", lat, lon, function () {
      return A.json("https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + lat.toFixed(3) + "&longitude=" + lon.toFixed(3) +
        "&current=pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide,us_aqi&hourly=pm2_5,us_aqi&forecast_days=3&timezone=auto", 15000);
    });
  };
  A.climate = function (lat, lon) {
    return cached("cl:", lat, lon, function () {
      var end = A.fmt(A.addDays(A.todayUTC(), -7));
      return A.json("https://archive-api.open-meteo.com/v1/archive?latitude=" + lat.toFixed(2) + "&longitude=" + lon.toFixed(2) +
        "&start_date=1950-01-01&end_date=" + end + "&daily=temperature_2m_mean,precipitation_sum&timezone=auto", 60000, 1).then(A.yearly);
    });
  };
  A.yearly = function (j) {
    var d = j.daily || {}, t = d.time || [], tm = d.temperature_2m_mean || [], pr = d.precipitation_sum || [];
    var by = {};
    for (var i = 0; i < t.length; i++) {
      var y = +t[i].slice(0, 4);
      var o = by[y] || (by[y] = { n: 0, ts: 0, tn: 0, ps: 0 });
      o.n++;
      if (tm[i] != null) { o.ts += tm[i]; o.tn++; }
      if (pr[i] != null) o.ps += pr[i];
    }
    var years = [];
    Object.keys(by).forEach(function (y) {
      var o = by[y];
      if (o.n >= 360 && o.tn >= 330) years.push({ year: +y, temp: o.ts / o.tn, precip: o.ps });
    });
    years.sort(function (a, b) { return a.year - b.year; });
    return { years: years, elevation: j.elevation };
  };
  A.lsq = function (xs, ys) {
    var n = xs.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (var i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; }
    var m = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return { m: m, b: (sy - m * sx) / n };
  };
  A.placeName = function (lat, lon) {
    return cached("pn:", lat, lon, function () {
      return A.json("https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=" + lat.toFixed(4) + "&longitude=" + lon.toFixed(4) + "&localityLanguage=en", 10000, 1).then(function (j) {
        var city = j.city || j.locality || "";
        var parts = [city, j.principalSubdivision, j.countryName].filter(function (x, i, a) { return x && a.indexOf(x) === i; });
        if (!parts.length) {
          var info = (j.localityInfo && j.localityInfo.informative) || [];
          for (var i = 0; i < info.length; i++) if (/ocean|sea|gulf|bay/i.test(info[i].name || "")) return { name: info[i].name, sub: "Open water" };
          return { name: "Open ocean or remote area", sub: "" };
        }
        return { name: parts[0], sub: parts.slice(1).join(", ") };
      });
    });
  };
  A.geocode = function (q) {
    return A.json("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(q) + "&count=6&language=en&format=json", 10000, 1).then(function (j) { return j.results || []; });
  };

  /* AQI category (US EPA) */
  A.aqiCat = function (v) {
    if (v == null) return { c: "#93a4c3", t: "No data" };
    if (v <= 50) return { c: "#3ee08f", t: "Good" };
    if (v <= 100) return { c: "#f5d93b", t: "Moderate" };
    if (v <= 150) return { c: "#ff9a3c", t: "Unhealthy for sensitive groups" };
    if (v <= 200) return { c: "#ff4d5e", t: "Unhealthy" };
    if (v <= 300) return { c: "#b065ff", t: "Very unhealthy" };
    return { c: "#a3243b", t: "Hazardous" };
  };

  /* ---------- events, earthquakes, GISTEMP ---------- */
  A.EVCAT = {
    wildfires: { c: "#ff7a3d", n: "Wildfires", g: "🔥" },
    severeStorms: { c: "#a08bff", n: "Severe storms", g: "🌀" },
    volcanoes: { c: "#ff4a5c", n: "Volcanoes", g: "🌋" },
    seaLakeIce: { c: "#8fe3ff", n: "Sea and lake ice", g: "🧊" },
    floods: { c: "#3fa9ff", n: "Floods", g: "🌊" },
    drought: { c: "#e6c07b", n: "Drought", g: "☀" },
    dustHaze: { c: "#d8b07a", n: "Dust and haze", g: "🌫" },
    landslides: { c: "#c99a6a", n: "Landslides", g: "⛰" },
    snow: { c: "#ffffff", n: "Snow", g: "❄" },
    tempExtremes: { c: "#ffb347", n: "Temperature extremes", g: "🌡" },
    waterColor: { c: "#3ee0c0", n: "Water colour", g: "💧" },
    earthquakes: { c: "#ffd34a", n: "Earthquakes", g: "◎" },
    manmade: { c: "#bbbbbb", n: "Manmade", g: "⚠" },
  };
  A.loadEonet = function () {
    A.setSource("eonet", "load");
    return A.json("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=300", 30000).then(function (j) {
      var evs = (j.events || []).map(function (e) {
        var cat = (e.categories && e.categories[0] && e.categories[0].id) || "manmade";
        var geo = e.geometry || [];
        var last = geo[geo.length - 1];
        if (!last) return null;
        var lon, lat;
        if (last.type === "Point") { lon = last.coordinates[0]; lat = last.coordinates[1]; }
        else {
          var ring = (last.coordinates && last.coordinates[0]) || [];
          lon = 0; lat = 0;
          ring.forEach(function (p) { lon += p[0]; lat += p[1]; });
          lon /= ring.length || 1; lat /= ring.length || 1;
        }
        var track = geo.filter(function (g) { return g.type === "Point"; }).map(function (g) { return [g.coordinates[1], g.coordinates[0]]; });
        var src = (e.sources && e.sources[0]) || {};
        return { id: e.id, title: e.title, cat: cat, lat: lat, lon: lon, date: last.date, track: track,
          mag: last.magnitudeValue ? last.magnitudeValue + " " + (last.magnitudeUnit || "") : "", link: src.url || e.link, srcId: src.id || "" };
      }).filter(Boolean);
      A.store.set("eonet", evs, true);
      A.events = evs;
      A.setSource("eonet", "ok", evs.length + " events");
      return evs;
    }).catch(function (e) {
      var c = A.store.get("eonet");
      A.events = c || [];
      A.setSource("eonet", "fail", c ? "offline, showing cached" : "unavailable");
      if (!c) throw e;
      return c;
    });
  };
  A.loadQuakes = function () {
    A.setSource("usgs", "load");
    return A.json("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson", 20000).then(function (j) {
      var q = (j.features || []).map(function (f) {
        var p = f.properties, c = f.geometry.coordinates;
        return { id: f.id, mag: p.mag, place: p.place, time: p.time, url: p.url, tsunami: p.tsunami, lon: c[0], lat: c[1], depth: c[2] };
      });
      A.store.set("usgs", q, true);
      A.quakes = q;
      A.setSource("usgs", "ok", q.length + " quakes");
      return q;
    }).catch(function (e) {
      var c = A.store.get("usgs");
      A.quakes = c || [];
      A.setSource("usgs", "fail", c ? "offline, showing cached" : "unavailable");
      if (!c) throw e;
      return c;
    });
  };
  A.parseGistemp = function (txt) {
    var lines = txt.split(/\r?\n/), head = -1;
    for (var i = 0; i < lines.length; i++) if (/^Year,/.test(lines[i])) { head = i; break; }
    if (head < 0) throw new Error("bad GISTEMP file");
    var cols = lines[head].split(","), jd = cols.indexOf("J-D"), out = [];
    for (var k = head + 1; k < lines.length; k++) {
      var c = lines[k].split(",");
      if (!/^\d{4}$/.test(c[0])) continue;
      var v = parseFloat(c[jd]), partial = 0;
      if (isNaN(v)) {
        var s = 0, n = 0;
        for (var m = 1; m <= 12; m++) { var x = parseFloat(c[m]); if (!isNaN(x)) { s += x; n++; } }
        if (!n) continue;
        v = s / n; partial = n;
      }
      out.push({ year: +c[0], anom: Math.round(v * 100) / 100, partial: partial });
    }
    return out;
  };
  A.loadGistemp = function () {
    /* NASA's GISTEMP server sends no CORS headers, so the browser reads the bundled copy of the same file:
       from the page when it is inlined, otherwise from gistemp_global.csv beside the page */
    A.setSource("gistemp", "load");
    var el = document.getElementById("gistemp-data");
    var inline = el ? el.textContent.trim() : "";
    var get = inline ? Promise.resolve(inline) :
      /^https?:$/.test(location.protocol) ? A.fetchT("gistemp_global.csv", { cache: "no-cache" }, 10000).then(function (r) { return r.text(); }) :
      Promise.reject(new Error("bundled file needs http(s)"));
    return get.then(function (txt) {
      var d = A.parseGistemp(txt);
      A.gistemp = { rows: d, live: false };
      A.setSource("gistemp", "ok", "bundled copy");
      return A.gistemp;
    }).catch(function (e) {
      if (A.gistemp) { A.setSource("gistemp", "ok", "bundled copy"); return A.gistemp; }
      A.setSource("gistemp", "fail", "unavailable");
      throw e;
    });
  };
})();
