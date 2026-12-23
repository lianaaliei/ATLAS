# 🌍 ATLAS · Living Earth

**A living Earth atlas in your browser.**
Live NASA satellite layers, natural events, earthquakes and climate trends on an interactive 3D globe. Scrub through 25 years of imagery, compare two dates side by side, and tap any place on Earth to see its weather, air quality and how its climate has changed since 1950.

[Features](#-features) · [Layers](#-layers) · [Run it](#-run-it-locally) · [Deploy](#-deploy-for-free) · [How it works](#-how-it-works) · [Data sources](#-data-sources)

---

## ✨ Features

- **3D globe and 2D map.** A WebGL globe you can drag, pinch and zoom, and a full-resolution Leaflet map for close-ups.
- **Satellite layers.** 13 data overlays from NASA GIBS and Global Forest Change on top of true colour imagery, each with its legend, opacity and description.
- **Timeline.** Move through any date since 2000, or press play to animate day by day, month by month or year by year.
- **Region analysis.** Tap anywhere to get live weather, air quality and a 70-year climate trend for that spot.
- **Compare time.** Swipe, side-by-side or pixel *difference* mode for two dates over the same region, plus ready-made presets:
  Aral Sea, Lake Poopó, Amazon deforestation in Rondônia, the Dead Sea, Lake Mead, the 2019 Australian fires and Arctic sea ice.
- **Insights.** Warming stripes and the global temperature anomaly since 1880, open natural events, and the strongest earthquake of the week.
- **Place search.** Jump to any city or region by name.
- **Always fresh.** Every feed is fetched when the app opens, again every 15 minutes, and on demand with **Refresh**.
- **Installable.** Works as a PWA, so it can be added to a phone or desktop home screen.
- **Responsive.** Designed for every screen, from small phones to large desktops (see below).

---

## 🛰 Layers

| Group | Layers |
|---|---|
| Base | MODIS Terra true colour, VIIRS SNPP true colour |
| Climate | Land surface temperature, sea surface temperature, sea temperature anomaly, cloud top temperature |
| Air | Nitrogen dioxide, aerosols (AOD) |
| Land | Vegetation (NDVI), forest loss 2001–2024, fires and hot spots, night lights, population density |
| Water | Root-zone soil moisture, precipitation rate |

---

## 📱 Responsive layout

| Screen | Layout |
|---|---|
| Desktop and landscape tablets | Side panels on the left and right, full timeline with slider and play controls |
| Portrait phones and tablets (up to 1100 px) | Panels become draggable bottom sheets, layer categories scroll under the top bar, search and tools move into compact buttons |
| Landscape phones | Narrow side panels so the globe stays in view |
| Small phones (360 px and below) | Tighter timeline and condensed controls |

Touch targets are at least 44 px, safe areas on notched phones are respected, and animations are reduced when the system asks for reduced motion.

---

## 🚀 Run it locally

No build step and no install. Serve the folder over HTTP (the service worker and data files need it):

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly also works, but offline caching is turned off in that mode.

---

## 🌐 Deploy for free

The app is fully static, so any static host works.

**GitHub Pages**
1. Create a public repository and upload all files in this folder.
2. Go to **Settings → Pages**, choose *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. Your site goes live at `https://<username>.github.io/<repo-name>/`.

**Netlify or Cloudflare Pages:** drag and drop the folder, no settings needed.

---

## ⚙️ How it works

```
Sources                      Browser data layer               Visualizations
NASA GIBS WMS / WMTS   ─┐    fetch + retry + memory cache    ┌─ Three.js globe
Hansen GFC tiles        │    latest-date discovery           ├─ Leaflet 2D map
Open-Meteo APIs         ├──► refresh every 15 min       ───► ├─ Compare swipe / diff
NASA EONET · USGS       │    trends · pixel difference       ├─ Chart.js analysis
NASA GISTEMP v4        ─┘                                    └─ Insights
```

- **Latest imagery:** each layer is requested for yesterday, then one day back at a time for up to 10 days, until a processed image is found.
- **Climate trend:** daily ERA5 values since 1950 are averaged into complete years and fitted with a least-squares line, reported per decade. "Warming since the 1950s" is the last 10 complete years minus the 1950–1959 mean.
- **Layer value:** the pixel under a tap is read from the layer image and shown as a swatch to compare with the legend.
- **Difference:** both dates are drawn to canvases and compared pixel by pixel (RGB distance), shown as a heatmap with the share of changed pixels.
- **Offline:** a service worker caches the app shell; live data always comes from the network.

---

## 🗂 Project structure

```
index.html            layout, panels and the About dialog
atlas.css             design system and responsive layouts
atlas-data.js         layers, feeds, caching, date discovery
atlas-globe.js        Three.js globe
atlas-map.js          Leaflet map, compare and difference
atlas-ui.js           panels, timeline, analysis, insights, presets
chart.js              Chart.js
gistemp_global.csv    bundled NASA GISTEMP v4 annual series
manifest.json, sw.js  PWA manifest and service worker
icon.svg              app icon
```

**Tech stack:** HTML, CSS, JavaScript · Three.js (WebGL) · Leaflet · Chart.js · Canvas 2D · OGC WMS/WMTS · REST/GeoJSON · PWA

---

## 📚 Data sources

- [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api): MODIS, VIIRS, GHRSST MUR, OMI, SMAP, GPM IMERG and SEDAC imagery
- [Global Forest Change v1.12](https://glad.earthengine.app/view/global-forest-change) (Hansen/UMD/Google/USGS/NASA): tree cover loss 2001–2024
- [Open-Meteo](https://open-meteo.com/): forecast, air quality (CAMS), ERA5 archive and geocoding
- [NASA EONET v3](https://eonet.gsfc.nasa.gov/): open natural events
- [USGS](https://earthquake.usgs.gov/earthquakes/feeds/): M4.5+ earthquakes, past 7 days
- [NASA GISTEMP v4](https://data.giss.nasa.gov/gistemp/): global land-ocean temperature anomaly
- [BigDataCloud](https://www.bigdatacloud.com/free-api/free-reverse-geocode-to-city-api): place names for tapped points

---

## ⚠️ Limitations

- Imagery is a visualization, not raw science data, so values read from colours are approximate.
- Single-day true colour images include clouds, and some layers have gaps on certain dates.
- ERA5 at a single grid cell is a model estimate; the Open-Meteo archive is rate-limited, so results are cached per location.
- The globe texture is about 9 km per pixel; zoom into the 2D map for full resolution.

## 🛣 Roadmap

- A Python/Django API for caching and scheduled ingestion
- Google Earth Engine for server-side raster statistics (NDVI and forest loss per region)
- Mapbox vector basemaps and faster tiles

---

Imagery courtesy of NASA GIBS / EOSDIS. All data comes from the public sources listed above.
