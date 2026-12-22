#pragma once
#include <cstdint>
struct MicSlotState { bool connected; bool singing; float hz; float midi; float rms; };
void micSystemInit();
void micSystemUpdate();
void micSystemShutdown();
void micSuspendForBackground();
void micResumeFromBackground();
void micSetEnabled(bool enabled);
bool micIsEnabled();
bool micIsWarmedUp(int idx);
int16_t* micGetDmaBuffer(int idx, uint32_t* outSamples, uint32_t* outWritePos);
MicSlotState micGetSlotState(int idx);
