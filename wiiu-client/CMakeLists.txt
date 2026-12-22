cmake_minimum_required(VERSION 3.13)
project(oasys_karaoke_wiiu C CXX)
set(CMAKE_CXX_STANDARD 17)

find_package(SDL2 REQUIRED)
find_package(SDL2_ttf REQUIRED)

add_executable(oasys_karaoke_wiiu
    src/main.cpp
    src/net_client.cpp
    src/mic_pitch.cpp
    src/bgm_audio.cpp
)

target_include_directories(oasys_karaoke_wiiu PRIVATE ${SDL2_INCLUDE_DIRS} /opt/devkitpro/portlibs/ppc/include)
target_link_directories(oasys_karaoke_wiiu PRIVATE /opt/devkitpro/portlibs/ppc/lib)
target_link_libraries(oasys_karaoke_wiiu vorbisfile vorbis ogg SDL2_ttf harfbuzz freetype brotlidec brotlicommon bz2 png SDL2::SDL2 z m)

wut_create_rpx(oasys_karaoke_wiiu)
wut_create_wuhb(oasys_karaoke_wiiu
    NAME "OASYS Karaoke Pro"
    SHORTNAME "OASYS Karaoke"
    AUTHOR "tmas0002"
    TITLE_ID "00050000109A5C01"
)
