/* GoTrre — carte Leaflet : fonds de carte (Carte hors ligne / Plan / Satellite)
 * et couches fonctionnelles (routes, noms de lieux, frontières, côtes). */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /*  Constantes                                                        */
  /* ------------------------------------------------------------------ */

  const THEMES = {
    day: {
      land: { color: '#9fb6c9', weight: 0.8, opacity: 1, fillColor: '#d9e8f5', fillOpacity: 1 },
      hover: { weight: 1.6, fillColor: '#c4dcee' },
      highlight: { color: '#1f7d51', weight: 2, fillColor: '#9ed9bd', fillOpacity: 0.85 },
      border: { color: '#4d7799', weight: 0.9, opacity: 0.95 },
      coast: { color: '#2f5f82', weight: 1.6, opacity: 1 },
      position: '#2aa06a'
    },
    night: {
      land: { color: '#4d4d4d', weight: 0.8, opacity: 1, fillColor: '#2b2b2b', fillOpacity: 1 },
      hover: { weight: 1.6, fillColor: '#333333' },
      highlight: { color: '#ffffff', weight: 2, fillColor: '#3d3d3d', fillOpacity: 0.9 },
      border: { color: '#9a9a9a', weight: 0.9, opacity: 0.9 },
      coast: { color: '#ffffff', weight: 1.7, opacity: 1 },
      position: '#ffffff'
    }
  };

  const CARTO = 'https://{s}.basemaps.cartocdn.com/';
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';

  // Fonds de carte (un seul actif à la fois).
  const BASES = {
    local: { label: 'Carte', online: false, tiles: null },
    plan: {
      label: 'Plan',
      online: true,
      tiles: function (theme) {
        return {
          url: theme === 'night'
            ? CARTO + 'dark_nolabels/{z}/{x}/{y}{r}.png'
            : CARTO + 'rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png',
          options: { subdomains: 'abcd', maxZoom: 19, attribution: '© OpenStreetMap · © CARTO' }
        };
      }
    },
    satellite: {
      label: 'Satellite',
      online: true,
      tiles: function () {
        return {
          url: ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}',
          options: { maxZoom: 19, attribution: 'Imagerie : Esri, Maxar, Earthstar Geographics' }
        };
      }
    }
  };

  // Étiquettes en ligne, selon le fond (le fond « Carte » utilise ses noms locaux).
  const LABEL_TILES = {
    plan: function (theme) {
      return {
        url: theme === 'night'
          ? CARTO + 'dark_only_labels/{z}/{x}/{y}{r}.png'
          : CARTO + 'rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',
        options: { subdomains: 'abcd', maxZoom: 19 }
      };
    },
    satellite: function () {
      return {
        url: ESRI + 'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        options: { maxZoom: 19, attribution: 'Étiquettes : Esri' }
      };
    }
  };

  // Sources de routes.
  const ROAD_SOURCES = {
    esri: {
      label: 'Esri Transportation',
      online: true,
      url: ESRI + 'World_Transportation/MapServer/tile/{z}/{y}/{x}',
      options: { maxZoom: 19, attribution: 'Routes : Esri' }
    },
    local: { label: 'Natural Earth', online: false }
  };

  // Routes locales : classes (rang plus grand = route plus importante).
  const ROAD_RANKS = {
    'Major Highway': 3,
    'Beltway': 3,
    'Bypass': 3,
    'Secondary Highway': 2,
    'Road': 1,
    'Unknown': 1,
    'Track': 0,
    'Ferry Route': -1
  };

  const ROAD_PALETTES = {
    day: { casing: 'rgba(31, 125, 81, 0.55)', r3: '#2aa06a', r2: '#4dbb82', r1: '#7ed0a4', r0: '#b6dfc8', ferry: '#2f78b5' },
    night: { casing: 'rgba(0, 0, 0, 0.7)', r3: '#ffffff', r2: '#d2d2d2', r1: '#9c9c9c', r0: '#777777', ferry: '#bdbdbd' },
    satellite: { casing: 'rgba(0, 0, 0, 0.6)', r3: '#ffc15a', r2: '#ffe3a8', r1: '#ffffff', r0: '#e8e8e8', ferry: '#7cc4ff' }
  };

  const LOCAL_ROADS_MIN_ZOOM = 2;
  const LOCAL_ROADS_NATIVE_MAX_ZOOM = 10;
  const LOCAL_ROADS_MAX_ZOOM = 19;
  const VT_EXTENT = 4096;

  const DEFAULT_PREFS = {
    base: 'local',
    roads: true,
    roadSource: 'local',
    roadOpacity: 100,
    labels: true,
    borders: true,
    coast: true
  };

  const PREFS_KEY = 'gotrre-prefs';

  /* ------------------------------------------------------------------ */
  /*  Stockage local (tolérant aux navigateurs qui le bloquent)         */
  /* ------------------------------------------------------------------ */

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* ignoré */ }
  }

  function readPrefs() {
    let stored = {};
    try { stored = JSON.parse(storageGet(PREFS_KEY) || '{}') || {}; } catch (e) { stored = {}; }
    const prefs = Object.assign({}, DEFAULT_PREFS, stored);
    if (!BASES[prefs.base]) prefs.base = DEFAULT_PREFS.base;
    if (!ROAD_SOURCES[prefs.roadSource]) prefs.roadSource = DEFAULT_PREFS.roadSource;
    prefs.roadOpacity = Math.min(100, Math.max(20, Number(prefs.roadOpacity) || DEFAULT_PREFS.roadOpacity));
    ['roads', 'labels', 'borders', 'coast'].forEach(function (key) {
      prefs[key] = Boolean(prefs[key]);
    });
    return prefs;
  }

  const prefs = readPrefs();

  function savePrefs() {
    storageSet(PREFS_KEY, JSON.stringify(prefs));
  }

  const storedTheme = storageGet('gotrre-theme');
  let theme = storedTheme === 'night' || storedTheme === 'day'
    ? storedTheme
    : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day');

  let lastBase = prefs.base === 'satellite' ? 'local' : prefs.base;

  /* ------------------------------------------------------------------ */
  /*  Carte                                                             */
  /* ------------------------------------------------------------------ */

  const map = L.map('map', {
    center: [18, 0],
    zoom: 2,
    minZoom: 1,
    maxZoom: 19,
    worldCopyJump: true,
    zoomControl: false,
    attributionControl: true
  });

  L.control.zoom({
    position: 'bottomright',
    zoomInTitle: 'Zoom avant',
    zoomOutTitle: 'Zoom arrière'
  }).addTo(map);

  // Le zoom arrière est limité à la largeur de l'écran : le monde occupe
  // toujours au moins toute la largeur visible, sans océan vide autour.
  function widthLimitedMinZoom() {
    const size = map.getSize();
    const width = size && size.x > 0
      ? size.x
      : (document.getElementById('map').clientWidth || window.innerWidth);
    return Math.max(1, Math.ceil(Math.log(width / 256) / Math.LN2));
  }

  function applyWidthLimitedMinZoom() {
    const next = widthLimitedMinZoom();
    if (next !== map.getMinZoom()) map.setMinZoom(next);
  }

  applyWidthLimitedMinZoom();
  map.on('resize', applyWidthLimitedMinZoom);

  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
  map.attributionControl.setPrefix('GoTrre');

  // Ordre d'empilement (z-index) :
  //   200 fond raster · 400 pays (cliquables) · 405 frontières/côtes · 410 routes · 430 noms en ligne
  // Les couches de lignes et de tuiles ne captent pas les clics : les pays restent cliquables.
  function makePane(name, zIndex) {
    const pane = map.createPane(name);
    pane.style.zIndex = zIndex;
    pane.style.pointerEvents = 'none';
    return pane;
  }

  makePane('linesPane', 405);
  makePane('roadsPane', 410);
  makePane('routePane', 420);
  makePane('placesPane', 430);

  const linesRenderer = L.canvas({ pane: 'linesPane', padding: 0.5 });

  /* ------------------------------------------------------------------ */
  /*  Éléments de la page                                               */
  /* ------------------------------------------------------------------ */

  function byId(id) { return document.getElementById(id); }

  const appEl = byId('app');
  const statusEl = byId('status');
  const searchEl = byId('search');
  const listEl = byId('countries-list');
  const locateBtn = byId('locate');
  const themeBtn = byId('theme');
  const satelliteBtn = byId('satellite');
  const routeAssistantBtn = byId('route-assistant');
  const routeCard = byId('route-card');
  const routeOriginEl = byId('route-origin');
  const routeDestinationEl = byId('route-destination');
  const routeResultEl = byId('route-result');
  const routeGoBtn = byId('route-go');
  const routeClearBtn = byId('route-clear');
  const routeModeBtns = Array.prototype.slice.call(document.querySelectorAll('.route-mode'));
  const menuToggleBtn = byId('menu-toggle');
  const sidebarCloseBtn = byId('sidebar-close');
  const menuBackdropEl = byId('menu-backdrop');
  const sidebarEl = byId('sidebar');
  const sidebarPinToggle = byId('sidebar-pin-toggle');
  const menuMainEl = byId('menu-main');
  const menuSubviewEl = byId('menu-subview');
  const subviewTitleEl = byId('subview-title');
  const subviewBackBtn = byId('subview-back');
  const infoCardEl = byId('info-card');
  const infoSaveBtn = byId('info-save');
  const baseButtons = Array.prototype.slice.call(document.querySelectorAll('.basemap-option'));

  const layerRows = {
    roads: { row: byId('row-roads'), input: byId('layer-roads'), hint: byId('roads-hint') },
    labels: { row: byId('row-labels'), input: byId('layer-labels'), hint: byId('labels-hint') },
    borders: { row: byId('row-borders'), input: byId('layer-borders'), hint: byId('borders-hint') },
    coast: { row: byId('row-coast'), input: byId('layer-coast'), hint: byId('coast-hint') }
  };
  const roadsSourceEl = byId('roads-source');
  const roadsOpacityEl = byId('roads-opacity');
  const roadsOpacityValueEl = byId('roads-opacity-value');
  const roadsBadgeEl = byId('roads-badge');
  const labelsBadgeEl = byId('labels-badge');

  /* ------------------------------------------------------------------ */
  /*  Données vectorielles locales (pays, frontières, côtes, noms)       */
  /* ------------------------------------------------------------------ */

  // Trois copies du monde (-360°, 0°, +360°) pour défiler horizontalement
  // à l'infini sans jamais tomber sur une zone vide.
  const WORLD_OFFSETS = [-360, 0, 360];

  function shiftGeojson(data, offset) {
    const copy = JSON.parse(JSON.stringify(data));
    function shift(coords) {
      if (!Array.isArray(coords) || !coords.length) return;
      if (typeof coords[0] === 'number') {
        coords[0] += offset;
        return;
      }
      for (let i = 0; i < coords.length; i++) shift(coords[i]);
    }
    copy.features.forEach(function (feature) {
      if (feature.geometry && feature.geometry.coordinates) {
        shift(feature.geometry.coordinates);
      }
    });
    return copy;
  }

  function wrappedGeoJson(data, options) {
    return L.layerGroup(WORLD_OFFSETS.map(function (offset) {
      return L.geoJSON(offset === 0 ? data : shiftGeojson(data, offset), options);
    }));
  }

  function setGroupStyle(group, style) {
    if (!group) return;
    group.eachLayer(function (copy) {
      if (copy.setStyle) copy.setStyle(style);
    });
  }

  function eachCountryLayer(fn) {
    if (!countriesLayer) return;
    countriesLayer.eachLayer(function (copy) {
      if (copy.eachLayer) copy.eachLayer(fn);
      else fn(copy);
    });
  }

  let countriesLayer = null;
  let bordersLayer = null;
  let coastlineLayer = null;
  let majorLabels = null;
  let minorLabels = null;
  let selectedLayer = null;
  let countriesData = null;
  let labelsData = null;
  let selectedDestination = null;
  let pendingSearch = null;

  let baseLayer = null;
  let labelsRaster = null;
  let roadsLayer = null;
  let roadsToken = 0;
  let roadsDataPromise = null;
  let roadsIndex = null;

  let watchId = null;
  let userMarker = null;
  let accuracyCircle = null;
  let lastPosition = null;

  let routeMode = 'driving';
  let routeLayer = null;
  let routeToken = 0;
  let searchToken = 0;

  /* ------------------------------------------------------------------ */
  /*  Utilitaires                                                       */
  /* ------------------------------------------------------------------ */

  function setStatus(message, kind, sticky) {
    statusEl.textContent = message;
    statusEl.className = 'status' + (kind ? ' ' + kind : '');
    if (sticky) statusEl.dataset.sticky = '1';
    else delete statusEl.dataset.sticky;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function normalize(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['’`]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function compact(value) {
    return normalize(value).replace(/[^a-z0-9]/g, '');
  }

  function wrapLng(lng) {
    return ((Number(lng) + 180) % 360 + 360) % 360 - 180;
  }

  function formatNumber(value) {
    if (value == null) return '—';
    return new Intl.NumberFormat('fr-FR').format(value);
  }

  function formatDistance(metres) {
    if (!isFinite(metres)) return '—';
    if (metres < 1000) return Math.round(metres) + ' m';
    return (metres / 1000).toFixed(metres < 10000 ? 1 : 0) + ' km';
  }

  function formatDuration(seconds) {
    if (!isFinite(seconds)) return '—';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return minutes + ' min';
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? hours + ' h ' + String(rest).padStart(2, '0') : hours + ' h';
  }

  function straightDistance(a, b) {
    const radius = 6371000;
    const toRad = Math.PI / 180;
    const dLat = (b[1] - a[1]) * toRad;
    const dLng = (b[0] - a[0]) * toRad;
    const lat1 = a[1] * toRad;
    const lat2 = b[1] * toRad;
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * radius * Math.asin(Math.sqrt(h));
  }

  function removeLayer(layer) {
    if (layer && map.hasLayer(layer)) map.removeLayer(layer);
  }

  function labelMarker(feature, latlng) {
    const name = feature.properties.name_fr || feature.properties.name;
    return L.circleMarker(latlng, {
      radius: 1,
      stroke: false,
      fillOpacity: 0,
      interactive: false
    }).bindTooltip(escapeHtml(name), {
      permanent: true,
      direction: 'center',
      className: 'country-label'
    });
  }

  // Message (limité à une fois toutes les 8 s) quand des tuiles en ligne n'arrivent pas.
  // Ne remplace pas un résultat de recherche ou d'itinéraire déjà affiché.
  let tileErrorTimer = null;
  function reportTileError() {
    if (tileErrorTimer || statusEl.dataset.sticky === '1') return;
    tileErrorTimer = setTimeout(function () { tileErrorTimer = null; }, 8000);
    setStatus('Tuiles en ligne indisponibles — vérifiez la connexion. Le fond « Carte » fonctionne hors ligne.', 'error');
  }

  function watchTiles(layer) {
    layer.on('tileerror', reportTileError);
    return layer;
  }

  /* ------------------------------------------------------------------ */
  /*  Menu latéral                                                      */
  /* ------------------------------------------------------------------ */

  const mobileQuery = window.matchMedia('(max-width: 820px)');
  let resizeTimer = null;

  function refreshMapSize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { map.invalidateSize({ pan: false }); }, 300);
  }

  function isMenuOpen() {
    return !appEl.classList.contains('sidebar-closed');
  }

  function setMenuOpen(open, persist) {
    appEl.classList.toggle('sidebar-closed', !open);
    appEl.classList.toggle('sidebar-open', open && mobileQuery.matches);
    menuToggleBtn.setAttribute('aria-expanded', String(open));
    menuToggleBtn.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
    menuToggleBtn.title = open ? 'Fermer le menu' : 'Ouvrir le menu';
    sidebarEl.setAttribute('aria-hidden', String(!open));
    if ('inert' in sidebarEl) sidebarEl.inert = !open;
    if (sidebarPinToggle) sidebarPinToggle.checked = open;
    if (persist && !mobileQuery.matches) {
      storageSet('gotrre-menu', open ? 'open' : 'closed');
    }
    refreshMapSize();
  }

  function initialMenuState() {
    if (mobileQuery.matches) return false;
    return storageGet('gotrre-menu') !== 'closed';
  }

  function toggleMenu() {
    setMenuOpen(!isMenuOpen(), true);
  }

  menuToggleBtn.addEventListener('click', toggleMenu);
  if (sidebarCloseBtn) {
    sidebarCloseBtn.addEventListener('click', function () {
      setMenuOpen(false, true);
      menuToggleBtn.focus();
    });
  }
  menuBackdropEl.addEventListener('click', function () { setMenuOpen(false, false); });

  document.addEventListener('keydown', function (event) {
    const tag = (event.target && event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (event.key === 'm' || event.key === 'M') {
      toggleMenu();
    } else if (event.key === 'Escape') {
      if (addingPlace) {
        setAddingPlace(false);
        setStatus('Ajout de lieu annulé.');
      } else if (menuSubviewEl && !menuSubviewEl.hidden) {
        closeSubview();
      } else if (isMenuOpen()) {
        setMenuOpen(false, false);
        menuToggleBtn.focus();
      }
    }
  });

  function onBreakpointChange() {
    setMenuOpen(initialMenuState(), false);
  }
  if (mobileQuery.addEventListener) mobileQuery.addEventListener('change', onBreakpointChange);
  else if (mobileQuery.addListener) mobileQuery.addListener(onBreakpointChange);

  setMenuOpen(initialMenuState(), false);

  /* ------------------------------------------------------------------ */
  /*  Styles des pays selon le fond de carte                            */
  /* ------------------------------------------------------------------ */

  // Fond « Carte » : pays remplis. Plan / Satellite : pays invisibles mais
  // toujours cliquables (informations, recherche), avec un halo au survol.
  function countryStyles() {
    const palette = THEMES[theme];
    if (prefs.base === 'local') {
      return {
        land: Object.assign({ stroke: true, fill: true }, palette.land),
        hover: Object.assign({ stroke: true, fill: true }, palette.land, palette.hover),
        highlight: Object.assign({ stroke: true, fill: true }, palette.land, palette.highlight)
      };
    }
    const accent = prefs.base === 'satellite' ? '#ffd27a' : (theme === 'night' ? '#ffffff' : '#1f7d51');
    return {
      land: { stroke: false, fill: true, fillColor: accent, fillOpacity: 0 },
      hover: { stroke: false, fill: true, fillColor: accent, fillOpacity: 0.14 },
      highlight: { stroke: true, fill: true, color: accent, weight: 2, opacity: 1, fillColor: accent, fillOpacity: 0.12 }
    };
  }

  function updateLayerStyles() {
    const styles = countryStyles();
    const palette = THEMES[theme];
    eachCountryLayer(function (layer) {
      layer.setStyle(layer === selectedLayer ? styles.highlight : styles.land);
    });
    setGroupStyle(bordersLayer, palette.border);
    setGroupStyle(coastlineLayer, palette.coast);
  }

  /* ------------------------------------------------------------------ */
  /*  Couches                                                           */
  /* ------------------------------------------------------------------ */

  // Ce que chaque fond de carte propose déjà lui-même.
  function availability() {
    return {
      roads: prefs.base !== 'plan',
      labels: true,
      borders: prefs.base === 'local',
      coast: prefs.base === 'local'
    };
  }

  // Fond de carte (raster en ligne ou rien pour le fond « Carte »).
  function applyBase() {
    removeLayer(baseLayer);
    baseLayer = null;
    document.documentElement.dataset.base = prefs.base;
    const base = BASES[prefs.base];
    if (base.tiles) {
      const cfg = base.tiles(theme);
      baseLayer = watchTiles(L.tileLayer(cfg.url, cfg.options)).addTo(map);
    }
  }

  // Noms de lieux : noms locaux (fond « Carte ») ou tuiles d'étiquettes en ligne.
  function applyLabels() {
    removeLayer(labelsRaster);
    labelsRaster = null;
    if (prefs.base !== 'local' && prefs.labels && LABEL_TILES[prefs.base]) {
      const cfg = LABEL_TILES[prefs.base](theme);
      labelsRaster = watchTiles(L.tileLayer(cfg.url, Object.assign({ pane: 'placesPane' }, cfg.options))).addTo(map);
    }
    updateVisibility();
  }

  // Couches locales : noms de pays, frontières, côtes.
  function updateVisibility() {
    if (!majorLabels || !minorLabels || !bordersLayer || !coastlineLayer) return;
    const zoom = map.getZoom();
    const local = prefs.base === 'local';
    const layers = [
      [majorLabels, local && prefs.labels && zoom >= 2],
      [minorLabels, local && prefs.labels && zoom >= 4],
      [bordersLayer, local && prefs.borders],
      [coastlineLayer, local && prefs.coast]
    ];
    layers.forEach(function (entry) {
      if (entry[1] && !map.hasLayer(entry[0])) map.addLayer(entry[0]);
      if (!entry[1] && map.hasLayer(entry[0])) map.removeLayer(entry[0]);
    });
  }

  /* ---- Routes locales (Natural Earth), dessinées par tuiles canvas ---- */

  function loadRoadsData() {
    if (!roadsDataPromise) {
      roadsDataPromise = fetch('data/roads.geojson')
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.json();
        })
        .then(function (data) {
          roadsIndex = geojsonvt(data, {
            maxZoom: LOCAL_ROADS_NATIVE_MAX_ZOOM,
            indexMaxZoom: 5,
            indexMaxPoints: 100000,
            tolerance: 3,
            extent: VT_EXTENT,
            buffer: 64
          });
          return roadsIndex;
        })
        .catch(function (error) {
          roadsDataPromise = null;
          throw error;
        });
    }
    return roadsDataPromise;
  }

  function roadPalette() {
    return prefs.base === 'satellite' ? ROAD_PALETTES.satellite : ROAD_PALETTES[theme];
  }

  function roadWidth(rank, zoom) {
    const t = Math.max(0, zoom - LOCAL_ROADS_MIN_ZOOM);
    if (rank >= 3) return 1.1 + t * 0.45;
    if (rank === 2) return 0.8 + t * 0.32;
    if (rank === 1) return 0.55 + t * 0.2;
    return 0.5 + t * 0.12;
  }

  // geojson-vt renvoie soit une ligne (liste de points), soit une liste de lignes.
  function eachLine(geometry, fn) {
    if (!geometry || !geometry.length) return;
    if (typeof geometry[0][0] === 'number') fn(geometry);
    else geometry.forEach(fn);
  }

  function strokeLines(ctx, lines, scale, color, width, dash) {
    if (!lines.length) return;
    ctx.beginPath();
    lines.forEach(function (line) {
      for (let i = 0; i < line.length; i++) {
        const x = line[i][0] * scale;
        const y = line[i][1] * scale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash || []);
    ctx.stroke();
  }

  function drawRoadTile(ctx, tileData, zoom, scale) {
    const palette = roadPalette();
    const buckets = { 3: [], 2: [], 1: [], 0: [], ferry: [] };

    const effectiveZoom = Math.max(zoom, 3);
    tileData.features.forEach(function (feature) {
      const props = feature.tags || {};
      if (props.min_zoom != null && props.min_zoom > effectiveZoom) return;
      const rank = Object.prototype.hasOwnProperty.call(ROAD_RANKS, props.type) ? ROAD_RANKS[props.type] : 1;
      const bucket = rank < 0 ? buckets.ferry : buckets[rank];
      eachLine(feature.geometry, function (line) { bucket.push(line); });
    });

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1) contours (routes importantes), 2) routes de la plus petite à la plus grande.
    strokeLines(ctx, buckets[2], scale, palette.casing, roadWidth(2, zoom) + 1.4);
    strokeLines(ctx, buckets[3], scale, palette.casing, roadWidth(3, zoom) + 1.6);
    strokeLines(ctx, buckets.ferry, scale, palette.ferry, roadWidth(0, zoom) + 0.4, [4, 4]);
    strokeLines(ctx, buckets[0], scale, palette.r0, roadWidth(0, zoom), [2, 3]);
    strokeLines(ctx, buckets[1], scale, palette.r1, roadWidth(1, zoom));
    strokeLines(ctx, buckets[2], scale, palette.r2, roadWidth(2, zoom));
    strokeLines(ctx, buckets[3], scale, palette.r3, roadWidth(3, zoom));
  }

  function createLocalRoadsLayer(index) {
    const LocalRoads = L.GridLayer.extend({
      createTile: function (coords, done) {
        const size = this.getTileSize();
        const tile = L.DomUtil.create('canvas', 'leaflet-tile');
        const ratio = window.devicePixelRatio || 1;
        tile.width = size.x * ratio;
        tile.height = size.y * ratio;

        const ctx = tile.getContext('2d');
        if (ctx) {
          ctx.scale(ratio, ratio);
          const tiles = 1 << coords.z;
          const x = ((coords.x % tiles) + tiles) % tiles;
          const tileData = index.getTile(coords.z, x, coords.y);
          if (tileData && tileData.features.length) {
            drawRoadTile(ctx, tileData, coords.z, size.x / VT_EXTENT);
          }
        }
        setTimeout(function () { done(null, tile); }, 0);
        return tile;
      }
    });

    return new LocalRoads({
      pane: 'roadsPane',
      minZoom: LOCAL_ROADS_MIN_ZOOM,
      maxZoom: LOCAL_ROADS_MAX_ZOOM,
      maxNativeZoom: LOCAL_ROADS_NATIVE_MAX_ZOOM,
      keepBuffer: 2,
      attribution: 'Routes : Natural Earth'
    });
  }

  /* ---- Routes : application de la source choisie ---- */

  function applyRoads() {
    removeLayer(roadsLayer);
    roadsLayer = null;
    const token = ++roadsToken;
    if (!prefs.roads || !availability().roads) return;

    const opacity = prefs.roadOpacity / 100;

    if (prefs.roadSource === 'esri' && navigator.onLine !== false) {
      const source = ROAD_SOURCES.esri;
      let fellBack = false;
      roadsLayer = watchTiles(L.tileLayer(source.url, Object.assign({
        pane: 'roadsPane',
        opacity: opacity
      }, source.options))).addTo(map);
      roadsLayer.on('tileerror', function () {
        if (fellBack || token !== roadsToken) return;
        fellBack = true;
        prefs.roadSource = 'local';
        savePrefs();
        updateControls();
        applyRoads();
      });
      return;
    }

    setStatus('Chargement des routes locales…');
    loadRoadsData().then(function (index) {
      if (token !== roadsToken) return; // une demande plus récente a pris le relais
      roadsLayer = createLocalRoadsLayer(index);
      roadsLayer.setOpacity(opacity);
      roadsLayer.addTo(map);
      setStatus('Routes locales chargées.', 'ok');
    }).catch(function (error) {
      if (token !== roadsToken) return;
      setStatus('Routes locales introuvables (data/roads.geojson). Lancez le serveur local — ' + error.message, 'error');
    });
  }

  function applyAllLayers() {
    applyBase();
    applyLabels();
    applyRoads();
    updateLayerStyles();
  }

  /* ------------------------------------------------------------------ */
  /*  Thème                                                             */
  /* ------------------------------------------------------------------ */

  function applyTheme(nextTheme, persist) {
    theme = nextTheme === 'night' ? 'night' : 'day';
    document.documentElement.dataset.theme = theme;
    themeBtn.textContent = theme === 'day' ? '☾' : '☀';
    themeBtn.title = theme === 'day' ? 'Passer en mode nuit' : 'Passer en mode jour';
    themeBtn.setAttribute('aria-label', themeBtn.title);
    if (persist) storageSet('gotrre-theme', theme);

    // Le fond « Plan » a une variante sombre ; les routes locales changent de palette.
    if (prefs.base === 'plan') {
      applyBase();
      applyLabels();
    }
    if (roadsLayer && prefs.roadSource === 'local' && roadsLayer.redraw) roadsLayer.redraw();
    updateLayerStyles();

    if (userMarker && accuracyCircle) {
      const color = THEMES[theme].position;
      accuracyCircle.setStyle({ color: color, fillColor: color });
      userMarker.setIcon(L.divIcon({
        className: 'user-marker' + (theme === 'night' ? ' user-marker-night' : ''),
        iconSize: [18, 18],
        iconAnchor: [9, 9]
      }));
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Panneau « Fond de carte » et « Couches »                          */
  /* ------------------------------------------------------------------ */

  function setRow(key, available, hint) {
    const entry = layerRows[key];
    entry.input.checked = prefs[key];
    entry.input.disabled = !available;
    entry.row.classList.toggle('is-disabled', !available);
    entry.hint.hidden = !hint;
    entry.hint.textContent = hint || '';
  }

  function setBadge(el, online) {
    el.textContent = online ? 'En ligne' : 'Hors ligne';
    el.classList.toggle('badge-online', online);
  }

  function updateControls() {
    const avail = availability();
    const satellite = prefs.base === 'satellite';

    baseButtons.forEach(function (button) {
      button.setAttribute('aria-checked', String(button.dataset.base === prefs.base));
    });

    satelliteBtn.classList.toggle('active', satellite);
    satelliteBtn.setAttribute('aria-pressed', String(satellite));
    satelliteBtn.title = satellite ? 'Quitter le mode satellite' : 'Mode satellite';
    satelliteBtn.setAttribute('aria-label', satellite ? 'Quitter le mode satellite' : 'Activer le mode satellite');

    let roadsHint = '';
    if (!avail.roads) roadsHint = 'Déjà incluses dans le fond « Plan ».';
    else if (prefs.roadSource === 'local') roadsHint = 'Routes principales Natural Earth (hors ligne), visibles à tous les zooms.';
    setRow('roads', avail.roads, roadsHint);
    roadsSourceEl.value = prefs.roadSource;
    roadsSourceEl.disabled = !avail.roads || !prefs.roads;
    roadsOpacityEl.value = String(prefs.roadOpacity);
    roadsOpacityEl.disabled = !avail.roads || !prefs.roads;
    roadsOpacityValueEl.textContent = prefs.roadOpacity + ' %';
    setBadge(roadsBadgeEl, ROAD_SOURCES[prefs.roadSource].online);

    const labelsHints = {
      local: 'Noms de pays, hors ligne.',
      plan: 'Étiquettes en ligne (CARTO).',
      satellite: 'Étiquettes et frontières en ligne (Esri).'
    };
    setRow('labels', avail.labels, labelsHints[prefs.base]);
    setBadge(labelsBadgeEl, prefs.base !== 'local');

    const localOnly = 'Disponible avec le fond « Carte » (hors ligne).';
    setRow('borders', avail.borders, avail.borders ? '' : localOnly);
    setRow('coast', avail.coast, avail.coast ? '' : localOnly);
  }

  function setBase(key) {
    if (!BASES[key] || key === prefs.base) return;
    if (prefs.base !== 'satellite') lastBase = prefs.base;
    prefs.base = key;
    if (key === 'local') {
      prefs.roads = true;
      prefs.roadSource = 'local';
    }
    savePrefs();
    applyAllLayers();
    updateControls();
    setStatus(BASES[key].online
      ? 'Fond « ' + BASES[key].label + ' » : tuiles en ligne.'
      : 'Fond « ' + BASES[key].label + ' » : disponible hors ligne.', 'ok');
  }

  baseButtons.forEach(function (button) {
    button.addEventListener('click', function () { setBase(button.dataset.base); });
  });

  satelliteBtn.addEventListener('click', function () {
    setBase(prefs.base === 'satellite' ? lastBase : 'satellite');
  });

  layerRows.roads.input.addEventListener('change', function () {
    prefs.roads = layerRows.roads.input.checked;
    savePrefs();
    applyRoads();
    updateControls();
  });

  layerRows.labels.input.addEventListener('change', function () {
    prefs.labels = layerRows.labels.input.checked;
    savePrefs();
    applyLabels();
  });

  layerRows.borders.input.addEventListener('change', function () {
    prefs.borders = layerRows.borders.input.checked;
    savePrefs();
    updateVisibility();
  });

  layerRows.coast.input.addEventListener('change', function () {
    prefs.coast = layerRows.coast.input.checked;
    savePrefs();
    updateVisibility();
  });

  roadsSourceEl.addEventListener('change', function () {
    prefs.roadSource = ROAD_SOURCES[roadsSourceEl.value] ? roadsSourceEl.value : DEFAULT_PREFS.roadSource;
    savePrefs();
    applyRoads();
    updateControls();
  });

  roadsOpacityEl.addEventListener('input', function () {
    prefs.roadOpacity = Math.min(100, Math.max(20, Number(roadsOpacityEl.value) || 100));
    roadsOpacityValueEl.textContent = prefs.roadOpacity + ' %';
    if (roadsLayer && roadsLayer.setOpacity) roadsLayer.setOpacity(prefs.roadOpacity / 100);
  });

  roadsOpacityEl.addEventListener('change', savePrefs);

  byId('layers-reset').addEventListener('click', function () {
    Object.assign(prefs, DEFAULT_PREFS, { base: prefs.base });
    savePrefs();
    applyAllLayers();
    updateControls();
    setStatus('Couches réinitialisées.', 'ok');
  });

  /* ------------------------------------------------------------------ */
  /*  Pays : informations, sélection, recherche                         */
  /* ------------------------------------------------------------------ */

  function showCountryInfo(properties, latlng) {
    infoCardEl.hidden = false;
    byId('info-details').hidden = false;
    byId('info-hint').hidden = true;
    byId('info-title').textContent = properties.name_fr || properties.name || 'Pays';
    byId('info-name').textContent = properties.name || '—';
    byId('info-local').textContent = properties.name_fr || '—';
    byId('info-iso').textContent =
      [properties.iso_a2, properties.iso_a3].filter(Boolean).join(' / ') || '—';
    byId('info-continent').textContent = properties.continent || '—';
    byId('info-pop').textContent = formatNumber(properties.pop_est);
    byId('info-coords').textContent = latlng
      ? latlng.lat.toFixed(2) + '°, ' + latlng.lng.toFixed(2) + '°'
      : '—';
  }

  function clearCountrySelection() {
    if (selectedLayer) selectedLayer.setStyle(countryStyles().land);
    selectedLayer = null;
  }

  function showPlaceInfo(place) {
    infoCardEl.hidden = false;
    byId('info-details').hidden = false;
    byId('info-hint').hidden = true;
    byId('info-title').textContent = place.label || place.name;
    byId('info-name').textContent = place.name || '—';
    byId('info-local').textContent = place.country || '—';
    byId('info-iso').textContent = place.countrycode || '—';
    byId('info-continent').textContent = place.state || '—';
    byId('info-pop').textContent = '—';
    byId('info-coords').textContent =
      place.lat.toFixed(2) + '°, ' + place.lng.toFixed(2) + '°';
  }

  function updateRouteDestination() {
    if (!selectedDestination) {
      routeDestinationEl.textContent = 'Aucune sélection';
      byId('route-hint').textContent =
        'Sélectionnez un pays ou une ville, puis calculez depuis votre position.';
      return;
    }
    routeDestinationEl.textContent = selectedDestination.name;
    byId('route-hint').textContent =
      'Itinéraire depuis votre position jusqu’à la destination sélectionnée.';
  }

  function setDestination(name, lat, lng, hint) {
    selectedDestination = {
      name: name,
      lat: Number(lat),
      lng: wrapLng(lng)
    };
    routeDestinationEl.textContent = name;
    byId('route-hint').textContent = hint ||
      'Itinéraire depuis votre position jusqu’à la destination sélectionnée.';
    routeResultEl.textContent = '';
    updateInfoSaveButton();
  }

  function labelPointFor(props) {
    if (!labelsData || !props) return null;
    const fid = String(props.fid);
    return labelsData.features.find(function (f) {
      return String(f.properties.fid) === fid;
    }) || labelsData.features.find(function (f) {
      return f.properties.iso_a3 && f.properties.iso_a3 === props.iso_a3;
    }) || null;
  }

  function setCountryDestination(props, fallback) {
    const label = labelPointFor(props);
    const coords = label && label.geometry && label.geometry.coordinates;
    const lat = coords ? Number(coords[1]) : (fallback && fallback.lat);
    const lng = coords ? Number(coords[0]) : (fallback && fallback.lng);
    if (isFinite(lat) && isFinite(lng)) {
      setDestination(props.name_fr || props.name || 'Pays', lat, lng);
    }
  }

  function selectLayer(layer) {
    const styles = countryStyles();
    if (selectedLayer && selectedLayer !== layer) selectedLayer.setStyle(styles.land);
    selectedLayer = layer;
    if (layer) {
      layer.setStyle(styles.highlight);
      if (layer.bringToFront) layer.bringToFront();
      const center = layer.getBounds().getCenter();
      showCountryInfo(layer.feature.properties, center);
      setCountryDestination(layer.feature.properties, center);
      recordRecent(layer.feature.properties.name_fr || layer.feature.properties.name, center.lat, center.lng, 5);
    }
  }

  function countryKeys(feature) {
    const p = feature.properties || {};
    return [p.name_fr, p.name, p.admin, p.iso_a2, p.iso_a3]
      .filter(Boolean)
      .map(compact);
  }

  function findCountryFeature(query) {
    if (!countriesData) return null;
    const needle = compact(query);
    if (!needle) return null;
    const features = countriesData.features;
    const exact = features.find(function (feature) {
      return countryKeys(feature).some(function (key) { return key === needle; });
    });
    if (exact) return exact;
    const partial = features.filter(function (feature) {
      return countryKeys(feature).some(function (key) { return key.includes(needle); });
    });
    if (!partial.length) return null;
    partial.sort(function (a, b) {
      const nameA = compact(a.properties.name_fr || a.properties.name).length;
      const nameB = compact(b.properties.name_fr || b.properties.name).length;
      return nameA - nameB;
    });
    return partial[0];
  }

  function countryLayerForFeature(feature) {
    if (!feature || !countriesLayer) return null;
    const fid = String(feature.properties.fid);
    let found = null;
    eachCountryLayer(function (layer) {
      if (!found && layer.feature && String(layer.feature.properties.fid) === fid) found = layer;
    });
    return found;
  }

  function geocodePlace(query) {
    const url = 'https://photon.komoot.io/api/?q=' + encodeURIComponent(query) +
      '&limit=1&lang=fr';
    return fetch(url).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }).then(function (data) {
      const feature = data && data.features && data.features[0];
      if (!feature || !feature.geometry) return null;
      const p = feature.properties || {};
      const name = p.name || p.city || p.town || p.village || query;
      const label = [name, p.state, p.country].filter(Boolean).join(', ');
      const type = p.osm_value || p.type || '';
      return {
        name: name,
        label: label,
        country: p.country || '',
        countrycode: p.countrycode || '',
        state: p.state || '',
        lat: Number(feature.geometry.coordinates[1]),
        lng: wrapLng(feature.geometry.coordinates[0]),
        zoom: /city|town|village|place/.test(type) ? 11 : 6
      };
    });
  }

  function doSearch() {
    const query = searchEl.value.trim();
    if (!query) {
      setStatus('Saisissez un pays ou une ville.', 'error', true);
      return;
    }
    if (!countriesData) {
      pendingSearch = query;
      setStatus('Chargement des pays… votre recherche sera lancée ensuite.');
      return;
    }

    const feature = findCountryFeature(query);
    if (feature) {
      const layer = countryLayerForFeature(feature);
      const name = feature.properties.name_fr || feature.properties.name;
      if (layer) {
        selectLayer(layer);
        map.flyToBounds(layer.getBounds().pad(0.25), { duration: 0.8, maxZoom: 7 });
      } else {
        const label = labelPointFor(feature.properties);
        const fallback = label && label.geometry
          ? L.latLng(label.geometry.coordinates[1], label.geometry.coordinates[0])
          : null;
        showCountryInfo(feature.properties, fallback);
        setCountryDestination(feature.properties, fallback);
        if (fallback) map.flyTo(fallback, 5, { duration: 0.8 });
      }
      setStatus('Pays trouvé : ' + name, 'ok', true);
      if (mobileQuery.matches) setMenuOpen(false, false);
      return;
    }

    const token = ++searchToken;
    setStatus('Recherche en ligne : ' + query + '…', null, true);
    geocodePlace(query).then(function (place) {
      if (token !== searchToken) return;
      if (!place) {
        setStatus('Aucun pays ni ville trouvé : ' + query, 'error', true);
        return;
      }
      clearCountrySelection();
      setDestination(place.name, place.lat, place.lng);
      showPlaceInfo(place);
      recordRecent(place.label || place.name, place.lat, place.lng, place.zoom);
      map.flyTo([place.lat, place.lng], place.zoom, { duration: 0.8 });
      setStatus('Lieu trouvé : ' + place.label, 'ok', true);
      if (mobileQuery.matches) setMenuOpen(false, false);
    }).catch(function (error) {
      if (token !== searchToken) return;
      setStatus('Recherche en ligne indisponible — ' + error.message, 'error', true);
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Géolocalisation                                                   */
  /* ------------------------------------------------------------------ */

  function setLocateState(active) {
    locateBtn.classList.toggle('active', active);
    const label = active ? 'Arrêter la localisation' : 'Me localiser';
    locateBtn.title = label;
    locateBtn.setAttribute('aria-label', label);
  }

  function showUserPosition(coords, fly) {
    const latlng = [coords.latitude, coords.longitude];
    const color = THEMES[theme].position;
    if (!userMarker) {
      accuracyCircle = L.circle(latlng, {
        radius: coords.accuracy || 0,
        color: color,
        weight: 1,
        fillColor: color,
        fillOpacity: theme === 'night' ? 0.2 : 0.12,
        interactive: false
      }).addTo(map);
      userMarker = L.marker(latlng, {
        icon: L.divIcon({
          className: 'user-marker' + (theme === 'night' ? ' user-marker-night' : ''),
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        }),
        title: 'Ma position'
      }).addTo(map).bindPopup('Ma position<br>Précision : ' + Math.round(coords.accuracy) + ' m');
    } else {
      userMarker.setLatLng(latlng);
      accuracyCircle.setLatLng(latlng).setRadius(coords.accuracy || 0);
    }
    if (fly && !map.getBounds().pad(-0.15).contains(latlng)) {
      map.flyTo(latlng, Math.max(map.getZoom(), 9), { duration: 1 });
    }
  }

  function updateRouteOrigin() {
    if (!lastPosition) {
      routeOriginEl.textContent = 'Position à autoriser';
      return;
    }
    const coords = lastPosition.coords;
    routeOriginEl.textContent = coords.latitude.toFixed(2) + '°, ' +
      coords.longitude.toFixed(2) + '° · ~' + Math.round(coords.accuracy) + ' m';
  }

  function onPosition(position) {
    lastPosition = position;
    showUserPosition(position.coords, true);
    updateRouteOrigin();
    setStatus('Position reçue · précision ~' + Math.round(position.coords.accuracy) + ' m', 'ok', true);
  }

  function positionErrorMessage(error) {
    const messages = {
      1: 'Autorisation de géolocalisation refusée.',
      2: 'Position indisponible.',
      3: 'Délai de géolocalisation dépassé.'
    };
    return messages[error && error.code] || 'Erreur de géolocalisation.';
  }

  function onPositionError(error) {
    setStatus(positionErrorMessage(error), 'error', true);
    stopWatching();
  }

  function getPosition() {
    if (lastPosition) return Promise.resolve(lastPosition);
    if (!navigator.geolocation) {
      return Promise.reject(new Error('Géolocalisation non prise en charge par ce navigateur.'));
    }
    return new Promise(function (resolve, reject) {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000
      });
    });
  }

  function stopWatching() {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    setLocateState(false);
  }

  locateBtn.addEventListener('click', function () {
    if (watchId !== null) {
      stopWatching();
      setStatus('Suivi de position arrêté.');
      return;
    }
    if (!navigator.geolocation) {
      setStatus('Géolocalisation non prise en charge par ce navigateur.', 'error');
      return;
    }
    setStatus('Localisation en cours…');
    setLocateState(true);
    watchId = navigator.geolocation.watchPosition(onPosition, onPositionError, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 15000
    });
  });

  /* ------------------------------------------------------------------ */
  /*  Assistance de trajet                                              */
  /* ------------------------------------------------------------------ */

  function clearRoute(notify) {
    routeToken++;
    if (routeLayer) map.removeLayer(routeLayer);
    routeLayer = null;
    routeResultEl.textContent = '';
    if (notify) setStatus('Tracé effacé.');
  }

  function drawRoute(coordinates, position, destination) {
    if (routeLayer) map.removeLayer(routeLayer);
    const group = L.layerGroup();
    const line = L.polyline(coordinates.map(function (c) { return [c[1], c[0]]; }), {
      pane: 'routePane',
      color: '#2aa06a',
      weight: 5,
      opacity: 0.92,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false
    });
    line.addTo(group);

    L.circleMarker([position.coords.latitude, position.coords.longitude], {
      radius: 5,
      color: '#ffffff',
      weight: 2,
      fillColor: '#2aa06a',
      fillOpacity: 1
    }).bindTooltip('Départ', { permanent: true, direction: 'top' }).addTo(group);

    L.circleMarker([destination.lat, destination.lng], {
      radius: 6,
      color: '#ffffff',
      weight: 2,
      fillColor: '#2aa06a',
      fillOpacity: 1
    }).bindTooltip(destination.name, { permanent: true, direction: 'top' }).addTo(group);

    routeLayer = group.addTo(map);
    return line;
  }

  function routeUrl(start, end) {
    if (routeMode === 'foot') {
      return 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/' +
        start + ';' + end +
        '?overview=full&geometries=geojson&alternatives=false&steps=false';
    }
    return 'https://router.project-osrm.org/route/v1/driving/' +
      start + ';' + end +
      '?overview=full&geometries=geojson&alternatives=false&steps=false';
  }

  function calculateRoute() {
    if (!selectedDestination) {
      setStatus('Sélectionnez d’abord un pays ou une ville à atteindre.', 'error', true);
      return;
    }
    const token = ++routeToken;
    routeGoBtn.disabled = true;
    routeResultEl.textContent = 'Localisation en cours…';
    setStatus('Préparation de l’itinéraire…', null, true);

    getPosition().then(function (position) {
      if (token !== routeToken) return;
      lastPosition = position;
      showUserPosition(position.coords, false);
      updateRouteOrigin();

      const destination = selectedDestination;
      const start = [position.coords.longitude, position.coords.latitude];
      const end = [destination.lng, destination.lat];
      if (straightDistance(start, end) < 30) {
        routeResultEl.textContent = 'Vous êtes déjà à destination.';
        setStatus('Position et destination confondues.', 'ok', true);
        return null;
      }

      routeResultEl.textContent = 'Calcul de l’itinéraire ' +
        (routeMode === 'foot' ? 'piéton' : 'routier') + '…';
      return fetch(routeUrl(start.join(','), end.join(',')))
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.json();
        })
        .then(function (data) {
          if (token !== routeToken) return;
          if (data.code !== 'Ok' || !data.routes || !data.routes.length) {
            throw new Error('aucun itinéraire disponible');
          }
          const route = data.routes[0];
          const geometry = route.geometry && route.geometry.coordinates;
          if (!geometry || geometry.length < 2) throw new Error('tracé incomplet');

          const line = drawRoute(geometry, position, destination);
          const mode = routeMode === 'foot' ? 'À pied' : 'Voiture';
          const accuracy = isFinite(position.coords.accuracy)
            ? ' · départ ~' + Math.round(position.coords.accuracy) + ' m'
            : '';
          routeResultEl.innerHTML = '<strong>' + formatDistance(route.distance) + '</strong> · ' +
            formatDuration(route.duration) + ' · ' + mode + accuracy;
          setStatus('Itinéraire calculé : ' + formatDistance(route.distance) + ', ' +
            formatDuration(route.duration) + '.', 'ok', true);
          map.flyToBounds(line.getBounds().pad(0.12), { duration: 0.9, maxZoom: 13 });
        });
    }).catch(function (error) {
      if (token !== routeToken) return;
      const message = error && error.code
        ? positionErrorMessage(error)
        : (error && error.message ? error.message : 'erreur inconnue');
      routeResultEl.textContent = 'Itinéraire indisponible : ' + message + '.';
      routeResultEl.classList.add('error');
      setStatus('Impossible de calculer l’itinéraire — ' + message, 'error', true);
    }).then(function () {
      if (token === routeToken) {
        routeGoBtn.disabled = false;
        routeResultEl.classList.remove('error');
      }
    });
  }

  function openRouteAssistant() {
    if (!isMenuOpen()) setMenuOpen(true, false);
    openSubview('route', 'Vos trajets');
    routeCard.classList.add('attention');
    setTimeout(function () { routeCard.classList.remove('attention'); }, 1600);

    if (!lastPosition && navigator.geolocation) {
      setStatus('Localisation en cours pour le trajet…', null, true);
      getPosition().then(function (position) {
        lastPosition = position;
        showUserPosition(position.coords, false);
        updateRouteOrigin();
        setStatus('Position prête · précision ~' + Math.round(position.coords.accuracy) + ' m', 'ok', true);
      }).catch(function (error) {
        setStatus(error && error.code ? positionErrorMessage(error) : error.message, 'error', true);
      });
    } else {
      setStatus('Assistance de trajet prête.', null, true);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Menu simplifié : sous-vues, enregistrés, récents, repères, partage*/
  /* ------------------------------------------------------------------ */

  const SAVED_KEY = 'gotrre-saved';
  const RECENT_KEY = 'gotrre-recent';
  const PINS_KEY = 'gotrre-pins';

  const VIEW_TITLES = {
    saved: 'Enregistré',
    recent: 'Récents',
    contributions: 'Vos contributions',
    route: 'Vos trajets',
    layers: 'Fonds et couches',
    share: 'Partager ou intégrer',
    tips: 'Conseils et astuces',
    help: 'Obtenir de l\'aide',
    settings: 'Paramètres'
  };

  function readList(key) {
    try {
      const parsed = JSON.parse(storageGet(key) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeList(key, list) {
    storageSet(key, JSON.stringify(list));
  }

  let savedPlaces = readList(SAVED_KEY);
  let recentPlaces = readList(RECENT_KEY);
  let customPins = readList(PINS_KEY);
  let customPinsLayer = L.layerGroup().addTo(map);
  let addingPlace = false;

  function placeKey(item) {
    return (item.name || '') + '@' + Number(item.lat).toFixed(3) + ',' + Number(item.lng).toFixed(3);
  }

  function isSavedDestination(dest) {
    if (!dest) return false;
    const key = placeKey(dest);
    return savedPlaces.some(function (item) { return placeKey(item) === key; });
  }

  function updateInfoSaveButton() {
    if (!infoSaveBtn) return;
    const saved = isSavedDestination(selectedDestination);
    infoSaveBtn.textContent = saved ? '★ Enregistré' : '☆ Enregistrer';
  }

  function flyToPlace(item) {
    const zoom = item.zoom || Math.max(map.getZoom(), 6);
    setDestination(item.name, item.lat, item.lng);
    map.flyTo([item.lat, item.lng], zoom, { duration: 0.8 });
    setStatus('Lieu affiché : ' + item.name, 'ok', true);
    if (mobileQuery.matches) setMenuOpen(false, false);
  }

  function renderPlaceList(listEl, emptyEl, items, onRemove) {
    listEl.innerHTML = '';
    if (emptyEl) emptyEl.hidden = items.length > 0;
    items.forEach(function (item, idx) {
      const li = document.createElement('li');
      li.className = 'place-item';

      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'place-item-go';
      goBtn.innerHTML = '<strong>' + escapeHtml(item.name) + '</strong>' +
        '<small>' + Number(item.lat).toFixed(2) + '°, ' + Number(item.lng).toFixed(2) + '°</small>';
      goBtn.addEventListener('click', function () { flyToPlace(item); });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'place-item-del';
      delBtn.title = 'Supprimer';
      delBtn.setAttribute('aria-label', 'Supprimer ' + item.name);
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', function () { onRemove(idx); });

      li.appendChild(goBtn);
      li.appendChild(delBtn);
      listEl.appendChild(li);
    });
  }

  function refreshSavedUI() {
    const countEl = byId('saved-count');
    countEl.textContent = String(savedPlaces.length);
    countEl.hidden = savedPlaces.length === 0;
    updateInfoSaveButton();
    renderPlaceList(byId('saved-list'), byId('saved-empty'), savedPlaces, function (idx) {
      savedPlaces.splice(idx, 1);
      writeList(SAVED_KEY, savedPlaces);
      refreshSavedUI();
    });
  }

  function refreshRecentUI() {
    const btn = byId('menu-recent-btn');
    const countEl = byId('recent-count');
    btn.disabled = recentPlaces.length === 0;
    countEl.textContent = String(recentPlaces.length);
    countEl.hidden = recentPlaces.length === 0;
    renderPlaceList(byId('recent-list'), null, recentPlaces, function (idx) {
      recentPlaces.splice(idx, 1);
      writeList(RECENT_KEY, recentPlaces);
      refreshRecentUI();
    });
  }

  function recordRecent(name, lat, lng, zoom) {
    if (!name || !isFinite(lat) || !isFinite(lng)) return;
    const entry = { name: name, lat: Number(lat), lng: wrapLng(lng), zoom: zoom || 6 };
    const key = placeKey(entry);
    recentPlaces = [entry].concat(recentPlaces.filter(function (item) { return placeKey(item) !== key; })).slice(0, 15);
    writeList(RECENT_KEY, recentPlaces);
    refreshRecentUI();
  }

  function renderCustomPins() {
    customPinsLayer.clearLayers();
    customPins.forEach(function (pin) {
      L.marker([pin.lat, pin.lng], { title: pin.name })
        .bindPopup('<strong>' + escapeHtml(pin.name) + '</strong><br>' +
          pin.lat.toFixed(4) + '°, ' + pin.lng.toFixed(4) + '°')
        .on('click', function () { setDestination(pin.name, pin.lat, pin.lng); })
        .addTo(customPinsLayer);
    });
    renderPlaceList(byId('contrib-list'), byId('contrib-empty'), customPins, function (idx) {
      customPins.splice(idx, 1);
      writeList(PINS_KEY, customPins);
      renderCustomPins();
    });
  }

  function setAddingPlace(active) {
    addingPlace = active;
    appEl.classList.toggle('adding-place', active);
  }

  function shareUrlForView(lat, lng, zoom) {
    const base = window.location.href.split('#')[0];
    return base + '#' + Math.round(zoom) + '/' + Number(lat).toFixed(4) + '/' + Number(lng).toFixed(4);
  }

  function copyText(text, okMessage) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        setStatus(okMessage, 'ok', true);
      }).catch(function () {
        setStatus('Texte prêt à copier.', 'ok', true);
      });
    } else {
      setStatus('Copie manuelle requise dans le champ.', null, true);
    }
  }

  function populateShareInputs() {
    const center = map.getCenter();
    const url = shareUrlForView(center.lat, center.lng, map.getZoom());
    byId('share-link-input').value = url;
    byId('share-embed-input').value =
      '<iframe src="' + url + '" width="600" height="450" style="border:0;" loading="lazy"></iframe>';
  }

  function openSubview(viewId, title) {
    const panes = menuSubviewEl.querySelectorAll('.subview-pane');
    panes.forEach(function (pane) {
      pane.hidden = pane.dataset.pane !== viewId;
    });
    subviewTitleEl.textContent = title || VIEW_TITLES[viewId] || 'Détails';
    menuMainEl.hidden = true;
    menuSubviewEl.hidden = false;
    if (viewId === 'share') populateShareInputs();
    if (viewId === 'saved') refreshSavedUI();
    if (viewId === 'recent') refreshRecentUI();
    if (viewId === 'contributions') renderCustomPins();
  }

  function closeSubview() {
    menuSubviewEl.hidden = true;
    menuMainEl.hidden = false;
  }

  Array.prototype.slice.call(menuMainEl.querySelectorAll('[data-view]')).forEach(function (btn) {
    btn.addEventListener('click', function () {
      openSubview(btn.dataset.view, VIEW_TITLES[btn.dataset.view]);
    });
  });

  subviewBackBtn.addEventListener('click', closeSubview);

  sidebarPinToggle.addEventListener('change', function () {
    setMenuOpen(sidebarPinToggle.checked, true);
  });

  infoSaveBtn.addEventListener('click', function () {
    if (!selectedDestination) return;
    const key = placeKey(selectedDestination);
    if (isSavedDestination(selectedDestination)) {
      savedPlaces = savedPlaces.filter(function (item) { return placeKey(item) !== key; });
      setStatus('Retiré des lieux enregistrés.', null, true);
    } else {
      savedPlaces.unshift({
        name: selectedDestination.name,
        lat: selectedDestination.lat,
        lng: selectedDestination.lng,
        zoom: Math.max(map.getZoom(), 6)
      });
      setStatus('Lieu enregistré : ' + selectedDestination.name, 'ok', true);
    }
    writeList(SAVED_KEY, savedPlaces);
    refreshSavedUI();
  });

  byId('recent-clear').addEventListener('click', function () {
    recentPlaces = [];
    writeList(RECENT_KEY, recentPlaces);
    refreshRecentUI();
    closeSubview();
  });

  function startAddPlace() {
    setAddingPlace(true);
    if (mobileQuery.matches) setMenuOpen(false, false);
    setStatus('Cliquez sur la carte pour placer votre repère (Échap pour annuler).', null, true);
  }

  byId('menu-add-place').addEventListener('click', startAddPlace);
  byId('contrib-add-btn').addEventListener('click', startAddPlace);

  map.on('click', function (event) {
    if (!addingPlace) return;
    setAddingPlace(false);
    const name = window.prompt('Nom du lieu à ajouter :', 'Mon repère');
    if (!name || !name.trim()) {
      setStatus('Ajout de lieu annulé.');
      return;
    }
    const pin = {
      name: name.trim(),
      lat: Number(event.latlng.lat.toFixed(5)),
      lng: wrapLng(event.latlng.lng),
      zoom: Math.max(map.getZoom(), 9)
    };
    customPins.unshift(pin);
    writeList(PINS_KEY, customPins);
    renderCustomPins();
    setDestination(pin.name, pin.lat, pin.lng);
    setStatus('Repère ajouté : ' + pin.name, 'ok', true);
  });

  byId('menu-share-pos').addEventListener('click', function () {
    const pos = lastPosition
      ? { lat: lastPosition.coords.latitude, lng: lastPosition.coords.longitude, zoom: Math.max(map.getZoom(), 11) }
      : { lat: map.getCenter().lat, lng: map.getCenter().lng, zoom: map.getZoom() };
    const url = shareUrlForView(pos.lat, pos.lng, pos.zoom);
    copyText(url, 'Lien de position copié dans le presse-papiers.');
  });

  byId('menu-theme-toggle').addEventListener('click', function () {
    applyTheme(theme === 'day' ? 'night' : 'day', true);
    setStatus('Thème ' + (theme === 'night' ? 'nuit' : 'jour') + ' activé.', 'ok', true);
  });

  byId('menu-print').addEventListener('click', function () {
    window.print();
  });

  byId('share-copy-link').addEventListener('click', function () {
    const input = byId('share-link-input');
    input.select();
    copyText(input.value, 'Lien de la carte copié.');
  });

  byId('share-copy-embed').addEventListener('click', function () {
    const input = byId('share-embed-input');
    input.select();
    copyText(input.value, 'Code HTML d’intégration copié.');
  });

  byId('settings-offline-roads').addEventListener('click', function () {
    prefs.base = 'local';
    prefs.roads = true;
    prefs.roadSource = 'local';
    savePrefs();
    applyAllLayers();
    updateControls();
    if (map.getZoom() < LOCAL_ROADS_MIN_ZOOM) map.setZoom(LOCAL_ROADS_MIN_ZOOM);
    setStatus('Mode hors ligne activé avec les routes Natural Earth.', 'ok', true);
  });

  byId('settings-clear-data').addEventListener('click', function () {
    savedPlaces = [];
    recentPlaces = [];
    customPins = [];
    writeList(SAVED_KEY, savedPlaces);
    writeList(RECENT_KEY, recentPlaces);
    writeList(PINS_KEY, customPins);
    refreshSavedUI();
    refreshRecentUI();
    renderCustomPins();
    setStatus('Historique et lieux enregistrés effacés.', 'ok', true);
  });

  // Restaure la vue si un lien partagé (#zoom/lat/lng) est présent dans l'URL.
  (function restoreHashView() {
    const match = window.location.hash.match(/^#(\d+)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/);
    if (!match) return;
    const z = Number(match[1]);
    const lat = Number(match[2]);
    const lng = Number(match[3]);
    if (isFinite(z) && isFinite(lat) && isFinite(lng)) {
      map.setView([lat, lng], Math.min(19, Math.max(1, z)));
    }
  })();

  refreshSavedUI();
  refreshRecentUI();
  renderCustomPins();

  /* ------------------------------------------------------------------ */
  /*  Événements                                                        */
  /* ------------------------------------------------------------------ */

  themeBtn.addEventListener('click', function () {
    applyTheme(theme === 'day' ? 'night' : 'day', true);
  });

  routeAssistantBtn.addEventListener('click', openRouteAssistant);
  routeGoBtn.addEventListener('click', calculateRoute);
  routeClearBtn.addEventListener('click', function () { clearRoute(true); });
  routeModeBtns.forEach(function (button) {
    button.addEventListener('click', function () {
      routeMode = button.dataset.mode;
      routeModeBtns.forEach(function (candidate) {
        const active = candidate === button;
        candidate.classList.toggle('active', active);
        candidate.setAttribute('aria-pressed', String(active));
      });
    });
  });

  byId('search-go').addEventListener('click', doSearch);
  searchEl.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') doSearch();
  });

  map.on('zoomend', updateVisibility);

  window.addEventListener('offline', function () {
    setStatus('Hors ligne : seul le fond « Carte » reste disponible.', 'error');
    if (prefs.roads && prefs.roadSource !== 'local') {
      prefs.roadSource = 'local';
      updateControls();
      applyRoads();
    }
  });
  window.addEventListener('online', function () {
    setStatus('Connexion rétablie.', 'ok');
    applyAllLayers();
  });

  /* ------------------------------------------------------------------ */
  /*  Démarrage                                                         */
  /* ------------------------------------------------------------------ */

  applyTheme(theme, false);
  applyAllLayers();
  updateControls();
  updateRouteOrigin();
  updateRouteDestination();

  /* ------------------------------------------------------------------ */
  /*  Chargement des données                                            */
  /* ------------------------------------------------------------------ */

  function loadJson(url) {
    return fetch(url).then(function (response) {
      if (!response.ok) throw new Error(url + ' : HTTP ' + response.status);
      return response.json();
    });
  }

  Promise.all([
    loadJson('data/countries.geojson'),
    loadJson('data/borders.geojson'),
    loadJson('data/labels.geojson'),
    loadJson('data/coastline.geojson')
  ]).then(function (data) {
    const palette = THEMES[theme];
    countriesData = data[0];
    labelsData = data[2];

    coastlineLayer = wrappedGeoJson(data[3], {
      interactive: false,
      renderer: linesRenderer,
      style: palette.coast
    });

    bordersLayer = wrappedGeoJson(data[1], {
      interactive: false,
      renderer: linesRenderer,
      style: palette.border
    });

    majorLabels = wrappedGeoJson(data[2], {
      filter: function (f) { return (f.properties.labelrank || 9) <= 3; },
      pointToLayer: labelMarker
    });
    minorLabels = wrappedGeoJson(data[2], {
      filter: function (f) { return (f.properties.labelrank || 9) > 3; },
      pointToLayer: labelMarker
    });

    countriesLayer = wrappedGeoJson(data[0], {
      style: countryStyles().land,
      onEachFeature: function (feature, layer) {
        layer.bindTooltip(feature.properties.name_fr || feature.properties.name, {
          sticky: true,
          className: 'country-tooltip'
        });
        layer.on({
          click: function () { selectLayer(layer); },
          mouseover: function () {
            if (layer !== selectedLayer) layer.setStyle(countryStyles().hover);
          },
          mouseout: function () {
            if (layer !== selectedLayer) layer.setStyle(countryStyles().land);
          }
        });
      }
    }).addTo(map);

    const names = data[0].features
      .map(function (f) { return f.properties.name_fr || f.properties.name; })
      .filter(Boolean)
      .sort(function (a, b) { return a.localeCompare(b, 'fr'); });
    listEl.innerHTML = names.map(function (name) {
      return '<option value="' + escapeHtml(name) + '"></option>';
    }).join('');

    map.attributionControl.addAttribution('Données : Natural Earth');
    updateVisibility();
    if (pendingSearch) {
      const query = pendingSearch;
      pendingSearch = null;
      searchEl.value = query;
      doSearch();
    } else {
      setStatus(data[0].features.length + ' pays chargés.', 'ok');
    }
  }).catch(function (error) {
    setStatus('Impossible de charger les données. Lancez le serveur local (voir README) — ' + error.message, 'error');
  });
})();
