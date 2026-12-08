@echo off
cd /d %~dp0
docker compose up -d
timeout /t 3 /nobreak >nul
start "" "msedge.exe" --autoplay-policy=no-user-gesture-required --start-fullscreen http://localhost:3000/tv
