@echo off
cd /d "%~dp0"
echo Building OASYS Karaoke Pro for Wii U Aroma (.wuhb)...
docker run --rm -v "%cd%:/src" -w /src devkitpro/devkitppc:latest bash -c "mkdir -p build && cd build && /opt/devkitpro/portlibs/wiiu/bin/powerpc-eabi-cmake .. && make -j4 && cp oasys_karaoke_wiiu.wuhb /src/"
if exist oasys_karaoke_wiiu.wuhb (
    echo [SUCCESS] oasys_karaoke_wiiu.wuhb has been created!
) else (
    echo [ERROR] Build failed.
)
pause