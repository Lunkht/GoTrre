# GoTrre

Carte du monde **autonome** (pays, frontières, côtes, routes et noms) générée avec **QGIS 4.2.2 / PyQGIS / GDAL**, avec **mode jour et nuit**, prête à être intégrée dans une application mobile ou bureau.

Données : **Natural Earth** (domaine public) — 177 pays, 177 frontières, 1 428 tracés de côtes, 34 129 routes, 177 étiquettes. Aucun appel réseau externe n'est nécessaire à l'exécution des démos.

---

## 1. Contenu du projet

```
GoTrre/
├─ data/
│  ├─ source/                                    # données brutes Natural Earth
│  ├─ gotrre.gpkg                                # GeoPackage (5 couches)
│  ├─ geojson/                                   # exports WGS84 pour le web/mobile
│  ├─ mbtiles/gotrre-world.mbtiles               # tuiles vectorielles MVT, zoom 0→7, ~10 Mo
│  └─ style/
│     ├─ gotrre-style.json                       # style MapLibre jour
│     └─ gotrre-style-night.json                 # style MapLibre nuit
├─ qgis/
│  ├─ GoTrre.qgz                                 # projet QGIS thème jour (EPSG:3857)
│  └─ GoTrre_Night.qgz                           # projet QGIS thème nuit
├─ app/                                          # démo web responsive (mobile + bureau)
│  ├─ index.html                                 # démo Leaflet / GeoJSON (hors ligne)
│  ├─ maplibre.html                              # démo MapLibre / MBTiles vectorielles
│  ├─ css/, js/, vendor/, data/, glyphs/         # bibliothèques et données embarquées
└─ scripts/
   ├─ build_gotrre.py                            # régénère GPKG + GeoJSON + projets QGIS
   ├─ build_mbtiles.bat                          # régénère les MBTiles
   ├─ mbtiles_server.py                          # tuiles XYZ + TileJSON + styles + app
   ├─ serve_app.bat                              # démo Leaflet (port 8000)
   └─ serve_vector.bat                           # démo MapLibre (port 8080)
```

### Couches et champs

| Couche | Géométrie | Champs principaux |
|---|---|---|
| `countries` | MultiPolygon | `name`, `name_fr`, `admin`, `iso_a2`, `iso_a3`, `continent`, `pop_est` |
| `borders` | MultiLineString | mêmes champs que `countries` |
| `coastline` | MultiLineString | `featurecla`, `scalerank` |
| `roads` | MultiLineString | `name`, `type`, `featurecla`, `min_zoom`, `scalerank`, `length_km` |
| `labels` | Point | `name`, `name_fr`, `iso_a3`, `labelrank` |

---

## 2. Utiliser la carte tout de suite

### Démo Leaflet (Carte du monde & Tuiles des routes)

1. Double-clique sur `scripts\serve_app.bat`.
2. Ouvre <http://localhost:8000/index.html>.

Fonctions :
- **Carte plein écran** : la barre du haut n'a plus de fond et le bouton menu (burger ☰ qui devient ✕) flotte au-dessus de la carte, sans fond ni arrondi. Raccourcis : touche `M` ou `Échap`.
- **Trois fonds de carte** (menu *Fond de carte* ou bouton image de la colonne flottante) :
  - **Carte** : pays, frontières et côtes Natural Earth, 100 % hors ligne ;
  - **Plan** : rues CARTO (variante sombre en mode nuit), en ligne ;
  - **Satellite** : imagerie Esri World Imagery, en ligne.
- **Couches indépendantes** (menu *Couches*, mémorisées dans `localStorage`) :
  - **Routes** : au choix *Esri Transportation* (en ligne, jusqu'au niveau rue) ou *Natural Earth* (hors ligne, dessinée par tuiles canvas avec `geojson-vt`, zoom 3 à 11, classes autoroutes / routes secondaires / routes / pistes / ferries), avec réglage d'opacité ;
  - **Noms de lieux** : noms de pays locaux (fond Carte), étiquettes CARTO (Plan) ou Esri (Satellite) ;
  - **Frontières** et **Côtes** (fond Carte uniquement : les autres fonds les contiennent déjà).
- **Recherche & fiche pays** : les pays restent cliquables sur tous les fonds de carte.
- **Mode jour/nuit** : bascule de thème avec mémorisation locale.
- **Géolocalisation** : bouton **Me localiser** avec suivi GPS en direct et cercle de précision.

> Les fonds *Plan* et *Satellite* et la source de routes *Esri* chargent des tuiles sur Internet ; seuls le fond *Carte* et les routes *Natural Earth* fonctionnent hors ligne. Avant une mise en production, vérifie les conditions d'utilisation d'Esri et de CARTO (ou héberge tes propres tuiles).

### Démo MapLibre (tuiles vectorielles MBTiles)

1. Double-clique sur `scripts\serve_vector.bat`.
2. Ouvre <http://localhost:8080/maplibre.html>.

Le serveur Python expose :

| Route | Rôle |
|---|---|
| `/index.html` | démo Leaflet |
| `/maplibre.html` | démo MapLibre |
| `/tiles.json` | TileJSON des 5 couches vectorielles |
| `/tiles/{z}/{x}/{y}.pbf` | tuiles MVT (conversion TMS → XYZ incluse) |
| `/style.json` | style MapLibre jour |
| `/style-night.json` | style MapLibre nuit |
| `/glyphs/{fontstack}/{range}.pbf` | glyphes Noto Sans pour les étiquettes |

> La géolocalisation du navigateur exige un contexte sécurisé : `localhost` fonctionne, mais en production il faut servir l'app en **HTTPS**.

---

## 3. Ouvrir la carte dans QGIS

Ouvre `qgis\GoTrre.qgz` (jour) ou `qgis\GoTrre_Night.qgz` (nuit) avec QGIS 4.2.2. Les projets contiennent les 5 couches, les styles de tracé (côtes plus marquées, frontières fines, routes orangées) et les étiquettes avec halo. Projection Web Mercator, réexportable via les scripts.

---

## 4. Régénérer les données

Depuis `C:\Users\USER\Documents\Projects\GoTrre` :

```bat
"C:\Program Files\QGIS 4.2.2\bin\python-qgis.bat" scripts\build_gotrre.py
scripts\build_mbtiles.bat
```

Le script PyQGIS lit Natural Earth, corrige et simplifie les géométries, dérive les frontières (`native:polygonstolines`), écrit le GeoPackage et les GeoJSON, puis construit les deux projets QGIS (jour/nuit). `ogr2ogr` génère ensuite les tuiles MVT (zoom 0→7).

---

## 5. Intégration dans tes applications

### 5.1 Web / PWA — Leaflet (GeoJSON)

Copie `app/data/*.geojson` dans ton app, puis :

```js
const response = await fetch('/assets/gotrre/countries.geojson');
const geojson = await response.json();
L.geoJSON(geojson, {
  style: { color: '#9fb6c9', weight: 1, fillColor: '#d9e8f5', fillOpacity: 1 },
  onEachFeature: (feature, layer) =>
    layer.bindPopup(feature.properties.name_fr || feature.properties.name)
}).addTo(map);
```

Les routes sont dans `roads.geojson` (afficher à partir du zoom 3), les côtes dans `coastline.geojson`.

### 5.2 Web / PWA — MapLibre GL (tuiles vectorielles)

Serve le MBTiles avec `scripts\mbtiles_server.py`, puis :

```js
const map = new maplibregl.Map({
  container: 'map',
  style: '/assets/gotrre/style.json',  // ou style-night.json
  center: [0, 18],
  zoom: 2
});
map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: true }));
```

Le style référence `/tiles.json`, `/glyphs/...` et les couches `countries`, `coastline`, `borders`, `roads`, `labels`.

### 5.3 Mobile (iOS / Android)

- **Capacitor / Cordova** : embarque `app/` comme assets statiques et réutilise `index.html` (Leaflet + GeoJSON). Ajoute la permission `ACCESS_FINE_LOCATION` (Android) / `NSLocationWhenInUseUsageDescription` (iOS).
- **MapLibre natif** (`maplibre-gl-native`) : utilise `gotrre-world.mbtiles` comme source vectorielle locale avec `gotrre-style.json` ou `gotrre-style-night.json`. Le serveur Python n'est pas nécessaire : le SDK lit le MBTiles depuis le bundle.

### 5.4 Bureau (Electron / Qt / WinForms + WebView2)

Charge `app/index.html` dans une fenêtre WebView/Electron. Pour le rendu vectoriel, lance le serveur Python en processus enfant et charge `http://localhost:8080/maplibre.html`. Les projets `.qgz` restent disponibles pour les traitements QGIS.

---

## 6. Limites et licence

- **Routes** : réseau routier Natural Earth 10m (routes principales et secondaires), pas de navigation turn-by-turn ni de trafic. Pour des itinéraires, il faudra un moteur de routage (OSRM, Valhalla…) et un fond plus détaillé.
- **Pays** : Natural Earth 110m, carte générale ; zoom vectoriel limité à **7**.
- **Géolocalisation** : dépend du navigateur/appareil et de l'autorisation utilisateur.
- **Données** : Natural Earth, domaine public. Leaflet (BSD-2), MapLibre GL (BSD-3), geojson-vt (ISC), Noto Sans (SIL OFL 1.1).
# GoTrre
