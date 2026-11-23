@echo off
REM Regenerates data\mbtiles\geolan-world.mbtiles from data\geolan.gpkg
set QGISBIN=C:\Program Files\QGIS 4.2.2\bin
set ROOT=%~dp0..
if exist "%ROOT%\data\mbtiles\geolan-world.mbtiles" del /q "%ROOT%\data\mbtiles\geolan-world.mbtiles"
"%QGISBIN%\ogr2ogr.exe" -f MVT "%ROOT%\data\mbtiles\geolan-world.mbtiles" "%ROOT%\data\geolan.gpkg" countries borders labels roads coastline -dsco FORMAT=MBTILES -dsco NAME=geolan -dsco DESCRIPTION="GeoLan - pays, frontieres, routes et noms (Natural Earth)" -dsco MINZOOM=0 -dsco MAXZOOM=7 -dsco COMPRESS=YES -dsco SIMPLIFICATION=2 -t_srs EPSG:3857
echo.
echo Tuiles regenerees dans %ROOT%\data\mbtiles\geolan-world.mbtiles
