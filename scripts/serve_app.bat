@echo off
REM Demo Leaflet (GeoJSON local) sur http://localhost:8000
call "C:\Program Files\QGIS 4.2.2\bin\python-qgis.bat" -m http.server 8000 --bind 127.0.0.1 --directory "%~dp0..\app"
