#pragma once
#include <string>
#include <cstdint>

void bgmSystemInit();
void bgmUpdateStream(bool isPlaying, const std::string& ip, int port, const std::string& songId, int keyShift);
void bgmMixMicSamples(const int16_t* samples32k, size_t count);
void bgmSetPlayingSong(bool play);
void bgmSeekMusic(float sec);
void bgmPlaySe(const std::string& kind);
void bgmCycleEcho();
int bgmGetEchoMode();
void bgmSystemShutdown();
