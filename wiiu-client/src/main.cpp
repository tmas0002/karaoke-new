#include <proc_ui/procui.h>
#include <coreinit/foreground.h>
#include <whb/gfx.h>
#include <gx2/surface.h>
#include <gx2/mem.h>
#include <coreinit/thread.h>
#include <proc_ui/procui.h>
#include <sndcore2/core.h>
#include <coreinit/memory.h>
#include <coreinit/memdefaultheap.h>
#include <vpad/input.h>
#include <SDL2/SDL.h>
#include <SDL2/SDL_ttf.h>
#include <cstdio>
#include <cstring>
#include <cmath>
#include <string>
#include <vector>
#include <algorithm>
#include <deque>
#include <unordered_map>
#include "mic_pitch.h"
#include "net_client.h"
#include "bgm_audio.h"

static TTF_Font *gFontLg = nullptr, *gFontMd = nullptr, *gFontSm = nullptr;
static int gTab = 0, gSelIdx = 0, gScrollTop = 0, gSynthMode = 0;
static bool gModalOpen = false, gMicTestOpen = false;
static SongItem gModalSong;
static ReserveOptions gOpt = { false, 0, "1P", true, "auto", true, "auto" };
static std::vector<SongItem> gFavorites, gHistory;
static std::string gToastMsg = "";
static uint32_t gToastUntil = 0;
static std::deque<float> gPitchTrail[2];
static const char* kSlotNames[2] = { "WIIU1", "WIIU2" };
static const char* kAllPlayers[] = { "WIIU1", "WIIU2", "1P", "2P", "3P", "4P", "5P", "MIC1", "MIC2" };
static std::unordered_map<std::string, SDL_Surface*> gTextCache;

struct Gx2LinearHolder { GX2Surface surf; SDL_Surface* sdl; SDL_Renderer* ren; };

static Gx2LinearHolder createLinearTarget(int w, int h) {
    Gx2LinearHolder out = {};
    out.surf.dim = GX2_SURFACE_DIM_TEXTURE_2D;
    out.surf.width = w; out.surf.height = h; out.surf.depth = 1; out.surf.mipLevels = 1;
    out.surf.format = GX2_SURFACE_FORMAT_UNORM_R8_G8_B8_A8;
    out.surf.aa = GX2_AA_MODE1X; out.surf.use = GX2_SURFACE_USE_TEXTURE;
    out.surf.tileMode = GX2_TILE_MODE_LINEAR_ALIGNED;
    GX2CalcSurfaceSizeAndAlignment(&out.surf);
    out.surf.image = MEMAllocFromDefaultHeapEx(out.surf.imageSize, out.surf.alignment);
    std::memset(out.surf.image, 0, out.surf.imageSize);
    out.sdl = SDL_CreateRGBSurfaceWithFormatFrom(out.surf.image, w, h, 32, out.surf.pitch * 4, SDL_PIXELFORMAT_RGBA8888);
    out.ren = SDL_CreateSoftwareRenderer(out.sdl);
    return out;
}

static void presentLinearToGX2(Gx2LinearHolder& src, GX2ColorBuffer* dst) {
    if (!src.surf.image || !dst) return;
    GX2Invalidate(GX2_INVALIDATE_MODE_CPU_TEXTURE, src.surf.image, src.surf.imageSize);
    GX2CopySurface(&src.surf, 0, 0, &dst->surface, 0, 0);
}

static bool gAppRunning = true;
static bool gInForeground = false;

static uint32_t procAcquireCb(void*) {
    gInForeground = true;
    return 0;
}

static uint32_t procReleaseCb(void*) {
    gInForeground = false;
    ProcUIDrawDoneRelease();
    return 0;
}

static uint32_t procSaveCb(void*) {
    OSSavesDone_ReadyToRelease();
    return 0;
}

static uint32_t procExitCb(void*) {
    gAppRunning = false;
    return 0;
}

static const char* midiToNote(float midi) {
    static const char* notes[12] = { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" };
    if (midi <= 0.0f) return "--";
    int m = (int)std::round(midi);
    return notes[((m % 12) + 12) % 12];
}

static uint32_t gFrameCounter = 0;

static void drawText(SDL_Renderer* ren, TTF_Font* font, const std::string& txt, int x, int y, SDL_Color col, bool center = false, int maxW = 0) {
    if (!font || txt.empty()) return;
    char keyBuf[64];
    std::snprintf(keyBuf, sizeof(keyBuf), "%p_%02x%02x%02x_", (void*)font, col.r, col.g, col.b);
    std::string key = std::string(keyBuf) + txt;
    SDL_Surface* surf = nullptr;
    auto it = gTextCache.find(key);
    if (it != gTextCache.end()) {
        surf = it->second;
    } else {
        if (gTextCache.size() > 240) {
            for (auto& kv : gTextCache) if (kv.second) SDL_FreeSurface(kv.second);
            gTextCache.clear();
        }
        surf = TTF_RenderUTF8_Blended(font, txt.c_str(), col);
        if (!surf) return;
        gTextCache[key] = surf;
    }
    int w = surf->w, h = surf->h;
    if (maxW > 0 && w > maxW) w = maxW;
    SDL_Texture* tex = SDL_CreateTextureFromSurface(ren, surf);
    if (tex) {
        SDL_Rect srcR = { 0, 0, w, h };
        SDL_Rect dstR = { center ? (x - w / 2) : x, y, w, h };
        SDL_RenderCopy(ren, tex, &srcR, &dstR);
        SDL_DestroyTexture(tex);
    }
}

static void fillBox(SDL_Renderer* ren, int x, int y, int w, int h, SDL_Color c) {
    SDL_SetRenderDrawColor(ren, c.r, c.g, c.b, c.a);
    SDL_Rect r = { x, y, w, h };
    SDL_RenderFillRect(ren, &r);
}

static void drawBoxOutline(SDL_Renderer* ren, int x, int y, int w, int h, SDL_Color c) {
    SDL_SetRenderDrawColor(ren, c.r, c.g, c.b, c.a);
    SDL_Rect r = { x, y, w, h };
    SDL_RenderDrawRect(ren, &r);
}

static void renderTvScreen(SDL_Renderer* ren, const TvLiveState& st, const std::vector<SongItem>& songs) {
    // 本物 tv.js 準拠のディープインディゴ背景 (#0f172a -> #1e1b4b -> #09090b)
    fillBox(ren, 0, 0, 1280, 720, { 15, 23, 42, 255 });
    fillBox(ren, 40, 24, 1200, 672, { 22, 27, 58, 255 });

    // === 1. 左サイドバー (OASYS ロゴプレート + 機能ステータス + スマホQRコード) ===
    fillBox(ren, 52, 34, 152, 652, { 15, 23, 42, 240 });
    drawBoxOutline(ren, 52, 34, 152, 652, { 51, 65, 85, 255 });

    // 白地・青文字の OASYS KARAOKE PRO ロゴプレート
    fillBox(ren, 62, 44, 132, 66, { 241, 245, 249, 255 });
    drawBoxOutline(ren, 62, 44, 132, 66, { 148, 163, 184, 255 });
    drawText(ren, gFontMd, "OASYS", 128, 50, { 37, 99, 235, 255 }, true);
    drawText(ren, gFontSm, "KARAOKE PRO", 128, 82, { 71, 85, 105, 255 }, true);

    // 4つのステータスカード（本物 tv.js 左サイドボタン再現）
    struct SideCard { std::string t1; std::string t2; SDL_Color bd; };
    std::vector<SideCard> sCards = {
        { "サーバー接続", st.connected ? "● オンライン" : "○ 検索中", st.connected ? SDL_Color{ 56, 189, 248, 255 } : SDL_Color{ 251, 191, 36, 255 } },
        { "マイク連携", "ラズパイ/WiiU", { 253, 224, 71, 255 } },
        { "精密採点AI", "稼働中: ON", { 251, 146, 60, 255 } },
        { "待機BGM", st.isPlaying ? "演奏中ミュート" : "再生中", { 244, 114, 182, 255 } }
    };
    for (int i = 0; i < 4; ++i) {
        int cy = 122 + i * 86;
        fillBox(ren, 62, cy, 132, 76, { 23, 37, 84, 255 });
        drawBoxOutline(ren, 62, cy, 132, 76, sCards[i].bd);
        drawText(ren, gFontSm, sCards[i].t1, 128, cy + 12, { 255, 255, 255, 255 }, true);
        drawText(ren, gFontSm, sCards[i].t2, 128, cy + 42, sCards[i].bd, true);
    }

    // 左下：ワンタイムQRコード
    if (st.qrSize > 10 && (int)st.qrBits.size() >= st.qrSize * st.qrSize) {
        int cell = 108 / st.qrSize;
        if (cell < 3) cell = 3;
        int qrPx = cell * st.qrSize;
        int qx = 128 - qrPx / 2, qy = 482;
        fillBox(ren, qx - 6, qy - 6, qrPx + 12, qrPx + 12, { 255, 255, 255, 255 });
        for (int r = 0; r < st.qrSize; ++r) {
            for (int c = 0; c < st.qrSize; ++c) {
                if (st.qrBits[r * st.qrSize + c] == '1') fillBox(ren, qx + c * cell, qy + r * cell, cell, cell, { 9, 9, 11, 255 });
            }
        }
        drawText(ren, gFontSm, "スマホQR入室", 128, qy + qrPx + 10, { 125, 211, 252, 255 }, true);
    }

    // === 2. 中央メインカラオケモニター (ディープブルー放射ステージ + 水色枠 #60a5fa) ===
    fillBox(ren, 214, 34, 836, 652, { 23, 47, 115, 255 });
    fillBox(ren, 234, 54, 796, 612, { 29, 64, 155, 255 });
    drawBoxOutline(ren, 214, 34, 836, 652, { 96, 165, 250, 255 });

    // 浮遊パーティクル光演出（60fpsアニメーション）
    static float pPhase = 0.0f; pPhase += 0.025f;
    for (int p = 0; p < 18; ++p) {
        int px = 240 + ((p * 97 + (int)(pPhase * (14 + (p % 5) * 4))) % 780);
        int py = 580 - ((p * 61 + (int)(pPhase * (22 + (p % 4) * 6))) % 510);
        fillBox(ren, px, py, 4 + (p % 3) * 2, 4 + (p % 3) * 2, { 125, 211, 252, 95 });
    }

    // 左上：楽曲情報ボックス (infoBox)
    fillBox(ren, 228, 48, 340, 178, { 15, 23, 42, 225 });
    drawBoxOutline(ren, 228, 48, 340, 178, { 56, 189, 248, 255 });
    fillBox(ren, 242, 58, 86, 26, st.isPlaying ? SDL_Color{ 22, 163, 74, 255 } : SDL_Color{ 239, 68, 68, 255 });
    drawText(ren, gFontSm, st.isPlaying ? "演奏中" : "待機中", 285, 60, { 255, 255, 255, 255 }, true);
    char tStr[64]; std::snprintf(tStr, sizeof(tStr), "%02d:%02d / %02d:%02d", (int)st.curSec / 60, (int)st.curSec % 60, (int)st.durSec / 60, (int)st.durSec % 60);
    drawText(ren, gFontSm, tStr, 445, 60, { 253, 224, 71, 255 });
    drawText(ren, gFontMd, st.nowTitle, 242, 92, { 255, 255, 255, 255 }, false, 312);
    drawText(ren, gFontSm, st.nowArtist.empty() ? "---" : st.nowArtist, 242, 126, { 203, 213, 225, 255 }, false, 312);
    drawText(ren, gFontSm, "解析エンジン: 稼働中", 242, 160, { 56, 189, 248, 255 });
    drawText(ren, gFontSm, "次の予約: " + (st.nextTitle.empty() ? "なし" : st.nextTitle), 242, 188, { 226, 232, 240, 255 }, false, 312);

    // 右上：大型 ★ 精密採点AI パネル (aiPanel - ゴールド枠 #f59e0b)
    fillBox(ren, 580, 48, 456, 178, { 15, 23, 42, 238 });
    drawBoxOutline(ren, 580, 48, 456, 178, { 245, 158, 11, 255 });
    drawText(ren, gFontMd, "★ 精密採点AI", 594, 56, { 253, 224, 71, 255 });
    char keyBuf[48]; std::snprintf(keyBuf, sizeof(keyBuf), st.keyShift == 0 ? "原曲キー" : "キー %+d", st.keyShift);
    fillBox(ren, 928, 55, 96, 28, { 24, 24, 27, 255 });
    drawBoxOutline(ren, 928, 55, 96, 28, { 253, 224, 71, 255 });
    drawText(ren, gFontSm, keyBuf, 976, 58, { 253, 224, 71, 255 }, true);

    // 上段4カード：MIC 1, MIC 2, WIIU 1, WIIU 2
    const char* topNames[4] = { "MIC 1", "MIC 2", "WIIU 1", "WIIU 2" };
    SDL_Color topCols[4] = { { 245, 158, 11, 255 }, { 6, 182, 212, 255 }, { 163, 230, 53, 255 }, { 251, 146, 60, 255 } };
    for (int i = 0; i < 4; ++i) {
        int bx = 592 + i * 109, by = 92;
        bool on = false; float rms = 0.0f, midi = -1.0f;
        if (i < 2) { RemoteMicSlot rm = netGetRemoteMic(i); on = rm.active; rms = rm.rms; midi = rm.midi; }
        else { MicSlotState ms = micGetSlotState(i - 2); on = ms.singing; rms = ms.rms; midi = ms.midi; }
        fillBox(ren, bx, by, 103, 58, { 41, 37, 36, 255 });
        drawBoxOutline(ren, bx, by, 103, 58, on ? topCols[i] : SDL_Color{ 120, 113, 108, 255 });
        drawText(ren, gFontSm, topNames[i], bx + 51, by + 3, { 226, 232, 240, 255 }, true);
        drawText(ren, gFontSm, on ? midiToNote(midi) : "OFF", bx + 51, by + 23, on ? topCols[i] : SDL_Color{ 148, 163, 184, 255 }, true);
        int bw = std::min(91, (int)(rms * 450.0f));
        fillBox(ren, bx + 6, by + 46, 91, 6, { 9, 9, 11, 255 });
        fillBox(ren, bx + 6, by + 46, bw, 6, topCols[i]);
    }

    // 下段5カード：1P, 2P, 3P, 4P, 5P (ラズパイリモコンマイク)
    const char* pNames[5] = { "1P", "2P", "3P", "4P", "5P" };
    SDL_Color pCols[5] = { { 59, 130, 246, 255 }, { 244, 63, 94, 255 }, { 34, 197, 94, 255 }, { 234, 179, 8, 255 }, { 168, 85, 247, 255 } };
    for (int i = 0; i < 5; ++i) {
        int bx = 592 + i * 87, by = 156;
        RemoteMicSlot rm = netGetRemoteMic(i + 2);
        fillBox(ren, bx, by, 82, 62, { 30, 41, 59, 255 });
        drawBoxOutline(ren, bx, by, 82, 62, rm.active ? pCols[i] : SDL_Color{ 71, 85, 105, 255 });
        drawText(ren, gFontSm, pNames[i], bx + 41, by + 2, { 226, 232, 240, 255 }, true);
        drawText(ren, gFontSm, rm.active ? midiToNote(rm.midi) : "OFF", bx + 41, by + 20, rm.active ? pCols[i] : SDL_Color{ 148, 163, 184, 255 }, true);
        char scS[24]; std::snprintf(scS, sizeof(scS), (st.isPlaying && st.liveScore > 0.0f && i == 0) ? "%.1f" : "--.--", st.liveScore);
        drawText(ren, gFontSm, scS, bx + 41, by + 40, { 253, 224, 71, 255 }, true);
    }

    // 中段：音程ガイドバー＆リアルタイム音程軌跡パネル
    fillBox(ren, 228, 238, 808, 148, { 12, 17, 29, 225 });
    drawBoxOutline(ren, 228, 238, 808, 148, { 56, 189, 248, 255 });
    for (int g = 1; g <= 4; ++g) fillBox(ren, 230, 238 + g * 29, 804, 1, { 30, 41, 59, 255 });
    if (st.isPlaying) {
        // 本物の/tv風のガイドメロディバー（右から左へ流れる音程ガイド）
        int scrollPx = (int)(st.curSec * 140.0f);
        for (int b = 0; b < 14; ++b) {
            int bx = 240 + ((b * 95 - (scrollPx % 95) + 780) % 780);
            int noteStep = ((b * 7 + (int)(st.curSec * 0.5f)) % 5);
            int by = 262 + noteStep * 22;
            fillBox(ren, bx, by, 68, 12, { 253, 224, 71, 180 });
            drawBoxOutline(ren, bx, by, 68, 12, { 255, 255, 255, 220 });
        }
    }
    float prog = (st.durSec > 1.0f) ? (st.curSec / st.durSec) : 0.0f;
    if (prog < 0.0f) prog = 0.0f; if (prog > 1.0f) prog = 1.0f;
    fillBox(ren, 228, 382, 808, 6, { 30, 41, 59, 255 });
    fillBox(ren, 228, 382, (int)(808 * prog), 6, { 56, 189, 248, 255 });

    for (int i = 0; i < 2; ++i) {
        SDL_Color ac = (i == 0) ? SDL_Color{ 56, 189, 248, 255 } : SDL_Color{ 251, 146, 60, 255 };
        int tx = 242;
        for (float m : gPitchTrail[i]) {
            if (m > 30.0f) {
                int py = 372 - (int)((m - 45.0f) * 3.5f);
                if (py < 244) py = 244; if (py > 374) py = 374;
                fillBox(ren, tx, py - 4, 9, 8, ac);
            }
            tx += 9;
        }
    }

    // 下段：大型デュエット対応 2段歌詞ステージ (M:/F: 2行同時ワイプ色塗り + 自動横幅フィット)
    fillBox(ren, 228, 398, 808, 272, { 15, 23, 42, 220 });
    drawBoxOutline(ren, 228, 398, 808, 272, { 59, 130, 246, 255 });

    std::string rawCur = st.curLyric.empty() ? "♪ 演奏中..." : st.curLyric;
    for (size_t p = 0; (p = rawCur.find("|||", p)) != std::string::npos; ) { rawCur.replace(p, 3, "\n"); p += 1; }
    for (size_t p = 0; (p = rawCur.find("\\n", p)) != std::string::npos; ) { rawCur.replace(p, 2, "\n"); p += 1; }
    if (rawCur.find('\n') == std::string::npos) {
        const char* duetMarkers[] = { " F:", " Ｆ:", "/F:", "／F:", "　F:", "　Ｆ:", " M:", " Ｍ:", "/M:", "／M:", "　M:", "　Ｍ:" };
        for (const char* mk : duetMarkers) {
            size_t pos = rawCur.find(mk);
            if (pos != std::string::npos && pos > 1) {
                size_t tagPos = rawCur.find_first_of("MFＭＦ", pos);
                if (tagPos != std::string::npos) {
                    rawCur = rawCur.substr(0, pos) + "\n" + rawCur.substr(tagPos);
                    break;
                }
            }
        }
    }
    std::vector<std::string> lLines;
    {
        size_t start = 0;
        while (true) {
            size_t nl = rawCur.find('\n', start);
            std::string seg = (nl == std::string::npos) ? rawCur.substr(start) : rawCur.substr(start, nl - start);
            while (!seg.empty() && (seg.back() == '\r' || seg.back() == ' ' || seg.back() == '/')) seg.pop_back();
            if (seg.size() >= 3 && seg.compare(seg.size() - 3, 3, "／") == 0) seg.erase(seg.size() - 3);
            while (!seg.empty() && seg.back() == ' ') seg.pop_back();
            if (!seg.empty()) lLines.push_back(seg);
            if (nl == std::string::npos || lLines.size() >= 2) break;
            start = nl + 1;
        }
        if (lLines.empty()) lLines.push_back("♪ 演奏中...");
    }

    float ratio = 0.0f;
    bool canWipe = (st.isPlaying && !st.curLyric.empty() && st.curLyric != "♪ GamePadから選曲してください");
    if (canWipe) {
        float span = std::max(1.2f, st.lyricLineEndSec - st.lyricLineStartSec);
        ratio = (st.curSec - st.lyricLineStartSec) / span;
        if (ratio < 0.0f) ratio = 0.0f; if (ratio > 1.0f) ratio = 1.0f;
    }

    bool isDuet = (lLines.size() >= 2);
    for (size_t li = 0; li < lLines.size(); ++li) {
        int boxY = isDuet ? (414 + (int)li * 74) : 454;
        int boxH = isDuet ? 64 : 76;
        fillBox(ren, 252, boxY, 760, boxH, { 30, 41, 59, 215 });

        const std::string& lt = lLines[li];
        SDL_Color wipeCol = { 253, 224, 71, 255 };
        if (lt.rfind("M:", 0) == 0 || lt.rfind("Ｍ:", 0) == 0) wipeCol = { 56, 189, 248, 255 };
        else if (lt.rfind("F:", 0) == 0 || lt.rfind("Ｆ:", 0) == 0) wipeCol = { 244, 114, 182, 255 };

        TTF_Font* useFont = isDuet ? gFontMd : gFontLg;
        if (useFont) {
            int tw = 0, th = 0;
            TTF_SizeUTF8(useFont, lt.c_str(), &tw, &th);
            int maxLineW = 732;
            int drawW = (tw > maxLineW) ? maxLineW : tw;
            int drawX = 632 - drawW / 2;
            int drawY = boxY + (boxH - th) / 2;

            SDL_Surface* sBase = TTF_RenderUTF8_Blended(useFont, lt.c_str(), { 255, 255, 255, 255 });
            if (sBase) {
                SDL_Texture* tBase = SDL_CreateTextureFromSurface(ren, sBase);
                if (tBase) {
                    SDL_Rect dst = { drawX, drawY, drawW, th };
                    SDL_RenderCopy(ren, tBase, nullptr, &dst);
                    SDL_DestroyTexture(tBase);
                }
                SDL_FreeSurface(sBase);
            }
            if (canWipe && drawW > 0) {
                SDL_Surface* sWipe = TTF_RenderUTF8_Blended(useFont, lt.c_str(), wipeCol);
                if (sWipe) {
                    SDL_Texture* tWipe = SDL_CreateTextureFromSurface(ren, sWipe);
                    if (tWipe) {
                        SDL_Rect clip = { drawX, boxY, (int)((float)drawW * ratio), boxH };
                        SDL_RenderSetClipRect(ren, &clip);
                        SDL_Rect dst = { drawX, drawY, drawW, th };
                        SDL_RenderCopy(ren, tWipe, nullptr, &dst);
                        SDL_RenderSetClipRect(ren, nullptr);
                        SDL_DestroyTexture(tWipe);
                    }
                    SDL_FreeSurface(sWipe);
                }
            }
        }
    }

    std::string nextDisp = st.nextLyric;
    for (size_t p = 0; (p = nextDisp.find("|||", p)) != std::string::npos; ) { nextDisp.replace(p, 3, " / "); p += 3; }
    for (size_t p = 0; (p = nextDisp.find('\n', p)) != std::string::npos; ) { nextDisp.replace(p, 1, " / "); p += 3; }
    if (gFontMd && !nextDisp.empty()) {
        int ntw = 0, nth = 0;
        TTF_SizeUTF8(gFontMd, nextDisp.c_str(), &ntw, &nth);
        int ndw = (ntw > 732) ? 732 : ntw;
        SDL_Surface* sNext = TTF_RenderUTF8_Blended(gFontMd, nextDisp.c_str(), { 148, 163, 184, 255 });
        if (sNext) {
            SDL_Texture* tNext = SDL_CreateTextureFromSurface(ren, sNext);
            if (tNext) {
                SDL_Rect dst = { 632 - ndw / 2, 578, ndw, nth };
                SDL_RenderCopy(ren, tNext, nullptr, &dst);
                SDL_DestroyTexture(tNext);
            }
            SDL_FreeSurface(sNext);
        }
    }

    // === 3. 右サイドバー (予約キュー＆ライブラリ一覧) ===
    fillBox(ren, 1060, 34, 168, 652, { 15, 23, 42, 240 });
    drawBoxOutline(ren, 1060, 34, 168, 652, { 51, 65, 85, 255 });
    drawText(ren, gFontSm, "■ 予約キュー", 1144, 46, { 253, 224, 71, 255 }, true);
    fillBox(ren, 1068, 74, 152, 54, { 30, 58, 138, 255 });
    drawText(ren, gFontSm, st.nextTitle.empty() ? "次の予約なし" : st.nextTitle, 1144, 92, { 255, 255, 255, 255 }, true, 140);

    drawText(ren, gFontSm, "■ 登録曲一覧", 1144, 144, { 56, 189, 248, 255 }, true);
    for (int r = 0; r < 8 && r < (int)songs.size(); ++r) {
        int ry = 174 + r * 62;
        fillBox(ren, 1068, ry, 152, 56, { 30, 41, 59, 255 });
        drawText(ren, gFontSm, songs[r].title, 1074, ry + 6, { 241, 245, 249, 255 }, false, 140);
        drawText(ren, gFontSm, songs[r].artist, 1074, ry + 30, { 148, 163, 184, 255 }, false, 140);
    }

    // === 4. 4桁暗証番号（PINコード）大型ポップアップ ===
    if (!st.joinPin.empty()) {
        fillBox(ren, 360, 200, 560, 260, { 15, 23, 42, 252 });
drawBoxOutline(ren, 360, 200, 560, 260, st.joinPinIsAdmin ? SDL_Color{ 239, 68, 68, 255 } : SDL_Color{ 253, 224, 71, 255 });
drawText(ren, gFontMd, st.joinPinIsAdmin ? "【管理画面 認証PINコード】" : "【スマホ入室 4桁PINコード】", 640, 224, { 253, 224, 71, 255 }, true);
drawText(ren, gFontLg, "PIN :  " + st.joinPin, 640, 290, { 74, 222, 128, 255 }, true);
drawText(ren, gFontSm, "端末の画面にこの4桁の番号を入力してください（60秒有効）", 640, 385, { 203, 213, 225, 255 }, true);
}
// === 5. 精密採点DX 結果発表オーバーレイ ===
    if (st.showResult) {
        fillBox(ren, 330, 175, 620, 340, { 15, 23, 42, 252 });
        drawBoxOutline(ren, 330, 175, 620, 340, { 56, 189, 248, 255 });
        drawText(ren, gFontMd, "★ OASYS 精密採点DX 結果発表 ★", 640, 196, { 253, 224, 71, 255 }, true);
        drawText(ren, gFontSm, st.resultTitle + "  [" + st.resultPlayer + "]", 640, 240, { 255, 255, 255, 255 }, true, 580);
        char scBuf[64]; std::snprintf(scBuf, sizeof(scBuf), "総合得点 :  %.3f 点", st.resultScore);
        drawText(ren, gFontLg, scBuf, 640, 305, { 74, 222, 128, 255 }, true);
        const char* rankStr = (st.resultScore >= 95.0f) ? "ランク: SS（プロ級！）" : ((st.resultScore >= 90.0f) ? "ランク: S（素晴らしい！）" : "ランク: A（ナイス歌唱！）");
        drawText(ren, gFontMd, rankStr, 640, 395, { 125, 211, 252, 255 }, true);
    }
}

static void showToast(const std::string& m) { gToastMsg = m; gToastUntil = SDL_GetTicks() + 1800; }
static bool isFavSong(const std::string& id) {
    for (const auto& f : gFavorites) { if (f.id == id) return true; }
    return false;
}
static void toggleFavSong(const SongItem& s) {
    for (size_t i = 0; i < gFavorites.size(); ++i) {
        if (gFavorites[i].id == s.id) { gFavorites.erase(gFavorites.begin() + i); showToast("☆ お気に入り解除"); return; }
    }
    gFavorites.insert(gFavorites.begin(), s);
    showToast("★ お気に入りに追加！");
}
static void addHistorySong(const SongItem& s) {
    gHistory.erase(std::remove_if(gHistory.begin(), gHistory.end(), [&](const SongItem& x){ return x.id == s.id; }), gHistory.end());
    gHistory.insert(gHistory.begin(), s);
    if (gHistory.size() > 50) gHistory.resize(50);
}

static void renderPadScreen(SDL_Renderer* ren, const TvLiveState& st, const std::vector<SongItem>& songs, const std::vector<PlaylistItem>& pls, const std::vector<RankEntry>& rks) {
    fillBox(ren, 0, 0, 854, 480, { 15, 23, 42, 255 });
    static const char* tabLabels[5] = { "[全曲]", "[プレイリスト]", "[★気に入り]", "[履歴]", "[順位TOP]" };
    for (int t = 0; t < 5; ++t) {
        int tx = 10 + t * 168; bool act = (gTab == t);
        fillBox(ren, tx, 6, 162, 38, act ? SDL_Color{ 2, 132, 199, 255 } : SDL_Color{ 30, 41, 59, 255 });
        drawBoxOutline(ren, tx, 6, 162, 38, act ? SDL_Color{ 125, 211, 252, 255 } : SDL_Color{ 71, 85, 105, 255 });
        drawText(ren, gFontSm, tabLabels[t], tx + 81, 14, { 255, 255, 255, 255 }, true);
    }

    int listY = 50, rowH = 38, maxRows = 8, totalItems = 0;
    if (gTab == 1) {
        totalItems = (int)pls.size();
        for (int r = 0; r < maxRows && gScrollTop + r < totalItems; ++r) {
            int idx = gScrollTop + r, y = listY + r * rowH;
            fillBox(ren, 12, y, 816, rowH - 3, (idx == gSelIdx) ? SDL_Color{ 3, 105, 161, 255 } : SDL_Color{ 30, 41, 59, 255 });
            drawText(ren, gFontSm, "■ " + pls[idx].name + "（タップで曲一覧を開く）", 22, y + 7, { 255, 255, 255, 255 }, false, 790);
        }
    } else if (gTab == 4) {
        totalItems = (int)rks.size();
        for (int r = 0; r < maxRows && gScrollTop + r < totalItems; ++r) {
            int idx = gScrollTop + r, y = listY + r * rowH;
            fillBox(ren, 12, y, 816, rowH - 3, { 30, 41, 59, 255 });
            char rb[160]; std::snprintf(rb, sizeof(rb), "#%d  %.3f点  [%s]  %s", idx + 1, rks[idx].score, rks[idx].player.c_str(), rks[idx].title.c_str());
            drawText(ren, gFontSm, rb, 22, y + 7, { 253, 224, 71, 255 }, false, 790);
        }
    } else {
        const auto& curList = (gTab == 2) ? gFavorites : ((gTab == 3) ? gHistory : songs);
        totalItems = (int)curList.size();
        for (int r = 0; r < maxRows && gScrollTop + r < totalItems; ++r) {
            int idx = gScrollTop + r, y = listY + r * rowH; bool sel = (idx == gSelIdx);
            fillBox(ren, 12, y, 816, rowH - 3, sel ? SDL_Color{ 3, 105, 161, 255 } : SDL_Color{ 30, 41, 59, 255 });
            drawText(ren, gFontSm, (sel ? "▶ " : "   ") + curList[idx].title, 20, y + 7, { 255, 255, 255, 255 }, false, 490);
            drawText(ren, gFontSm, curList[idx].artist, 520, y + 7, { 203, 213, 225, 255 }, false, 290);
        }
    }

    fillBox(ren, 834, listY, 8, maxRows * rowH - 3, { 30, 41, 59, 255 });
    if (totalItems > maxRows) {
        int barH = std::max(24, (maxRows * rowH * maxRows) / totalItems);
        int barY = listY + ((maxRows * rowH - barH) * gScrollTop) / (totalItems - maxRows);
        fillBox(ren, 834, barY, 8, barH, { 56, 189, 248, 255 });
    }

    static const char* synthLabels[3] = { "解析: 自動", "解析: 通常", "解析: ボカロ" };
    struct DockBtn { int x, y, w, h; SDL_Color c; std::string t; };
    std::vector<DockBtn> dBtns = {
        { 12, 362, 200, 48, { 2, 132, 199, 255 }, "詳細・予約 (A)" },
        { 220, 362, 200, 48, { 124, 58, 237, 255 }, synthLabels[gSynthMode] },
        { 428, 362, 200, 48, { 13, 148, 136, 255 }, "マイクテスト" },
        { 636, 362, 206, 48, { 220, 38, 38, 255 }, "次曲スキップ (+)" },
        { 12, 418, 155, 48, { 147, 51, 234, 255 }, "拍手SE (ZL)" },
        { 174, 418, 165, 48, { 219, 39, 119, 255 }, "タンバリン (ZR)" },
        { 346, 418, 175, 48, { 202, 138, 4, 255 }, "ファンファーレSE" },
        { 528, 418, 155, 48, (bgmGetEchoMode() > 0) ? SDL_Color{ 14, 165, 233, 255 } : SDL_Color{ 71, 85, 105, 255 }, (bgmGetEchoMode() == 2) ? "エコー: 強" : ((bgmGetEchoMode() == 1) ? "エコー: 弱" : "エコー: OFF") },
        { 690, 418, 152, 48, micIsEnabled() ? SDL_Color{ 22, 163, 74, 255 } : SDL_Color{ 127, 29, 29, 255 }, micIsEnabled() ? "マイク: ON" : "マイク: OFF" }
    };
    for (const auto& b : dBtns) {
        fillBox(ren, b.x, b.y, b.w, b.h, b.c);
        drawBoxOutline(ren, b.x, b.y, b.w, b.h, { 255, 255, 255, 160 });
        drawText(ren, gFontSm, b.t, b.x + b.w / 2, b.y + 13, { 255, 255, 255, 255 }, true);
    }

    if (gModalOpen) {
        fillBox(ren, 40, 28, 774, 424, { 15, 23, 42, 250 });
        drawBoxOutline(ren, 40, 28, 774, 424, { 56, 189, 248, 255 });
        drawText(ren, gFontMd, "♪ " + gModalSong.title, 62, 42, { 253, 224, 71, 255 }, false, 640);
        drawText(ren, gFontSm, gModalSong.artist, 64, 74, { 148, 163, 184, 255 }, false, 640);
        fillBox(ren, 730, 40, 66, 38, { 127, 29, 29, 255 });
        drawText(ren, gFontSm, "×", 763, 48, { 255, 255, 255, 255 }, true);
        drawText(ren, gFontSm, "担当マイク枠: [" + gOpt.player + "]", 64, 114, { 255, 255, 255, 255 });
        fillBox(ren, 460, 108, 330, 34, { 30, 58, 138, 255 });
        drawText(ren, gFontSm, "枠切替: " + gOpt.player, 625, 114, { 125, 211, 252, 255 }, true);
        drawText(ren, gFontSm, std::string("精密採点: ") + (gOpt.scoring ? "ON" : "OFF"), 64, 158, { 255, 255, 255, 255 });
        fillBox(ren, 260, 152, 160, 34, gOpt.scoring ? SDL_Color{ 22, 163, 74, 255 } : SDL_Color{ 71, 85, 105, 255 });
        drawText(ren, gFontSm, gOpt.scoring ? "採点 ON" : "採点 OFF", 340, 158, { 255, 255, 255, 255 }, true);
        drawText(ren, gFontSm, std::string("音程バー: ") + (gOpt.pitchBar ? "表示" : "非表示"), 450, 158, { 255, 255, 255, 255 });
        fillBox(ren, 630, 152, 160, 34, gOpt.pitchBar ? SDL_Color{ 2, 132, 199, 255 } : SDL_Color{ 71, 85, 105, 255 });
        drawText(ren, gFontSm, gOpt.pitchBar ? "バー ON" : "バー OFF", 710, 158, { 255, 255, 255, 255 }, true);
        char kb[64]; std::snprintf(kb, sizeof(kb), "キー設定: %+d", gOpt.keyShift);
        drawText(ren, gFontSm, kb, 64, 204, { 255, 255, 255, 255 });
        fillBox(ren, 260, 198, 75, 34, { 71, 85, 105, 255 }); drawText(ren, gFontSm, "♭ -1", 297, 204, { 255, 255, 255, 255 }, true);
        fillBox(ren, 345, 198, 75, 34, { 71, 85, 105, 255 }); drawText(ren, gFontSm, "♯ +1", 382, 204, { 255, 255, 255, 255 }, true);
        drawText(ren, gFontSm, "音源: " + gOpt.sourceType, 450, 204, { 255, 255, 255, 255 });
        fillBox(ren, 630, 198, 160, 34, { 124, 58, 237, 255 });
        drawText(ren, gFontSm, "音源切替", 710, 204, { 255, 255, 255, 255 }, true);
        drawText(ren, gFontSm, "歌詞形式: " + gOpt.lyricPref, 64, 250, { 255, 255, 255, 255 });
        fillBox(ren, 260, 244, 160, 34, { 13, 148, 136, 255 });
        drawText(ren, gFontSm, "ELRC/LRC切替", 340, 250, { 255, 255, 255, 255 }, true);
        fillBox(ren, 450, 244, 340, 34, { 180, 83, 9, 255 });
        drawText(ren, gFontSm, isFavSong(gModalSong.id) ? "★ お気に入り解除" : "☆ お気に入りに追加", 620, 250, { 255, 255, 255, 255 }, true);
        fillBox(ren, 64, 370, 350, 56, { 2, 132, 199, 255 });
        drawText(ren, gFontMd, "通常予約する (A)", 239, 384, { 255, 255, 255, 255 }, true);
        fillBox(ren, 440, 370, 350, 56, { 217, 119, 6, 255 });
        drawText(ren, gFontMd, "割り込み予約 (X)", 615, 384, { 255, 255, 255, 255 }, true);
    }

    if (gMicTestOpen) {
        fillBox(ren, 80, 50, 694, 380, { 15, 23, 42, 250 });
        drawBoxOutline(ren, 80, 50, 694, 380, { 45, 212, 191, 255 });
        drawText(ren, gFontMd, "[MIC] Wii U USBマイク リアルタイムテスト", 110, 70, { 45, 212, 191, 255 });
        fillBox(ren, 690, 66, 60, 36, { 127, 29, 29, 255 });
        drawText(ren, gFontSm, "×", 720, 74, { 255, 255, 255, 255 }, true);
        for (int i = 0; i < 2; ++i) {
            MicSlotState ms = micGetSlotState(i);
            int my = 135 + i * 130;
            fillBox(ren, 110, my, 634, 110, { 30, 41, 59, 255 });
            char lb[96]; std::snprintf(lb, sizeof(lb), "%s : %s | 音程 %s (%.1fHz)", kSlotNames[i], ms.connected ? "接続OK" : "未接続", midiToNote(ms.midi), ms.hz);
            drawText(ren, gFontSm, lb, 130, my + 16, { 255, 255, 255, 255 });
            int bw = (int)(ms.rms * 2800.0f); if (bw > 590) bw = 590;
            fillBox(ren, 130, my + 60, 590, 22, { 9, 9, 11, 255 });
            fillBox(ren, 130, my + 60, bw, 22, { 74, 222, 128, 255 });
        }
    }

    if (!gToastMsg.empty() && SDL_GetTicks() < gToastUntil) {
        fillBox(ren, 177, 195, 500, 56, { 20, 83, 45, 245 });
        drawBoxOutline(ren, 177, 195, 500, 56, { 74, 222, 128, 255 });
        drawText(ren, gFontMd, gToastMsg, 427, 210, { 255, 255, 255, 255 }, true);
    }
}
int main(int argc, char** argv) {
    gAppRunning = true;
    gInForeground = true;
    ProcUIInitEx(procSaveCb, nullptr);
    ProcUIRegisterCallback(PROCUI_CALLBACK_ACQUIRE, procAcquireCb, nullptr, 100);
    ProcUIRegisterCallback(PROCUI_CALLBACK_RELEASE, procReleaseCb, nullptr, 100);
    ProcUIRegisterCallback(PROCUI_CALLBACK_EXIT, procExitCb, nullptr, 100);

    WHBGfxInit();
    SDL_Init(SDL_INIT_EVENTS);
    TTF_Init();

    void* fontData = nullptr; uint32_t fontSize = 0;
    if (OSGetSharedData(OS_SHAREDDATATYPE_FONT_STANDARD, 0, &fontData, &fontSize) && fontData && fontSize > 0) {
        gFontLg = TTF_OpenFontRW(SDL_RWFromConstMem(fontData, (int)fontSize), 1, 32);
        gFontMd = TTF_OpenFontRW(SDL_RWFromConstMem(fontData, (int)fontSize), 1, 22);
        gFontSm = TTF_OpenFontRW(SDL_RWFromConstMem(fontData, (int)fontSize), 1, 18);
    }

    Gx2LinearHolder tvTarget  = createLinearTarget(1280, 720);
    Gx2LinearHolder drcTarget = createLinearTarget(854, 480);

    bgmSystemInit();
    micSystemInit();
    netSystemInit();

    bool prevTouch = false, isDragging = false;
    int touchStartX = 0, touchStartY = 0, dragStartScroll = 0;
    int pitchTick = 0;

while (gAppRunning) {
        ProcUIStatus pStatus = ProcUIProcessMessages(true);
        if (pStatus == PROCUI_STATUS_EXITING) {
            gAppRunning = false;
            break;
        }
        if (pStatus == PROCUI_STATUS_RELEASE_FOREGROUND) {
            ProcUIDrawDoneRelease();
            continue;
        }
        if (pStatus != PROCUI_STATUS_IN_FOREGROUND) {
            continue;
        }
        gFrameCounter++;
        for (int n = 0; n < 4; ++n) netSystemUpdate();
        micSystemUpdate();

        VPADStatus vpad = {}; VPADReadError vErr = VPAD_READ_SUCCESS;
        VPADRead(VPAD_CHAN_0, &vpad, 1, &vErr);
        auto songs = netGetSongs(); auto pls = netGetPlaylists(); auto rks = netGetRankings();

        if (vErr == VPAD_READ_SUCCESS) {
            uint32_t trig = vpad.trigger;
            const auto& curList = (gTab == 2) ? gFavorites : ((gTab == 3) ? gHistory : songs);
            int maxCount = (gTab == 1) ? (int)pls.size() : ((gTab == 4) ? (int)rks.size() : (int)curList.size());

            if (gModalOpen) {
                if (trig & VPAD_BUTTON_B) gModalOpen = false;
                if (trig & VPAD_BUTTON_A) { netReserveSongEx(gModalSong, gOpt); addHistorySong(gModalSong); gModalOpen = false; showToast("通常予約しました！"); }
                if (trig & VPAD_BUTTON_X) { auto o = gOpt; o.priority = true; netReserveSongEx(gModalSong, o); addHistorySong(gModalSong); gModalOpen = false; showToast("割り込み予約しました！"); }
            } else if (gMicTestOpen) {
                if (trig & VPAD_BUTTON_B) gMicTestOpen = false;
            } else {
                if ((trig & VPAD_BUTTON_DOWN) && gSelIdx + 1 < maxCount) { gSelIdx++; if (gSelIdx >= gScrollTop + 8) gScrollTop = gSelIdx - 7; }
                if ((trig & VPAD_BUTTON_UP) && gSelIdx > 0) { gSelIdx--; if (gSelIdx < gScrollTop) gScrollTop = gSelIdx; }
                if (trig & VPAD_BUTTON_A) {
                    if (gTab == 1 && gSelIdx < (int)pls.size()) { netFetchPlaylistSongs(pls[gSelIdx].id); gTab = 0; gSelIdx = 0; gScrollTop = 0; showToast("プレイリスト読込中..."); }
                    else if (gTab != 1 && gTab != 4 && gSelIdx < (int)curList.size()) { gModalSong = curList[gSelIdx]; gModalOpen = true; }
                }
                if (trig & VPAD_BUTTON_ZL) { bgmPlaySe("clap"); netSendControl(R"j({"type":"CONTROL","cmd":"PLAY_SE","value":"clap"})j"); showToast("拍手SEを送信！"); }
                if (trig & VPAD_BUTTON_ZR) { bgmPlaySe("tamb"); netSendControl(R"j({"type":"CONTROL","cmd":"PLAY_SE","value":"tamb"})j"); showToast("タンバリンSEを送信！"); }
if (trig & VPAD_BUTTON_PLUS) { netSendControl(R"j({"type":"CONTROL","cmd":"NEXT_SONG"})j"); showToast("次の曲へスキップ！"); }
            }

            VPADTouchData tp = {}; VPADGetTPCalibratedPoint(VPAD_CHAN_0, &tp, &vpad.tpNormal);
            bool touching = (tp.touched != 0 && tp.validity == VPAD_VALID);
            // VPADGetTPCalibratedPoint は GamePad実座標(854x480)を返すため等倍で誤差ゼロ
            int tx = (int)tp.x * 854 / 1280;
            int ty = (int)tp.y * 480 / 720;

            if (touching && !prevTouch) {
                touchStartX = tx; touchStartY = ty;
                dragStartScroll = gScrollTop;
                isDragging = false;
            } else if (touching && prevTouch && !gModalOpen && !gMicTestOpen) {
                int dy = ty - touchStartY;
                if (std::abs(dy) > 12 && touchStartY >= 50 && touchStartY < 354) {
                    isDragging = true;
                    int nextTop = dragStartScroll - (dy / 26);
                    int maxTop = std::max(0, maxCount - 8);
                    if (nextTop < 0) nextTop = 0;
                    if (nextTop > maxTop) nextTop = maxTop;
                    gScrollTop = nextTop;
                }
            } else if (!touching && prevTouch && !isDragging) {
                int ux = touchStartX, uy = touchStartY;
                if (gModalOpen) {
                    if (ux >= 730 && ux <= 796 && uy >= 40 && uy <= 78) gModalOpen = false;
                    else if (ux >= 460 && ux <= 790 && uy >= 108 && uy <= 142) {
                        int idx = 0; for (int i = 0; i < 9; ++i) if (gOpt.player == kAllPlayers[i]) idx = (i + 1) % 9;
                        gOpt.player = kAllPlayers[idx];
                    } else if (ux >= 260 && ux <= 420 && uy >= 152 && uy <= 186) gOpt.scoring = !gOpt.scoring;
                    else if (ux >= 630 && ux <= 790 && uy >= 152 && uy <= 186) gOpt.pitchBar = !gOpt.pitchBar;
                    else if (ux >= 260 && ux <= 335 && uy >= 198 && uy <= 232) { if (gOpt.keyShift > -7) gOpt.keyShift--; }
                    else if (ux >= 345 && ux <= 420 && uy >= 198 && uy <= 232) { if (gOpt.keyShift < 7) gOpt.keyShift++; }
                    else if (ux >= 630 && ux <= 790 && uy >= 198 && uy <= 232) {
                        gOpt.sourceType = (gOpt.sourceType == "auto") ? "karaoke" : ((gOpt.sourceType == "karaoke") ? "vocal" : "auto");
                    } else if (ux >= 260 && ux <= 420 && uy >= 244 && uy <= 278) {
                        gOpt.lyricPref = (gOpt.lyricPref == "auto") ? "elrc" : ((gOpt.lyricPref == "elrc") ? "lrc" : "auto");
                    } else if (ux >= 450 && ux <= 790 && uy >= 244 && uy <= 278) toggleFavSong(gModalSong);
                    else if (ux >= 64 && ux <= 414 && uy >= 370 && uy <= 426) { netReserveSongEx(gModalSong, gOpt); addHistorySong(gModalSong); gModalOpen = false; showToast("通常予約しました！"); }
                    else if (ux >= 440 && ux <= 790 && uy >= 370 && uy <= 426) { auto o = gOpt; o.priority = true; netReserveSongEx(gModalSong, o); addHistorySong(gModalSong); gModalOpen = false; showToast("割り込み予約しました！"); }
                } else if (gMicTestOpen) {
                    if (ux >= 690 && ux <= 750 && uy >= 66 && uy <= 102) gMicTestOpen = false;
                } else {
                    if (uy >= 6 && uy <= 44) {
                        int nt = (ux - 10) / 168;
                        if (nt >= 0 && nt < 5) { gTab = nt; gSelIdx = 0; gScrollTop = 0; if (gTab == 0) netFetchAllSongs(); if (gTab == 4) netFetchRankings(); }
                    } else if (uy >= 50 && uy < 50 + 8 * 38) {
                        int row = (uy - 50) / 38;
                        if (gTab == 1 && gScrollTop + row < (int)pls.size()) { netFetchPlaylistSongs(pls[gScrollTop + row].id); gTab = 0; gSelIdx = 0; gScrollTop = 0; showToast("プレイリスト読込中..."); }
                        else if (gTab != 1 && gTab != 4 && gScrollTop + row < (int)curList.size()) { gSelIdx = gScrollTop + row; gModalSong = curList[gSelIdx]; gModalOpen = true; }
                    } else if (uy >= 362 && uy <= 410) {
                        if (ux < 216) {
                            if (gTab != 1 && gTab != 4 && gSelIdx < (int)curList.size()) { gModalSong = curList[gSelIdx]; gModalOpen = true; }
                        } else if (ux < 424) {
                            gSynthMode = (gSynthMode + 1) % 3;
                            const char* mStr[3] = { "auto", "normal", "vocaloid" };
                            netSendControl(std::string(R"j({"type":"CONTROL","cmd":"SET_SYNTH","mode":")j") + mStr[gSynthMode] + R"j("})j");
                            showToast("解析モード切替");
                        } else if (ux < 632) { gMicTestOpen = true; }
                        else { netSendControl(R"j({"type":"CONTROL","cmd":"NEXT_SONG"})j"); showToast("次の曲へスキップ！"); }
                    } else if (uy >= 418 && uy <= 466) {
                        if (ux < 170) { bgmPlaySe("clap"); netSendControl(R"j({"type":"CONTROL","cmd":"PLAY_SE","value":"clap"})j"); showToast("拍手SEを送信！"); }
                        else if (ux < 342) { bgmPlaySe("tamb"); netSendControl(R"j({"type":"CONTROL","cmd":"PLAY_SE","value":"tamb"})j"); showToast("タンバリンSEを送信！"); }
                        else if (ux < 524) { bgmPlaySe("fanfare"); netSendControl(R"j({"type":"CONTROL","cmd":"PLAY_SE","value":"fanfare"})j"); showToast("ファンファーレSEを送信！"); }
                        else if (ux < 686) { bgmCycleEcho(); int em = bgmGetEchoMode(); showToast(em == 2 ? "エコー: 強" : (em == 1 ? "エコー: 弱" : "エコー: OFF")); }
                        else { micSetEnabled(!micIsEnabled()); showToast(micIsEnabled() ? "マイクをONにしました" : "マイクをOFFにしました"); }
                    }
                }
            }
            prevTouch = touching;
        }

        if (++pitchTick >= 2) {
            pitchTick = 0;
            for (int i = 0; i < 2; ++i) {
                MicSlotState ms = micGetSlotState(i);
                float mVal = ms.singing ? ms.midi : ((i == 0) ? netGetLatestRemoteMidi() : -1.0f); gPitchTrail[i].push_back(mVal);
                if (gPitchTrail[i].size() > 80) gPitchTrail[i].pop_front();
                if (ms.connected) netSendPitch(kSlotNames[i], ms.midi, ms.rms);
            }
        }

        TvLiveState st = netGetState();
        bgmUpdateStream(st.isPlaying, st.serverIp, st.serverPort, st.nowSongId, st.keyShift);
        renderTvScreen(tvTarget.ren, st, songs);
        renderPadScreen(drcTarget.ren, st, songs, pls, rks);

        WHBGfxBeginRender();
        WHBGfxBeginRenderTV();
        presentLinearToGX2(tvTarget, WHBGfxGetTVColourBuffer());
        WHBGfxFinishRenderTV();
        WHBGfxBeginRenderDRC();
        presentLinearToGX2(drcTarget, WHBGfxGetDRCColourBuffer());
        WHBGfxFinishRenderDRC();
        WHBGfxFinishRender();
    }

    netSystemShutdown();
    micSystemShutdown();
    bgmSystemShutdown();
    for (auto& kv : gTextCache) {
        if (kv.second) SDL_FreeSurface(kv.second);
    }
    gTextCache.clear();
    if (tvTarget.ren) SDL_DestroyRenderer(tvTarget.ren);
    if (drcTarget.ren) SDL_DestroyRenderer(drcTarget.ren);
    TTF_Quit();
    SDL_Quit();
    ProcUIShutdown();
    return 0;
}
