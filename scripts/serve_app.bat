@echo off
REM Démo Leaflet sur http://localhost:8000
py -3 -m http.server 8000 --bind 127.0.0.1 --directory "%~dp0..\app"
pause
