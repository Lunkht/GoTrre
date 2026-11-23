/* GoTrre — demo Leaflet (100 % local, sans tuiles réseau). */
(function () {
  'use strict';

  const THEMES = {
    day: {
      land: { color: '#9fb6c9', weight: 0.8, opacity: 1, fillColor: '#d9e8f5', fillOpacity: 1 },
      highlight: { color: '#b3541e', weight: 2, fillColor: '#f6c89a', fillOpacity: 0.85 },
      border: { color: '#4d7799', weight: 0.9, opacity: 0.95 },
      coast: { color: '#2f5f82', weight: 1.6, opacity: 1 },
      road: { color: '#d9822b', weight: 1.3, opacity: 0.9 }
    },
    night: {
      land: { color: '#3d5a73', weight: 0.8, opacity: 1, fillColor: '#1d2b3a', fillOpacity: 1 },
      highlight: { color: '#f0b35a', weight: 2, fillColor: '#3a5a78', fillOpacity: 0.9 },
      border: { color: '#5d8aa8', weight: 0.9, opacity: 0.9 },
      coast: { color: '#8fc4e8', weight: 1.7, opacity: 1 },
      road: { color: '#f0b35a', weight: 1.4, opacity: 0.92 }
    }
  };

  const storedTheme = localStorage.getItem('gotrre-theme');
  let theme = storedTheme || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day');

  const map = L.map('map', {
    center: [18, 0],
    zoom: 2,
    minZoom: 1,
    maxZoom: 12,
    worldCopyJump: true,
    zoomControl: true,
    attributionControl: true
  });

  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
  map.attributionControl.setPrefix('GoTrre');

  const statusEl = document.getElementById('status');
  const searchEl = document.getElementById('search');
  const listEl = document.getElementById('countries-list');
  const locateBtn = document.getElementById('locate');
  const themeBtn = document.getElementById('theme');
  const canvasRenderer = L.canvas({ padding: 0.5 });

  let countriesLayer = null;
  let bordersLayer = null;
  let coastlineLayer = null;
  let roadsLayer = null;
  let majorLabels = null;
  let minorLabels = null;
  let selectedLayer = null;
  let labelsEnabled = true;
  let bordersEnabled = true;
  let coastlineEnabled = true;
  let roadsEnabled = true;
  let watchId = null;
  let userMarker = null;
  let accuracyCircle = null;

  function setStatus(message, kind) {
    statusEl.textContent = message;
    statusEl.className = 'status' + (kind ? ' ' + kind : '');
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
      .toLowerCase();
  }

  function formatNumber(value) {
    if (value == null) return '—';
    return new Intl.NumberFormat('fr-FR').format(value);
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

  function roadStyle() {
    const style = THEMES[theme].road;
    const zoom = map.getZoom();
    return {
      color: style.color,
      weight: zoom >= 5 ? style.weight + 0.5 : style.weight,
      opacity: style.opacity
    };
  }

  function updateLayerStyles() {
    const palette = THEMES[theme];
    if (countriesLayer) {
      countriesLayer.eachLayer(function (layer) {
        layer.setStyle(layer === selectedLayer ? palette.highlight : palette.land);
      });
    }
    if (bordersLayer) bordersLayer.setStyle(palette.border);
    if (coastlineLayer) coastlineLayer.setStyle(palette.coast);
    if (roadsLayer) roadsLayer.setStyle(roadStyle());
  }

  function updateVisibility() {
    if (!majorLabels || !minorLabels || !bordersLayer || !coastlineLayer || !roadsLayer) return;
    const zoom = map.getZoom();
    const layers = [
      [majorLabels, labelsEnabled && zoom >= 2],
      [minorLabels, labelsEnabled && zoom >= 4],
      [bordersLayer, bordersEnabled],
      [coastlineLayer, coastlineEnabled],
      [roadsLayer, roadsEnabled && zoom >= 3]
    ];
    layers.forEach(function (entry) {
      if (entry[1] && !map.hasLayer(entry[0])) map.addLayer(entry[0]);
      if (!entry[1] && map.hasLayer(entry[0])) map.removeLayer(entry[0]);
    });
    if (roadsLayer) roadsLayer.setStyle(roadStyle());
  }

  function applyTheme(nextTheme, persist) {
    theme = nextTheme === 'night' ? 'night' : 'day';
    document.documentElement.dataset.theme = theme;
    themeBtn.textContent = theme === 'day' ? '☾' : '☀';
    themeBtn.title = theme === 'day' ? 'Passer en mode nuit' : 'Passer en mode jour';
    if (persist) localStorage.setItem('gotrre-theme', theme);
    updateLayerStyles();
  }

  function showCountryInfo(properties, latlng) {
    document.getElementById('info-details').hidden = false;
    document.getElementById('info-title').textContent =
      properties.name_fr || properties.name || 'Pays';
    document.getElementById('info-name').textContent = properties.name || '—';
    document.getElementById('info-local').textContent = properties.name_fr || '—';
    document.getElementById('info-iso').textContent =
      [properties.iso_a2, properties.iso_a3].filter(Boolean).join(' / ') || '—';
    document.getElementById('info-continent').textContent = properties.continent || '—';
    document.getElementById('info-pop').textContent = formatNumber(properties.pop_est);
    document.getElementById('info-coords').textContent = latlng
      ? latlng.lat.toFixed(2) + '°, ' + latlng.lng.toFixed(2) + '°'
      : '—';
  }

  function selectLayer(layer) {
    const palette = THEMES[theme];
    if (selectedLayer && selectedLayer !== layer) selectedLayer.setStyle(palette.land);
    selectedLayer = layer;
    if (layer) {
      layer.setStyle(palette.highlight);
      if (layer.bringToFront) layer.bringToFront();
      showCountryInfo(layer.feature.properties, layer.getBounds().getCenter());
    }
  }

  function findCountry(query) {
    const needle = normalize(query.trim());
    if (!needle || !countriesLayer) return null;
    let found = null;
    countriesLayer.eachLayer(function (layer) {
      const props = layer.feature.properties;
      if (found) return;
      if ([props.name_fr, props.name, props.admin, props.iso_a2, props.iso_a3]
        .some(function (value) { return normalize(value) === needle; })) {
        found = layer;
      }
    });
    if (!found) {
      countriesLayer.eachLayer(function (layer) {
        const props = layer.feature.properties;
        if (found) return;
        if ([props.name_fr, props.name, props.admin]
          .some(function (value) { return normalize(value).includes(needle); })) {
          found = layer;
        }
      });
    }
    return found;
  }

  function doSearch() {
    const layer = findCountry(searchEl.value);
    if (!layer) {
      setStatus('Pays introuvable : ' + searchEl.value, 'error');
      return;
    }
    selectLayer(layer);
    map.flyToBounds(layer.getBounds().pad(0.25), { duration: 0.8, maxZoom: 7 });
    setStatus('Pays trouvé : ' + (layer.feature.properties.name_fr || layer.feature.properties.name), 'ok');
  }

  function onPosition(position) {
    const coords = position.coords;
    const latlng = [coords.latitude, coords.longitude];
    if (!userMarker) {
      accuracyCircle = L.circle(latlng, {
        radius: coords.accuracy || 0,
        color: '#d9472f',
        weight: 1,
        fillColor: '#d9472f',
        fillOpacity: 0.12
      }).addTo(map);
      userMarker = L.marker(latlng, {
        icon: L.divIcon({ className: 'user-marker', iconSize: [18, 18], iconAnchor: [9, 9] }),
        title: 'Ma position'
      }).addTo(map).bindPopup('Ma position<br>Précision : ' + Math.round(coords.accuracy) + ' m');
    } else {
      userMarker.setLatLng(latlng);
      accuracyCircle.setLatLng(latlng).setRadius(coords.accuracy || 0);
    }
    if (!map.getBounds().pad(-0.15).contains(latlng)) {
      map.flyTo(latlng, Math.max(map.getZoom(), 9), { duration: 1 });
    }
    setStatus('Position reçue · précision ~' + Math.round(coords.accuracy) + ' m', 'ok');
  }

  function onPositionError(error) {
    const messages = {
      1: 'Autorisation de géolocalisation refusée.',
      2: 'Position indisponible.',
      3: 'Délai de géolocalisation dépassé.'
    };
    setStatus(messages[error.code] || 'Erreur de géolocalisation.', 'error');
    stopWatching();
  }

  function stopWatching() {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    locateBtn.classList.remove('active');
    locateBtn.querySelector('.label').textContent = 'Me localiser';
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
    locateBtn.classList.add('active');
    locateBtn.querySelector('.label').textContent = 'Arrêter';
    watchId = navigator.geolocation.watchPosition(onPosition, onPositionError, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 15000
    });
  });

  themeBtn.addEventListener('click', function () {
    applyTheme(theme === 'day' ? 'night' : 'day', true);
  });

  document.getElementById('reset').addEventListener('click', function () {
    stopWatching();
    if (selectedLayer) selectedLayer.setStyle(THEMES[theme].land);
    selectedLayer = null;
    document.getElementById('info-details').hidden = true;
    document.getElementById('info-title').textContent = 'Informations';
    map.flyTo([18, 0], 2, { duration: 0.8 });
    setStatus('Vue monde entier.');
  });

  document.getElementById('search-go').addEventListener('click', doSearch);
  searchEl.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') doSearch();
  });

  document.getElementById('toggle-borders').addEventListener('change', function (event) {
    bordersEnabled = event.target.checked;
    updateVisibility();
  });
  document.getElementById('toggle-coastline').addEventListener('change', function (event) {
    coastlineEnabled = event.target.checked;
    updateVisibility();
  });
  document.getElementById('toggle-roads').addEventListener('change', function (event) {
    roadsEnabled = event.target.checked;
    updateVisibility();
  });
  document.getElementById('toggle-labels').addEventListener('change', function (event) {
    labelsEnabled = event.target.checked;
    updateVisibility();
  });
  map.on('zoomend', updateVisibility);

  applyTheme(theme, false);

  Promise.all([
    fetch('data/countries.geojson').then(function (r) { return r.json(); }),
    fetch('data/borders.geojson').then(function (r) { return r.json(); }),
    fetch('data/labels.geojson').then(function (r) { return r.json(); }),
    fetch('data/coastline.geojson').then(function (r) { return r.json(); }),
    fetch('data/roads.geojson').then(function (r) { return r.json(); })
  ]).then(function (data) {
    const palette = THEMES[theme];

    coastlineLayer = L.geoJSON(data[3], {
      interactive: false,
      renderer: canvasRenderer,
      style: palette.coast
    });

    bordersLayer = L.geoJSON(data[1], {
      interactive: false,
      renderer: canvasRenderer,
      style: palette.border
    });

    roadsLayer = L.geoJSON(data[4], {
      interactive: false,
      renderer: canvasRenderer,
      style: roadStyle
    });

    majorLabels = L.geoJSON(data[2], {
      filter: function (f) { return (f.properties.labelrank || 9) <= 3; },
      pointToLayer: labelMarker
    });
    minorLabels = L.geoJSON(data[2], {
      filter: function (f) { return (f.properties.labelrank || 9) > 3; },
      pointToLayer: labelMarker
    });

    countriesLayer = L.geoJSON(data[0], {
      style: palette.land,
      onEachFeature: function (feature, layer) {
        layer.bindTooltip(feature.properties.name_fr || feature.properties.name, {
          sticky: true,
          className: 'country-tooltip'
        });
        layer.on({
          click: function () { selectLayer(layer); },
          mouseover: function () {
            if (layer !== selectedLayer) layer.setStyle({ weight: 1.6, fillColor: theme === 'day' ? '#c4dcee' : '#2b4760' });
          },
          mouseout: function () { if (layer !== selectedLayer) layer.setStyle(THEMES[theme].land); }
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
    setStatus(data[0].features.length + ' pays · ' + data[4].features.length + ' routes chargées.', 'ok');
  }).catch(function (error) {
    setStatus('Impossible de charger les données. Lancez le serveur local (voir README) — ' + error.message, 'error');
  });
})();
