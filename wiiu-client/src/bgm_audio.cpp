#include "bgm_audio.h"
#include "mic_pitch.h"
#include "net_client.h"
#include <sndcore2/core.h>
#include <sndcore2/voice.h>
#include <sndcore2/device.h>
#include <coreinit/memdefaultheap.h>
#include <coreinit/cache.h>
#include <coreinit/thread.h>
#include <coreinit/time.h>
#include <vorbis/vorbisfile.h>
#include <sys/socket.h>
#include <sys/select.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <fcntl.h>
#include <unistd.h>
#include <errno.h>
#include <cstdio>
#include <cmath>
#include <cstring>
#include <vector>
#include <atomic>

static AXVoice* gVoiceL = nullptr;
static AXVoice* gVoiceR = nullptr;
static AXVoice* gMicVoice = nullptr;
static AXVoice* gMicEchoVoice = nullptr;
static int gLastEchoMode = 0;
static bool gMicVoiceSynced = false;
static bool gLastMicVeOn = true;
static int gSyncedSlot = -1;
static int16_t* gDspOutL = nullptr;
static int16_t* gDspOutR = nullptr;

static constexpr uint32_t DSP_OUT_SAMPLES = 288;
static uint32_t gDspWriteIdx = 0;
static std::atomic<bool> gAxRunning{false};
static std::atomic<bool> gAxPaused{false};

static constexpr size_t MUS_RING_CAP = 48000 * 2;
static int16_t gMusRing[MUS_RING_CAP * 2] = {};
static std::atomic<size_t> gMusWrite{0};
static std::atomic<size_t> gMusRead{0};
static std::atomic<bool> gMusicPlaying{false};

static std::atomic<bool> gDecThreadRun{false};
static OSThread gDecThread;
static uint8_t* gDecStack = nullptr;
static constexpr size_t DEC_STACK_SIZE = 32 * 1024;

static std::vector<uint8_t> gOggBlob;
static std::atomic<bool> gNewOggReady{false};
static std::atomic<bool> gStopDecReq{false};
static std::atomic<bool> gDecoderBusy{false};
static std::atomic<int32_t> gSeekReqMs{-1};
void bgmSeekMusic(float sec) { int32_t ms = (sec < 0.0f) ? 0 : (int32_t)(sec * 1000.0f); gSeekReqMs.store(ms, std::memory_order_release); }

void bgmMixMicSamples(const int16_t*, size_t) {}

static std::atomic<int> gEchoMode{0};
static int32_t gEchoLp = 0;
void bgmCycleEcho() { int m = (gEchoMode.load() + 1) % 3; gEchoMode.store(m, std::memory_order_release); }
int bgmGetEchoMode() { return gEchoMode.load(std::memory_order_acquire); }

static constexpr uint32_t SE_MAX_LEN = 32000;
static int16_t* gSeTables[3] = { nullptr, nullptr, nullptr };
static std::atomic<int> gActiveSeType{0};
static std::atomic<uint32_t> gSeSamplePos{0};

void bgmPlaySe(const std::string& kind) {
    int t = (kind == "tamb") ? 2 : ((kind == "fanfare") ? 3 : 1);
    gSeSamplePos.store(0, std::memory_order_release);
    gActiveSeType.store(t, std::memory_order_release);
}

struct MemOggCursor { const uint8_t* data; size_t size; size_t pos; };
static size_t memOggRead(void* ptr, size_t size, size_t nmemb, void* ds) {
    MemOggCursor* c = (MemOggCursor*)ds;
    size_t req = size * nmemb;
    size_t rem = (c->pos < c->size) ? (c->size - c->pos) : 0;
    if (req > rem) req = rem;
    if (req > 0) { std::memcpy(ptr, c->data + c->pos, req); c->pos += req; }
    return req / size;
}
static int memOggSeek(void* ds, ogg_int64_t off, int whence) {
    MemOggCursor* c = (MemOggCursor*)ds;
    int64_t np = (whence == SEEK_SET) ? off : ((whence == SEEK_CUR) ? ((int64_t)c->pos + off) : ((int64_t)c->size + off));
    if (np < 0 || (size_t)np > c->size) return -1;
    c->pos = (size_t)np;
    return 0;
}
static long memOggTell(void* ds) { return (long)((MemOggCursor*)ds)->pos; }
static int decodeWorkerMain(int, void*) {
    while (gDecThreadRun.load(std::memory_order_acquire)) {
        if (!gNewOggReady.load(std::memory_order_acquire)) {
            OSSleepTicks(OSMillisecondsToTicks(10));
            continue;
        }
        gDecoderBusy.store(true, std::memory_order_release);
        gNewOggReady.store(false, std::memory_order_release);
        gStopDecReq.store(false, std::memory_order_release);
        gMusRead.store(gMusWrite.load());

        MemOggCursor cur = { gOggBlob.data(), gOggBlob.size(), 0 };
        ov_callbacks cb = { memOggRead, memOggSeek, nullptr, memOggTell };
        OggVorbis_File vf;
        if (ov_open_callbacks(&cur, &vf, nullptr, 0, cb) == 0) {
            vorbis_info* vi = ov_info(&vf, -1);
            int ch = vi ? vi->channels : 2;
            bool notified = false;
            int bs = 0;
            char pcmBuf[4096];

            while (gDecThreadRun.load(std::memory_order_acquire) && !gStopDecReq.load(std::memory_order_acquire)) {
                int32_t reqMs = gSeekReqMs.exchange(-1, std::memory_order_acq_rel);
                if (reqMs >= 0) {
                    double tot = ov_time_total(&vf, -1);
                    double target = (double)reqMs / 1000.0;
                    if (tot > 0.5 && target > tot - 0.5) target = tot - 0.5;
                    if (target < 0.0) target = 0.0;
                    gMusRead.store(gMusWrite.load(std::memory_order_acquire), std::memory_order_release);
                    ov_time_seek(&vf, target);
                }
                while (gDecThreadRun.load() && !gStopDecReq.load() && gAxPaused.load(std::memory_order_acquire) && gSeekReqMs.load(std::memory_order_acquire) < 0) {
                    OSSleepTicks(OSMillisecondsToTicks(20));
                }
                while (gDecThreadRun.load() && !gStopDecReq.load() && gSeekReqMs.load(std::memory_order_acquire) < 0 && (gMusWrite.load() - gMusRead.load() > MUS_RING_CAP - 2048)) {
                    OSSleepTicks(OSMillisecondsToTicks(5));
                }
                if (gStopDecReq.load()) break;
                if (gSeekReqMs.load(std::memory_order_acquire) >= 0) continue;

                long ret = ov_read(&vf, pcmBuf, sizeof(pcmBuf), 1, 2, 1, &bs);
                if (ret <= 0) break;

                int16_t* s = (int16_t*)pcmBuf;
                size_t frames = (size_t)ret / (sizeof(int16_t) * (size_t)ch);
                size_t w = gMusWrite.load(std::memory_order_relaxed);
                for (size_t f = 0; f < frames; ++f) {
                    int16_t l = (ch == 2) ? s[f * 2 + 0] : s[f];
                    int16_t r = (ch == 2) ? s[f * 2 + 1] : s[f];
                    size_t idx = (w % MUS_RING_CAP) * 2;
                    gMusRing[idx + 0] = l;
                    gMusRing[idx + 1] = r;
                    w++;
                }
                gMusWrite.store(w, std::memory_order_release);
                if (!notified && (w - gMusRead.load() >= 4800)) {
                    gMusicPlaying.store(true, std::memory_order_release);
                    netSendControl("{\"type\":\"AUDIO_STARTED\"}");
                    notified = true;
                }
            }
            ov_clear(&vf);
        }
        gDecoderBusy.store(false, std::memory_order_release);
    }
    return 0;
}

static void axMasterFrameCallback() {
    if (!gAxRunning.load(std::memory_order_acquire) || gAxPaused.load(std::memory_order_acquire) || !gDspOutL || !gDspOutR) return;

    bool micOn = micIsEnabled();
    int activeSlot = (micGetSlotState(1).connected) ? 1 : 0;
    uint32_t dmaLen = 0, wPos = 0;
    int16_t* dmaPtr = micGetDmaBuffer(activeSlot, &dmaLen, &wPos);

    if (gMicVoice && dmaPtr && dmaLen > 0) {
        if (!gMicVoiceSynced || gSyncedSlot != activeSlot) {
            if (micIsWarmedUp(activeSlot) && wPos >= 512) {
                AXVoiceVeData veM = { micOn ? (uint16_t)0x8000 : (uint16_t)0, 0 };
                AXVoiceDeviceMixData mixM[24] = {}; mixM[0].bus[0].volume = 0x8000; mixM[1].bus[0].volume = 0x8000;
                AXSetVoiceVe(gMicVoice, &veM);
                AXSetVoiceDeviceMix(gMicVoice, AX_DEVICE_TYPE_TV, 0, mixM);
                AXVoiceOffsets offM = { AX_VOICE_FORMAT_LPCM16, AX_VOICE_LOOP_ENABLED, 0, dmaLen - 1, (wPos + dmaLen - 320) % dmaLen, dmaPtr };
                AXSetVoiceOffsets(gMicVoice, &offM);
                AXSetVoiceSrcType(gMicVoice, AX_VOICE_SRC_TYPE_NONE);
                AXSetVoiceSrcRatio(gMicVoice, 1.0f);
                AXSetVoiceState(gMicVoice, AX_VOICE_STATE_PLAYING);
                if (gMicEchoVoice && dmaLen >= 8192) {
                    int em = gEchoMode.load(std::memory_order_relaxed);
                    uint16_t eVol = (micOn && em > 0) ? ((em == 2) ? 0x3800 : 0x1E00) : 0;
                    AXVoiceVeData veE = { eVol, 0 };
                    AXVoiceDeviceMixData mixE[24] = {}; mixE[0].bus[0].volume = 0x8000; mixE[1].bus[0].volume = 0x8000;
                    AXSetVoiceVe(gMicEchoVoice, &veE);
                    AXSetVoiceDeviceMix(gMicEchoVoice, AX_DEVICE_TYPE_TV, 0, mixE);
                    AXVoiceOffsets offE = { AX_VOICE_FORMAT_LPCM16, AX_VOICE_LOOP_ENABLED, 0, dmaLen - 1, (wPos + dmaLen - 4096) % dmaLen, dmaPtr };
                    AXSetVoiceOffsets(gMicEchoVoice, &offE);
                    AXSetVoiceSrcType(gMicEchoVoice, AX_VOICE_SRC_TYPE_NONE);
                    AXSetVoiceSrcRatio(gMicEchoVoice, 1.0f);
                    AXSetVoiceState(gMicEchoVoice, AX_VOICE_STATE_PLAYING);
                    gLastEchoMode = em;
                }
                gMicVoiceSynced = true;
                gLastMicVeOn = micOn;
                gSyncedSlot = activeSlot;
            }
        } else {
            int em = gEchoMode.load(std::memory_order_relaxed);
            if (gLastMicVeOn != micOn || gLastEchoMode != em) {
                AXVoiceVeData veM = { micOn ? (uint16_t)0x8000 : (uint16_t)0, 0 };
                AXSetVoiceVe(gMicVoice, &veM);
                if (gMicEchoVoice) {
                    uint16_t eVol = (micOn && em > 0) ? ((em == 2) ? 0x3800 : 0x1E00) : 0;
                    AXVoiceVeData veE = { eVol, 0 };
                    AXSetVoiceVe(gMicEchoVoice, &veE);
                }
                gLastMicVeOn = micOn;
                gLastEchoMode = em;
            }
        }
    }

    size_t mr = gMusRead.load(std::memory_order_relaxed);
    size_t mw = gMusWrite.load(std::memory_order_acquire);
    bool playMus = gMusicPlaying.load(std::memory_order_acquire);

    for (uint32_t i = 0; i < 96; ++i) {
        int32_t ml = 0, mrr = 0;
        if (playMus && mr < mw) {
            size_t idx = (mr % MUS_RING_CAP) * 2;
            ml = gMusRing[idx + 0];
            mrr = gMusRing[idx + 1];
            mr++;
        }
        int32_t seVal = 0;
        int seT = gActiveSeType.load(std::memory_order_relaxed);
        if (seT >= 1 && seT <= 3 && gSeTables[seT - 1]) {
            uint32_t sp = gSeSamplePos.fetch_add(1, std::memory_order_relaxed);
            if (sp < SE_MAX_LEN) seVal = gSeTables[seT - 1][sp];
            else gActiveSeType.store(0, std::memory_order_relaxed);
        }
        int32_t outL = ml + seVal;
        int32_t outR = mrr + seVal;
        if (outL > 32767) outL = 32767; else if (outL < -32768) outL = -32768;
        if (outR > 32767) outR = 32767; else if (outR < -32768) outR = -32768;
        gDspOutL[gDspWriteIdx] = (int16_t)outL;
        gDspOutR[gDspWriteIdx] = (int16_t)outR;
        gDspWriteIdx = (gDspWriteIdx + 1) % DSP_OUT_SAMPLES;
    }
    if (playMus) gMusRead.store(mr, std::memory_order_release);

    DCFlushRange(gDspOutL, DSP_OUT_SAMPLES * sizeof(int16_t));
    DCFlushRange(gDspOutR, DSP_OUT_SAMPLES * sizeof(int16_t));
}

void bgmSetPlayingSong(bool play) {
    gAxPaused.store(!play, std::memory_order_release);
}
void bgmSystemInit() {
    gDspWriteIdx = 0;
    gAxRunning.store(false, std::memory_order_release);
    gAxPaused.store(false, std::memory_order_release);
    gMusWrite.store(0, std::memory_order_release);
    gMusRead.store(0, std::memory_order_release);
    gMusicPlaying.store(false, std::memory_order_release);
    gNewOggReady.store(false, std::memory_order_release);
    gStopDecReq.store(false, std::memory_order_release);
    gDecoderBusy.store(false, std::memory_order_release);
    gMicVoiceSynced = false;
    gLastMicVeOn = true;
    gSyncedSlot = -1;

    AXInit();
    AXSetDeviceVolume(AX_DEVICE_TYPE_DRC, 0, 0);

    for (int s = 0; s < 3; ++s) {
        gSeTables[s] = (int16_t*)MEMAllocFromDefaultHeapEx(SE_MAX_LEN * sizeof(int16_t), 0x40);
        if (gSeTables[s]) {
            for (uint32_t i = 0; i < SE_MAX_LEN; ++i) {
                float t = (float)i / 32000.0f;
                float val = 0.0f;
                if (s == 0) {
                    uint32_t rnd = (i * 1103515245u + 12345u) >> 16;
                    float n = ((float)(rnd & 0x7FFF) / 16384.0f) - 1.0f;
                    val = n * std::fabs(std::sin(t * 28.0f)) * (1.0f - t) * 14000.0f;
                } else if (s == 1 && t < 0.45f) {
                    uint32_t rnd = (i * 1664525u + 1013904223u) >> 16;
                    float n = ((float)(rnd & 0x7FFF) / 16384.0f) - 1.0f;
                    val = n * std::exp(-t * 9.0f) * 16000.0f;
                } else if (s == 2) {
                    float freq = (t < 0.15f) ? 523.25f : ((t < 0.30f) ? 659.25f : ((t < 0.45f) ? 783.99f : 1046.50f));
                    float env = (t < 0.45f) ? 0.70f : std::exp(-(t - 0.45f) * 3.0f);
                    val = std::sin(6.283185f * freq * t) * env * 12000.0f;
                }
                gSeTables[s][i] = (int16_t)val;
            }
            DCFlushRange(gSeTables[s], SE_MAX_LEN * sizeof(int16_t));
        }
    }

    gDspOutL = (int16_t*)MEMAllocFromDefaultHeapEx(DSP_OUT_SAMPLES * sizeof(int16_t), 0x40);
    gDspOutR = (int16_t*)MEMAllocFromDefaultHeapEx(DSP_OUT_SAMPLES * sizeof(int16_t), 0x40);
    std::memset(gDspOutL, 0, DSP_OUT_SAMPLES * sizeof(int16_t));
    std::memset(gDspOutR, 0, DSP_OUT_SAMPLES * sizeof(int16_t));
    DCFlushRange(gDspOutL, DSP_OUT_SAMPLES * sizeof(int16_t));
    DCFlushRange(gDspOutR, DSP_OUT_SAMPLES * sizeof(int16_t));

    gVoiceL = AXAcquireVoiceEx(31, nullptr, nullptr);
    gVoiceR = AXAcquireVoiceEx(31, nullptr, nullptr);
    gMicVoice = AXAcquireVoiceEx(31, nullptr, nullptr);
    gMicEchoVoice = AXAcquireVoiceEx(31, nullptr, nullptr);

    AXVoiceVeData ve = { 0x8000, 0 };
    AXVoiceDeviceMixData mixL[24] = {}; mixL[0].bus[0].volume = 0x8000;
    AXVoiceDeviceMixData mixR[24] = {}; mixR[1].bus[0].volume = 0x8000;

    if (gVoiceL) {
        AXSetVoiceVe(gVoiceL, &ve);
        AXSetVoiceDeviceMix(gVoiceL, AX_DEVICE_TYPE_TV, 0, mixL);
        AXVoiceOffsets offL = { AX_VOICE_FORMAT_LPCM16, AX_VOICE_LOOP_ENABLED, 0, DSP_OUT_SAMPLES - 1, DSP_OUT_SAMPLES - 96, gDspOutL };
        AXSetVoiceOffsets(gVoiceL, &offL);
        AXSetVoiceSrcType(gVoiceL, AX_VOICE_SRC_TYPE_NONE);
        AXSetVoiceSrcRatio(gVoiceL, 1.0f);
    }
    if (gVoiceR) {
        AXSetVoiceVe(gVoiceR, &ve);
        AXSetVoiceDeviceMix(gVoiceR, AX_DEVICE_TYPE_TV, 0, mixR);
        AXVoiceOffsets offR = { AX_VOICE_FORMAT_LPCM16, AX_VOICE_LOOP_ENABLED, 0, DSP_OUT_SAMPLES - 1, DSP_OUT_SAMPLES - 96, gDspOutR };
        AXSetVoiceOffsets(gVoiceR, &offR);
        AXSetVoiceSrcType(gVoiceR, AX_VOICE_SRC_TYPE_NONE);
        AXSetVoiceSrcRatio(gVoiceR, 1.0f);
    }

    gAxRunning.store(true, std::memory_order_release);
    AXRegisterAppFrameCallback(axMasterFrameCallback);
    if (gVoiceL) AXSetVoiceState(gVoiceL, AX_VOICE_STATE_PLAYING);
    if (gVoiceR) AXSetVoiceState(gVoiceR, AX_VOICE_STATE_PLAYING);

    gDecStack = (uint8_t*)MEMAllocFromDefaultHeapEx(DEC_STACK_SIZE, 0x10);
    if (gDecStack) {
        gDecThreadRun.store(true, std::memory_order_release);
        if (OSCreateThread(&gDecThread, decodeWorkerMain, 0, nullptr, gDecStack + DEC_STACK_SIZE, DEC_STACK_SIZE, 16, OS_THREAD_ATTRIB_AFFINITY_ANY)) {
            OSResumeThread(&gDecThread);
        }
    }
}
static int gDlSock = -1;
static int gDlState = 0;
static std::string gCurTrackKey = "";
static std::string gHdrBuf;
static std::vector<uint8_t> gDlBuf;

static void resetDownload() {
    if (gDlSock >= 0) { close(gDlSock); gDlSock = -1; }
    gDlState = 0;
    gHdrBuf.clear();
    gDlBuf.clear();
}

void bgmUpdateStream(bool isPlaying, const std::string& ip, int port, const std::string& songId, int keyShift) {
    if (!isPlaying || songId.empty() || ip.empty()) {
        if (!gCurTrackKey.empty() || gDlState != 0) {
            gMusicPlaying.store(false, std::memory_order_release);
            gStopDecReq.store(true, std::memory_order_release);
            resetDownload();
            gCurTrackKey.clear();
        }
        return;
    }

    std::string tk = songId + "_" + std::to_string(keyShift);
    if (tk != gCurTrackKey) {
        gMusicPlaying.store(false, std::memory_order_release);
        gStopDecReq.store(true, std::memory_order_release);
        resetDownload();
        gCurTrackKey = tk;
    }

    if (gDlState == 0) {
        gDlSock = socket(AF_INET, SOCK_STREAM, 0);
        if (gDlSock < 0) return;
        fcntl(gDlSock, F_SETFL, fcntl(gDlSock, F_GETFL, 0) | O_NONBLOCK);
        sockaddr_in sa = {}; sa.sin_family = AF_INET; sa.sin_port = htons(port);
        inet_aton(ip.c_str(), &sa.sin_addr);
        connect(gDlSock, (sockaddr*)&sa, sizeof(sa));
        gDlState = 1;
    } else if (gDlState == 1) {
        fd_set wfds; FD_ZERO(&wfds); FD_SET(gDlSock, &wfds);
        struct timeval tv = { 0, 0 };
        if (select(gDlSock + 1, nullptr, &wfds, nullptr, &tv) > 0) {
            char req[256];
            std::snprintf(req, sizeof(req), "GET /api/wiiu/track.ogg?id=%s&key=%d HTTP/1.0\r\nHost: %s\r\nUser-Agent: Nintendo WiiU\r\nX-WiiU-Client: 1\r\nConnection: close\r\n\r\n", songId.c_str(), keyShift, ip.c_str());
            send(gDlSock, req, std::strlen(req), 0);
            gHdrBuf.clear();
            gDlBuf.clear();
            gDlBuf.reserve(2 * 1024 * 1024);
            gDlState = 2;
        }
    } else if (gDlState == 2) {
        char buf[2048];
        int n = recv(gDlSock, buf, sizeof(buf), 0);
        if (n > 0) {
            gHdrBuf.append(buf, n);
            size_t p = gHdrBuf.find("\r\n\r\n");
            if (p != std::string::npos) {
                std::string rem = gHdrBuf.substr(p + 4);
                if (!rem.empty()) gDlBuf.insert(gDlBuf.end(), rem.begin(), rem.end());
                gHdrBuf.clear();
                gDlState = 3;
            }
        } else if (n == 0 || (n < 0 && errno != EWOULDBLOCK && errno != EAGAIN)) {
            resetDownload();
        }
    } else if (gDlState == 3) {
        uint8_t chunk[16384];
        for (int k = 0; k < 16; ++k) {
            int n = recv(gDlSock, chunk, sizeof(chunk), 0);
            if (n > 0) {
                gDlBuf.insert(gDlBuf.end(), chunk, chunk + n);
            } else if (n == 0) {
                close(gDlSock); gDlSock = -1;
                if (gDlBuf.size() > 4096) {
                    gStopDecReq.store(true, std::memory_order_release);
                    while (gDecoderBusy.load(std::memory_order_acquire)) { OSSleepTicks(OSMillisecondsToTicks(2)); }
                    gOggBlob = std::move(gDlBuf);
                    gNewOggReady.store(true, std::memory_order_release);
                }
                gDlState = 4;
                break;
            } else if (errno != EWOULDBLOCK && errno != EAGAIN) {
                resetDownload();
                break;
            } else {
                break;
            }
        }
    }
}

void bgmSystemShutdown() {
    resetDownload();
    gMusicPlaying.store(false, std::memory_order_release);
    gStopDecReq.store(true, std::memory_order_release);
    gDecThreadRun.store(false, std::memory_order_release);
    OSSleepTicks(OSMillisecondsToTicks(15));

    gAxRunning.store(false, std::memory_order_release);
    AXDeregisterAppFrameCallback(axMasterFrameCallback);
    if (gVoiceL) { AXSetVoiceState(gVoiceL, AX_VOICE_STATE_STOPPED); AXFreeVoice(gVoiceL); gVoiceL = nullptr; }
    if (gVoiceR) { AXSetVoiceState(gVoiceR, AX_VOICE_STATE_STOPPED); AXFreeVoice(gVoiceR); gVoiceR = nullptr; }
    if (gMicVoice) { AXSetVoiceState(gMicVoice, AX_VOICE_STATE_STOPPED); AXFreeVoice(gMicVoice); gMicVoice = nullptr; }
    if (gMicEchoVoice) { AXSetVoiceState(gMicEchoVoice, AX_VOICE_STATE_STOPPED); AXFreeVoice(gMicEchoVoice); gMicEchoVoice = nullptr; }
    if (gDspOutL) { MEMFreeToDefaultHeap(gDspOutL); gDspOutL = nullptr; }
    if (gDspOutR) { MEMFreeToDefaultHeap(gDspOutR); gDspOutR = nullptr; }
    for (int s = 0; s < 3; ++s) if (gSeTables[s]) { MEMFreeToDefaultHeap(gSeTables[s]); gSeTables[s] = nullptr; }
}
