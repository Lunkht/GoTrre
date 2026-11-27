"""Build the GoTrre datasets and QGIS projects with PyQGIS (QGIS 4.x).

Run with:
  "C:\\Program Files\\QGIS 4.2.2\\bin\\python-qgis.bat" scripts\\build_gotrre.py

Outputs:
  data/gotrre.gpkg              countries, borders, labels, roads, coastline
  data/geojson/*.geojson        web/mobile friendly exports (WGS84)
  qgis/GoTrre.qgz               day theme
  qgis/GoTrre_Night.qgz         night theme
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from qgis.core import (
    QgsApplication,
    QgsCoordinateReferenceSystem,
    QgsCoordinateTransformContext,
    QgsFeature,
    QgsField,
    QgsFillSymbol,
    QgsGeometry,
    QgsLineSymbol,
    QgsMarkerSymbol,
    QgsPalLayerSettings,
    QgsPointXY,
    QgsProject,
    QgsSingleSymbolRenderer,
    QgsTextBufferSettings,
    QgsTextFormat,
    QgsVectorFileWriter,
    QgsVectorLayer,
    QgsVectorLayerSimpleLabeling,
    QgsWkbTypes,
)
from qgis.PyQt.QtCore import QVariant
from qgis.PyQt.QtGui import QColor, QFont

ROOT = Path(__file__).resolve().parents[1]
COUNTRIES_SOURCE = ROOT / "data" / "source" / "ne_110m_admin_0_countries.geojson"
ROADS_SOURCE = ROOT / "data" / "source" / "ne_10m_roads.geojson"
COASTLINE_SOURCE = ROOT / "data" / "source" / "ne_50m_coastline.geojson"
GPKG = ROOT / "data" / "gotrre.gpkg"
GEOJSON_DIR = ROOT / "data" / "geojson"
QGZ_DAY = ROOT / "qgis" / "GoTrre.qgz"
QGZ_NIGHT = ROOT / "qgis" / "GoTrre_Night.qgz"

COUNTRY_FIELDS = [
    ("name", QVariant.String),
    ("name_fr", QVariant.String),
    ("admin", QVariant.String),
    ("iso_a2", QVariant.String),
    ("iso_a3", QVariant.String),
    ("continent", QVariant.String),
    ("pop_est", QVariant.LongLong),
]
LABEL_FIELDS = [
    ("name", QVariant.String),
    ("name_fr", QVariant.String),
    ("iso_a3", QVariant.String),
    ("labelrank", QVariant.Int),
]
ROAD_FIELDS = [
    ("name", QVariant.String),
    ("type", QVariant.String),
    ("featurecla", QVariant.String),
    ("min_zoom", QVariant.Double),
    ("scalerank", QVariant.Int),
    ("length_km", QVariant.Int),
]
COASTLINE_FIELDS = [
    ("featurecla", QVariant.String),
    ("scalerank", QVariant.Int),
]

THEMES = {
    "day": {
        "title": "GoTrre - Carte du monde (jour)",
        "background": "#eaf3fb",
        "land": "#d9e8f5",
        "land_outline": "#9fb6c9",
        "coast": "#2f5f82",
        "border": "#4d7799",
        "road": "#d9822b",
        "label": "#163247",
        "label_buffer": "#ffffff",
    },
    "night": {
        "title": "GoTrre - Carte du monde (nuit)",
        "background": "#141414",
        "land": "#2b2b2b",
        "land_outline": "#4d4d4d",
        "coast": "#ffffff",
        "border": "#9a9a9a",
        "road": "#c9c9c9",
        "label": "#ffffff",
        "label_buffer": "#1a1a1a",
    },
}


def log(message: str) -> None:
    print("[GoTrre] " + message, flush=True)


def memory_layer(geometry: str, name: str, fields: list[tuple[str, object]]) -> QgsVectorLayer:
    layer = QgsVectorLayer(f"{geometry}?crs=EPSG:4326", name, "memory")
    provider = layer.dataProvider()
    provider.addAttributes([QgsField(field_name, field_type) for field_name, field_type in fields])
    layer.updateFields()
    return layer


def text_or_none(value) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    if text in ("-99", "-99.0", "None", "null"):
        return ""
    return text


def int_or_none(value):
    try:
        if value is None or str(value).strip() in ("", "-99", "None", "null"):
            return None
        return int(float(value))
    except (TypeError, ValueError):
        return None


def float_or_none(value):
    try:
        if value is None or str(value).strip() in ("", "-99", "None", "null"):
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


def normalize_geometry(geometry: QgsGeometry, expected_type: int) -> QgsGeometry:
    """Make a geometry valid, multipart, and containing only one geometry type."""
    if geometry.isEmpty():
        return geometry
    if not geometry.isGeosValid():
        geometry = geometry.makeValid()
    if geometry.isEmpty():
        return geometry
    if QgsWkbTypes.flatType(geometry.wkbType()) == QgsWkbTypes.GeometryCollection:
        collection = geometry.constGet()
        parts = []
        for index in range(collection.geometryCount()):
            part = QgsGeometry(collection.geometryN(index))
            if part.isEmpty():
                continue
            if QgsWkbTypes.geometryType(part.wkbType()) != expected_type:
                continue
            if not part.isMultipart():
                part.convertToMultiType()
            parts.append(part)
        geometry = QgsGeometry.unaryUnion(parts) if parts else QgsGeometry()
    if geometry.isEmpty():
        return geometry
    if not geometry.isMultipart():
        geometry.convertToMultiType()
    return geometry


def write_layer(layer: QgsVectorLayer, path: Path, driver: str, layer_name: str,
                overwrite_file: bool = False, layer_options: list[str] | None = None) -> None:
    options = QgsVectorFileWriter.SaveVectorOptions()
    options.driverName = driver
    options.layerName = layer_name
    options.fileEncoding = "UTF-8"
    options.actionOnExistingFile = (
        QgsVectorFileWriter.CreateOrOverwriteFile
        if overwrite_file
        else QgsVectorFileWriter.CreateOrOverwriteLayer
    )
    if layer_options:
        options.layerOptions = layer_options
    result = QgsVectorFileWriter.writeAsVectorFormatV3(
        layer, str(path), QgsCoordinateTransformContext(), options
    )
    if result[0] != QgsVectorFileWriter.NoError:
        raise RuntimeError(f"Failed to write {layer_name} to {path}: {result}")


def build_countries_and_labels(source: QgsVectorLayer):
    countries = memory_layer("MultiPolygon", "countries", COUNTRY_FIELDS)
    labels = memory_layer("Point", "labels", LABEL_FIELDS)
    countries_provider = countries.dataProvider()
    labels_provider = labels.dataProvider()
    label_missing = 0
    field_map = {field.name(): index for index, field in enumerate(source.fields())}

    for feature in source.getFeatures():
        attrs = feature.attributes()

        def get(field_name: str):
            index = field_map.get(field_name, -1)
            return attrs[index] if index >= 0 else None

        geometry = normalize_geometry(QgsGeometry(feature.geometry()), QgsWkbTypes.PolygonGeometry)
        if geometry.isEmpty():
            continue

        iso_a2 = text_or_none(get("ISO_A2_EH")) or text_or_none(get("ISO_A2"))
        country = QgsFeature(countries.fields())
        country.setGeometry(geometry)
        country.setAttributes(
            [
                text_or_none(get("NAME")),
                text_or_none(get("NAME_FR")),
                text_or_none(get("ADMIN")),
                iso_a2,
                text_or_none(get("ADM0_A3")),
                text_or_none(get("CONTINENT")),
                int_or_none(get("POP_EST")),
            ]
        )
        countries_provider.addFeature(country)

        x = float(get("LABEL_X") or 0)
        y = float(get("LABEL_Y") or 0)
        if -180 <= x <= 180 and -90 <= y <= 90:
            label_geometry = QgsGeometry.fromPointXY(QgsPointXY(x, y))
        else:
            label_geometry = geometry.pointOnSurface()
            label_missing += 1
        if label_geometry is None or label_geometry.isEmpty():
            continue
        label = QgsFeature(labels.fields())
        label.setGeometry(label_geometry)
        label.setAttributes(
            [
                text_or_none(get("NAME")),
                text_or_none(get("NAME_FR")),
                text_or_none(get("ADM0_A3")),
                int_or_none(get("LABELRANK")),
            ]
        )
        labels_provider.addFeature(label)

    log(f"Countries: {countries.featureCount()}, labels: {labels.featureCount()} "
        f"(fallback label points: {label_missing})")
    return countries, labels


def build_roads() -> QgsVectorLayer:
    source = QgsVectorLayer(str(ROADS_SOURCE), "roads_source", "ogr")
    if not source.isValid():
        raise RuntimeError(f"Roads source is invalid: {ROADS_SOURCE}")
    source.setSubsetString("min_zoom <= 7")
    roads = memory_layer("MultiLineString", "roads", ROAD_FIELDS)
    provider = roads.dataProvider()
    field_map = {field.name(): index for index, field in enumerate(source.fields())}
    skipped = 0

    for feature in source.getFeatures():
        geometry = QgsGeometry(feature.geometry())
        if geometry.isEmpty():
            skipped += 1
            continue
        geometry = normalize_geometry(geometry, QgsWkbTypes.LineGeometry)
        if geometry.isEmpty():
            skipped += 1
            continue
        geometry = geometry.simplify(0.01)
        if geometry.isEmpty():
            skipped += 1
            continue
        attrs = feature.attributes()

        def get(field_name: str):
            index = field_map.get(field_name, -1)
            return attrs[index] if index >= 0 else None

        road = QgsFeature(roads.fields())
        road.setGeometry(geometry)
        road.setAttributes(
            [
                text_or_none(get("name")),
                text_or_none(get("type")),
                text_or_none(get("featurecla")),
                float_or_none(get("min_zoom")),
                int_or_none(get("scalerank")),
                int_or_none(get("length_km")),
            ]
        )
        provider.addFeature(road)

    log(f"Roads: {roads.featureCount()} (skipped: {skipped})")
    return roads


def build_coastline() -> QgsVectorLayer:
    source = QgsVectorLayer(str(COASTLINE_SOURCE), "coastline_source", "ogr")
    if not source.isValid():
        raise RuntimeError(f"Coastline source is invalid: {COASTLINE_SOURCE}")
    coastline = memory_layer("MultiLineString", "coastline", COASTLINE_FIELDS)
    provider = coastline.dataProvider()
    field_map = {field.name(): index for index, field in enumerate(source.fields())}

    for feature in source.getFeatures():
        geometry = normalize_geometry(QgsGeometry(feature.geometry()), QgsWkbTypes.LineGeometry)
        if geometry.isEmpty():
            continue
        geometry = geometry.simplify(0.004)
        if geometry.isEmpty():
            continue
        attrs = feature.attributes()

        def get(field_name: str):
            index = field_map.get(field_name, -1)
            return attrs[index] if index >= 0 else None

        item = QgsFeature(coastline.fields())
        item.setGeometry(geometry)
        item.setAttributes(
            [text_or_none(get("featurecla")), int_or_none(get("scalerank"))]
        )
        provider.addFeature(item)

    log(f"Coastline: {coastline.featureCount()}")
    return coastline


def add_layer(project: QgsProject, layer_name: str, display_name: str | None = None) -> QgsVectorLayer:
    layer = QgsVectorLayer(f"{GPKG}|layername={layer_name}", display_name or layer_name, "ogr")
    if not layer.isValid():
        raise RuntimeError(f"Unable to load layer {layer_name} from {GPKG}")
    project.addMapLayer(layer)
    return layer


def build_project(path: Path, theme_name: str) -> None:
    theme = THEMES[theme_name]
    project = QgsProject.instance()
    project.clear()
    project.setCrs(QgsCoordinateReferenceSystem("EPSG:3857"))
    try:
        project.setBackgroundColor(QColor(theme["background"]))
    except AttributeError:
        pass

    # Bottom to top drawing order.
    countries = add_layer(project, "countries")
    coastline = add_layer(project, "coastline")
    borders = add_layer(project, "borders")
    roads = add_layer(project, "roads")
    labels = add_layer(project, "labels")

    countries.setRenderer(
        QgsSingleSymbolRenderer(
            QgsFillSymbol.createSimple(
                {
                    "color": theme["land"],
                    "outline_color": theme["land_outline"],
                    "outline_style": "solid",
                    "outline_width": "0.12",
                }
            )
        )
    )
    coastline.setRenderer(
        QgsSingleSymbolRenderer(
            QgsLineSymbol.createSimple(
                {"color": theme["coast"], "width": "0.38", "line_style": "solid"}
            )
        )
    )
    borders.setRenderer(
        QgsSingleSymbolRenderer(
            QgsLineSymbol.createSimple(
                {"color": theme["border"], "width": "0.20", "line_style": "solid"}
            )
        )
    )
    roads.setRenderer(
        QgsSingleSymbolRenderer(
            QgsLineSymbol.createSimple(
                {"color": theme["road"], "width": "0.30", "line_style": "solid"}
            )
        )
    )
    labels.setRenderer(
        QgsSingleSymbolRenderer(
            QgsMarkerSymbol.createSimple(
                {
                    "name": "circle",
                    "color": "0,0,0,0",
                    "outline_color": "0,0,0,0",
                    "size": "0",
                }
            )
        )
    )

    label_settings = QgsPalLayerSettings()
    label_settings.fieldName = "name"
    label_settings.placement = QgsPalLayerSettings.Placement.OverPoint
    label_settings.dist = 1
    text_format = QgsTextFormat()
    text_format.setFont(QFont("Segoe UI", 9))
    text_format.setSize(9)
    text_format.setColor(QColor(theme["label"]))
    buffer = QgsTextBufferSettings()
    buffer.setEnabled(True)
    buffer.setSize(0.9)
    buffer.setColor(QColor(theme["label_buffer"]))
    text_format.setBuffer(buffer)
    label_settings.setFormat(text_format)
    labels.setLabeling(QgsVectorLayerSimpleLabeling(label_settings))
    labels.setLabelsEnabled(True)

    project.setTitle(theme["title"])
    project.setFileName(str(path))
    if not project.write(str(path)):
        raise RuntimeError(f"Failed to write QGIS project to {path}")
    log(f"QGIS project written: {path}")


def main() -> int:
    app = QgsApplication([], False)
    app.initQgis()
    try:
        plugins_dir = Path(os.environ["QGIS_PREFIX_PATH"]) / "python" / "plugins"
        sys.path.append(str(plugins_dir))
        from processing.core.Processing import Processing

        Processing.initialize()
        from qgis import processing

        log(f"Reading {COUNTRIES_SOURCE}")
        source = QgsVectorLayer(str(COUNTRIES_SOURCE), "natural_earth", "ogr")
        if not source.isValid():
            raise RuntimeError("Natural Earth source layer is invalid")

        countries, labels = build_countries_and_labels(source)
        roads = build_roads()
        coastline = build_coastline()

        log("Writing GeoPackage layers")
        if GPKG.exists():
            GPKG.unlink()
        write_layer(countries, GPKG, "GPKG", "countries", overwrite_file=True)
        write_layer(labels, GPKG, "GPKG", "labels")
        write_layer(roads, GPKG, "GPKG", "roads")
        write_layer(coastline, GPKG, "GPKG", "coastline")

        countries_gpkg = QgsVectorLayer(
            f"{GPKG}|layername=countries", "countries", "ogr"
        )
        result = processing.run(
            "native:polygonstolines",
            {"INPUT": countries_gpkg, "OUTPUT": "memory:"},
        )
        borders = result["OUTPUT"]
        borders.setName("borders")
        write_layer(borders, GPKG, "GPKG", "borders")
        log(f"Borders: {borders.featureCount()}")

        log("Writing GeoJSON exports")
        for layer_name in ("countries", "borders", "labels", "roads", "coastline"):
            layer = QgsVectorLayer(
                f"{GPKG}|layername={layer_name}", layer_name, "ogr"
            )
            precision = "4" if layer_name in ("roads", "coastline") else "5"
            write_layer(
                layer,
                GEOJSON_DIR / f"{layer_name}.geojson",
                "GeoJSON",
                layer_name,
                overwrite_file=True,
                layer_options=[f"COORDINATE_PRECISION={precision}"],
            )

        build_project(QGZ_DAY, "day")
        build_project(QGZ_NIGHT, "night")
        log("Done.")
        return 0
    finally:
        app.exitQgis()


if __name__ == "__main__":
    sys.exit(main())
