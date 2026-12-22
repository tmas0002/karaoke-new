#include "mic_pitch.h"
#include <mic/mic.h>
#include <coreinit/memdefaultheap.h>
#include <coreinit/cache.h>
#include <cmath>
#include <cstring>
#include <vector>
#include <atomic>

static MICHandle gMicHandle[2] = { -1, -1 };
static MICWorkMemory gWorkMem[2] = {};
static int16_t* gRingBuf[2] = { nullptr, nullptr };
static MicSlotState gState[2] = {};
static std::atomic<bool> gMicEnabled{true};
static std::atomic<bool> gSuspended{false};
static uint32_t gPrevPos[2] = { 0, 0 };
static uint32_t gAccumSamples[2] = { 0, 0 };

static constexpr size_t RING_SAMPLES = 0x2800;
static constexpr uint32_t FRAME_SIZE = 1024;
static constexpr float SAMPLE_RATE   = 32000.0f;

void micSetEnabled(bool enabled) { gMicEnabled.store(enabled, std::memory_order_release); }
bool micIsEnabled() { return gMicEnabled.load(std::memory_order_acquire); }
void micSuspendForBackground() { gSuspended.store(true, std::memory_order_release); }
void micResumeFromBackground() { gSuspended.store(false, std::memory_order_release); }
bool micIsWarmedUp(int idx) { return (idx >= 0 && idx <= 1) ? (gAccumSamples[idx] >= 16000) : false; }

int16_t* micGetDmaBuffer(int idx, uint32_t* outSamples, uint32_t* outWritePos) {
    if (idx < 0 || idx > 1 || gMicHandle[idx] < 0 || !gRingBuf[idx]) return nullptr;
    if (outSamples) *outSamples = RING_SAMPLES;
    if (outWritePos) {
        MICStatus st = {};
        if (MICGetStatus(gMicHandle[idx], &st) == MIC_ERROR_OK && st.bufferPos >= 0) {
            *outWritePos = (uint32_t)st.bufferPos % RING_SAMPLES;
        } else {
            *outWritePos = 0;
        }
    }
    return gRingBuf[idx];
}

static float detectYinPitch(const float* buf, int n, float sr, float& outRms) {
    double sq = 0.0;
    for (int i = 0; i < n; ++i) sq += (double)buf[i] * buf[i];
    outRms = (float)std::sqrt(sq / n);
    if (outRms < 0.0022f) return -1.0f;

    int minTau = (int)(sr / 1150.0f);
    int maxTau = (int)(sr / 90.0f);
    if (maxTau >= n / 2) maxTau = n / 2 - 1;
    if (minTau < 2 || minTau >= maxTau) return -1.0f;

    std::vector<float> diff(maxTau + 1, 0.0f);
    for (int tau = 1; tau <= maxTau; ++tau) {
        double sum = 0.0;
        for (int j = 0; j < maxTau; ++j) {
            double d = (double)buf[j] - (double)buf[j + tau];
            sum += d * d;
        }
        diff[tau] = (float)sum;
    }

    std::vector<float> cmnd(maxTau + 1, 1.0f);
    double running = 0.0;
    for (int tau = 1; tau <= maxTau; ++tau) {
        running += diff[tau];
        cmnd[tau] = (running > 1e-9) ? (float)(diff[tau] * tau / running) : 1.0f;
    }

    int bestTau = -1;
    for (int tau = minTau; tau <= maxTau; ++tau) {
        if (cmnd[tau] < 0.16f) {
            while (tau + 1 <= maxTau && cmnd[tau + 1] < cmnd[tau]) tau++;
            bestTau = tau;
            break;
        }
    }
    if (bestTau < 0) return -1.0f;

    float betterTau = (float)bestTau;
    if (bestTau > 1 && bestTau < maxTau) {
        float s0 = cmnd[bestTau - 1], s1 = cmnd[bestTau], s2 = cmnd[bestTau + 1];
        float denom = 2.0f * (2.0f * s1 - s2 - s0);
        if (std::fabs(denom) > 1e-6f) betterTau += (s2 - s0) / denom;
    }
    return sr / betterTau;
}

void micSystemInit() {
    gSuspended.store(false, std::memory_order_release);
    for (int i = 0; i < 2; ++i) {
        gMicHandle[i] = -1;
        gPrevPos[i] = 0;
        gAccumSamples[i] = 0;
        gState[i] = {};
        std::memset(&gWorkMem[i], 0, sizeof(MICWorkMemory));
        gRingBuf[i] = (int16_t*)MEMAllocFromDefaultHeapEx(RING_SAMPLES * sizeof(int16_t), 0x40);
        if (!gRingBuf[i]) continue;
        std::memset(gRingBuf[i], 0, RING_SAMPLES * sizeof(int16_t));
        DCFlushRange(gRingBuf[i], RING_SAMPLES * sizeof(int16_t));
        gWorkMem[i].sampleMaxCount = RING_SAMPLES;
        gWorkMem[i].sampleBuffer = gRingBuf[i];
        MICError err = MIC_ERROR_OK;
        gMicHandle[i] = MICInit((MICInstance)i, 0, &gWorkMem[i], &err);
        if (gMicHandle[i] >= 0 && err == MIC_ERROR_OK) {
            MICOpen(gMicHandle[i]);
            gState[i].connected = true;
        } else {
            gMicHandle[i] = -1;
            gState[i].connected = false;
        }
    }
}

void micSystemUpdate() {
    if (gSuspended.load(std::memory_order_acquire) || !gMicEnabled.load(std::memory_order_acquire)) {
        for (int i = 0; i < 2; ++i) { gState[i].singing = false; gState[i].rms = 0.0f; gState[i].midi = -1.0f; }
        return;
    }
    float fbuf[FRAME_SIZE];
    for (int i = 0; i < 2; ++i) {
        if (gMicHandle[i] < 0 || !gRingBuf[i]) {
            gState[i] = { false, false, 0.0f, -1.0f, 0.0f };
            continue;
        }
        MICStatus st = {};
        if (MICGetStatus(gMicHandle[i], &st) != MIC_ERROR_OK) {
            gState[i].connected = false;
            continue;
        }
        gState[i].connected = true;
        uint32_t wPos = (uint32_t)(st.bufferPos >= 0 ? st.bufferPos : 0) % RING_SAMPLES;
        uint32_t delta = (wPos + RING_SAMPLES - gPrevPos[i]) % RING_SAMPLES;
        gPrevPos[i] = wPos;
        if (gAccumSamples[i] < 32000) gAccumSamples[i] += delta;
        if (st.availableData > 0) MICSetDataConsumed(gMicHandle[i], st.availableData);

        DCInvalidateRange(gRingBuf[i], RING_SAMPLES * sizeof(int16_t));
        for (uint32_t k = 0; k < FRAME_SIZE; ++k) {
            uint32_t idx = (wPos + RING_SAMPLES - FRAME_SIZE + k) % RING_SAMPLES;
            fbuf[k] = (float)gRingBuf[i][idx] / 32768.0f;
        }
        float rms = 0.0f;
        float hz = detectYinPitch(fbuf, FRAME_SIZE, SAMPLE_RATE, rms);
        gState[i].rms = rms;
        if (hz > 0.0f) {
            gState[i].singing = true;
            gState[i].hz = hz;
            gState[i].midi = 69.0f + 12.0f * std::log2(hz / 440.0f);
        } else {
            gState[i].singing = false;
            gState[i].hz = 0.0f;
            gState[i].midi = -1.0f;
        }
    }
}

void micSystemShutdown() {
    gSuspended.store(true, std::memory_order_release);
    gMicEnabled.store(false, std::memory_order_release);
    for (int i = 0; i < 2; ++i) {
        gMicHandle[i] = -1;
    }
}

MicSlotState micGetSlotState(int idx) {
    if (idx < 0 || idx > 1) return {};
    return gState[idx];
}
