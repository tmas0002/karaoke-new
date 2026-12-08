@echo off
cd /d E:\Programfiles\karaoke-new
docker compose up -d
timeout /t 3 /nobreak >nul
start "" "msedge.exe" --autoplay-policy=no-user-gesture-required --start-fullscreen http://localhost:3000/tv
