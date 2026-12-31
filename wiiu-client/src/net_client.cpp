#include "net_client.h"
#include "bgm_audio.h"
#include <sys/socket.h>
#include <sys/select.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <fcntl.h>
#include <unistd.h>
#include <errno.h>
#include <cstring>
#include <cstdio>
#include <cstdlib>
#include <deque>

static TvLiveState gState = { false, "", 7300, "", "待機中", "", "", 0.0f, "♪ GamePadから選曲してください", "", 0, 0, 0.0f, 0.0f, false, 0, "", "", false, false, 0.0f, "", "", 0, 0.0f, 4.0f };
static std::vector<SongItem> gSongs;
static std::vector<PlaylistItem> gPlaylists;
static std::vector<RankEntry> gRankings;

static int gWsSock = -1;
static int gPhase = 0; // 0:discover, 1:ws_connecting, 2:ws_handshake, 3:ws_connected
static uint32_t gTimerTick = 0;
static std::vector<uint8_t> gRxBuf;

struct PendingHttp {
    std::string method;
    std::string path;
    std::string body;
    int kind; // 1:songs, 2:playlists, 3:rankings, 4:reserve
};
static std::deque<PendingHttp> gHttpQueue;
static int gHttpSock = -1;
static int gHttpState = 0; // 0:idle, 1:connecting, 2:recv
static PendingHttp gCurHttp;
static std::string gHttpResp;

static void setNonBlock(int fd) {
    if (fd < 0) return;
    int fl = fcntl(fd, F_GETFL, 0);
    fcntl(fd, F_SETFL, fl | O_NONBLOCK);
}

static std::string extractJsonStr(const std::string& json, const std::string& key, size_t startPos = 0) {
    std::string pat = "\"" + key + "\":\"";
    size_t p = json.find(pat, startPos);
    if (p == std::string::npos) return "";
    p += pat.size();
    std::string out;
    while (p < json.size()) {
        if (json[p] == '\\' && p + 1 < json.size()) { out += json[p + 1]; p += 2; }
        else if (json[p] == '"') break;
        else { out += json[p++]; }
    }
    return out;
}

static int extractJsonInt(const std::string& json, const std::string& key, int defVal = 0) {
    std::string pat = "\"" + key + "\":";
    size_t p = json.find(pat);
    return (p == std::string::npos) ? defVal : std::atoi(json.c_str() + p + pat.size());
}

static float extractJsonFloat(const std::string& json, const std::string& key, float defVal = 0.0f, size_t startPos = 0) {
    std::string pat = "\"" + key + "\":";
    size_t p = json.find(pat, startPos);
    return (p == std::string::npos) ? defVal : (float)std::atof(json.c_str() + p + pat.size());
}

static void parseSongListJson(const std::string& json) {
    std::vector<SongItem> list;
    size_t pos = 0;
    while ((pos = json.find("{\"id\":\"", pos)) != std::string::npos) {
        SongItem it;
        it.id = extractJsonStr(json, "id", pos);
        it.title = extractJsonStr(json, "title", pos);
        it.artist = extractJsonStr(json, "artist", pos);
        it.album = extractJsonStr(json, "album", pos);
        it.duration = 0;
        if (!it.id.empty() && !it.title.empty()) list.push_back(it);
        pos += 8;
        if (list.size() >= 200) break;
    }
    gSongs = std::move(list);
}

static std::string gRawPlaylistsJson;
static void parsePlaylistsJson(const std::string& json) {
    gRawPlaylistsJson = json;
    std::vector<PlaylistItem> list;
    size_t pos = 0;
    while ((pos = json.find("\"id\":\"", pos)) != std::string::npos) {
        size_t objStart = json.rfind('{', pos);
        if (objStart == std::string::npos) objStart = pos;
        PlaylistItem pl;
        pl.id = extractJsonStr(json, "id", objStart);
        pl.name = extractJsonStr(json, "name", objStart);
        if (pl.name.empty()) pl.name = extractJsonStr(json, "title", objStart);
        if (!pl.id.empty() && !pl.name.empty()) {
            bool dup = false;
            for (const auto& x : list) if (x.id == pl.id) dup = true;
            if (!dup) list.push_back(pl);
        }
        pos += 6;
    }
    gPlaylists = std::move(list);
}

static void parseRankingsJson(const std::string& json) {
    std::vector<RankEntry> list;
    size_t pos = json.find("\"todayTop\"");
    if (pos == std::string::npos) pos = 0;
    while ((pos = json.find("{\"title\":\"", pos)) != std::string::npos) {
        RankEntry r;
        r.title = extractJsonStr(json, "title", pos);
        r.player = extractJsonStr(json, "player", pos);
        r.score = extractJsonFloat(json, "score", 0.0f, pos);
        if (!r.title.empty()) list.push_back(r);
        pos += 10;
        if (list.size() >= 20) break;
    }
    gRankings = std::move(list);
}
static RemoteMicSlot gRemoteMics[7] = {};
static const char* kRemoteNames[7] = { "MIC1", "MIC2", "1P", "2P", "3P", "4P", "5P" };

static void wsSendText(const std::string& msg) {
    if (gWsSock < 0 || gPhase != 3) return ;
    std::vector<uint8_t> pkt;
    pkt.push_back(0x81);
    size_t len = msg.size();
    if (len < 126) pkt.push_back(0x80 | (uint8_t)len);
    else { pkt.push_back(0x80 | 126); pkt.push_back((len >> 8) & 0xFF); pkt.push_back(len & 0xFF); }
    uint8_t mask[4] = { 0x12, 0x34, 0x56, 0x78 };
    for (int i = 0; i < 4; ++i) pkt.push_back(mask[i]);
    for (size_t i = 0; i < len; ++i) pkt.push_back((uint8_t)msg[i] ^ mask[i % 4]);
    send(gWsSock, pkt.data(), pkt.size(), 0);
}

static void stepHttpQueue() {
    if (gState.serverIp.empty()) return ;
    if (gHttpState == 0) {
        if (gHttpQueue.empty()) return ;
        gCurHttp = gHttpQueue.front();
        gHttpQueue.pop_front();
        gHttpSock = socket(AF_INET, SOCK_STREAM, 0);
        if (gHttpSock < 0) return ;
        setNonBlock(gHttpSock);
        sockaddr_in sa = {}; sa.sin_family = AF_INET; sa.sin_port = htons(gState.serverPort);
        inet_aton(gState.serverIp.c_str(), &sa.sin_addr);
        connect(gHttpSock, (sockaddr*)&sa, sizeof(sa));
        gHttpResp.clear();
        gHttpState = 1;
    } else if (gHttpState == 1) {
        fd_set wfds; FD_ZERO(&wfds); FD_SET(gHttpSock, &wfds);
        struct timeval tv = { 0, 0 };
        if (select(gHttpSock + 1, nullptr, &wfds, nullptr, &tv) > 0) {
            std::string req = gCurHttp.method + " " + gCurHttp.path + " HTTP/1.0\r\nHost: " + gState.serverIp + "\r\nUser-Agent: Nintendo WiiU\r\nX-WiiU-Client: 1\r\nConnection: close\r\n";
            if (!gCurHttp.body.empty()) req += "Content-Type: application/json\r\nContent-Length: " + std::to_string(gCurHttp.body.size()) + "\r\n";
            req += "\r\n" + gCurHttp.body;
            send(gHttpSock, req.c_str(), req.size(), 0);
            gHttpState = 2;
        }
    } else if (gHttpState == 2) {
        char buf[2048];
        int n = recv(gHttpSock, buf, sizeof(buf), 0);
        if (n > 0) {
            gHttpResp.append(buf, n);
        } else if (n == 0 || (n < 0 && errno != EWOULDBLOCK && errno != EAGAIN)) {
            close(gHttpSock); gHttpSock = -1; gHttpState = 0;
            size_t hdrEnd = gHttpResp.find("\r\n\r\n");
            if (hdrEnd != std::string::npos) {
                std::string body = gHttpResp.substr(hdrEnd + 4);
                if (gCurHttp.kind == 1) parseSongListJson(body);
                else if (gCurHttp.kind == 2) parsePlaylistsJson(body);
                else if (gCurHttp.kind == 3) parseRankingsJson(body);
                else if (gCurHttp.kind == 5) {
                    size_t p0 = body.find("QR:");
                    if (p0 != std::string::npos) {
                        size_t p1 = body.find(':', p0 + 3);
                        size_t p2 = (p1 != std::string::npos) ? body.find(':', p1 + 1) : std::string::npos;
                        if (p1 != std::string::npos && p2 != std::string::npos) {
                            int sz = std::atoi(body.substr(p0 + 3, p1 - (p0 + 3)).c_str());
                            std::string pin = body.substr(p1 + 1, p2 - (p1 + 1));
                            std::string hex = body.substr(p2 + 1);
                            while (!hex.empty() && (hex.back() == '\r' || hex.back() == '\n' || hex.back() == ' ')) hex.pop_back();
                            if (sz > 10 && !hex.empty()) {
                                std::string bits;
                                bits.reserve(hex.size() * 4);
                                for (char ch : hex) {
                                    int v = (ch >= '0' && ch <= '9') ? (ch - '0') : ((ch >= 'a' && ch <= 'f') ? (ch - 'a' + 10) : ((ch >= 'A' && ch <= 'F') ? (ch - 'A' + 10) : 0));
                                    bits.push_back((v & 8) ? '1' : '0');
                                    bits.push_back((v & 4) ? '1' : '0');
                                    bits.push_back((v & 2) ? '1' : '0');
                                    bits.push_back((v & 1) ? '1' : '0');
                                }
                                if ((int)bits.size() >= sz * sz) { gState.qrSize = sz; gState.qrBits = bits; }
                            }
                            gState.joinPin = (pin == "NONE") ? "" : pin;
                        }
                    }
                }
            }
        }
    }
}

void netSystemInit() {
    gPhase = 0;
    gTimerTick = 0;
    FILE* fp = std::fopen("sd:/wiiu/apps/oasys-karaoke/server.cfg", "r");
    if (fp) {
        char buf[128] = {};
        if (std::fgets(buf, sizeof(buf), fp)) {
            char* nl = std::strpbrk(buf, "\r\n");
            if (nl) *nl = 0;
            if (std::strlen(buf) >= 7) { gState.serverIp = buf; gState.serverPort = 7300; gPhase = 1; }
        }
        std::fclose(fp);
    }
}

struct LocalLyrLine { float sec; float endSec; std::string txt; };
static std::vector<LocalLyrLine> gLocalLyrics;
static std::string gLastLyrPackHash;

static void updateLocalLyricsFromPack(const std::string& pack) {
    if (pack.empty() || pack == gLastLyrPackHash) return;
    gLastLyrPackHash = pack;
    gLocalLyrics.clear();
    size_t pos = 0;
    while (pos < pack.size()) {
        size_t nl = pack.find('~', pos);
        std::string line = (nl == std::string::npos) ? pack.substr(pos) : pack.substr(pos, nl - pos);
        pos = (nl == std::string::npos) ? pack.size() : nl + 1;
        size_t p1 = line.find('|');
        size_t p2 = (p1 != std::string::npos) ? line.find('|', p1 + 1) : std::string::npos;
        if (p1 != std::string::npos && p2 != std::string::npos) {
            float s0 = std::strtof(line.substr(0, p1).c_str(), nullptr);
            float s1 = std::strtof(line.substr(p1 + 1, p2 - p1 - 1).c_str(), nullptr);
            std::string tx = line.substr(p2 + 1);
            gLocalLyrics.push_back({ s0, s1, tx });
        }
    }
}

void netSystemUpdate() {
    gTimerTick++; if (gState.showResult && gState.resultUntilMs > 0 && gTimerTick > gState.resultUntilMs) { gState.showResult = false; gState.resultUntilMs = 0; } if (gState.connected && (gTimerTick % 120) == 0 && gHttpQueue.size() < 3) gHttpQueue.push_back({ "GET", "/api/wiiu/qr-matrix", "", 5 });
    stepHttpQueue();

    if (gPhase == 0) {
        if ((gTimerTick % 45) != 1) return ;
        int udp = socket(AF_INET, SOCK_DGRAM, 0);
        if (udp < 0) return ;
        setNonBlock(udp);
        int bc = 1;
        setsockopt(udp, SOL_SOCKET, SO_BROADCAST, &bc, sizeof(bc));
        sockaddr_in addr = {}; addr.sin_family = AF_INET; addr.sin_port = htons(7301); addr.sin_addr.s_addr = htonl(INADDR_BROADCAST);
        sendto(udp, "KARAOKE_DISCOVER", 16, 0, (sockaddr*)&addr, sizeof(addr));
        fd_set fds; FD_ZERO(&fds); FD_SET(udp, &fds);
        struct timeval tv = { 0, 15000 };
        if (select(udp + 1, &fds, nullptr, nullptr, &tv) > 0) {
            char rbuf[256] = {}; sockaddr_in from = {}; socklen_t flen = sizeof(from);
            int n = recvfrom(udp, rbuf, sizeof(rbuf) - 1, 0, (sockaddr*)&from, &flen);
            if (n > 0 && (std::strncmp(rbuf, "KARAOKE_HERE", 12) == 0 || std::strncmp(rbuf, "KARAOKE_SERVER:", 15) == 0)) {
                gState.serverIp = inet_ntoa(from.sin_addr);
                gState.serverPort = 7300;
                gPhase = 1;
                gHttpQueue.push_back({ "GET", "/api/songs", "", 1 });
                gHttpQueue.push_back({ "GET", "/api/playlists", "", 2 }); gHttpQueue.push_back({ "GET", "/api/wiiu/qr-matrix", "", 5 });
                gHttpQueue.push_back({ "GET", "/api/scores", "", 3 }); gHttpQueue.push_back({ "GET", "/api/wiiu/qr-matrix", "", 5 });
            }
        }
        close(udp);
    } else if (gPhase == 1) {
        if (gWsSock >= 0) close(gWsSock);
        gWsSock = socket(AF_INET, SOCK_STREAM, 0);
        if (gWsSock < 0) { gPhase = 0; return ; }
        setNonBlock(gWsSock);
        sockaddr_in sa = {}; sa.sin_family = AF_INET; sa.sin_port = htons(gState.serverPort);
        inet_aton(gState.serverIp.c_str(), &sa.sin_addr);
        connect(gWsSock, (sockaddr*)&sa, sizeof(sa));
        gPhase = 2;
        gTimerTick = 0;
    } else if (gPhase == 2) {
        fd_set wfds; FD_ZERO(&wfds); FD_SET(gWsSock, &wfds);
        struct timeval tv = { 0, 0 };
        if (select(gWsSock + 1, nullptr, &wfds, nullptr, &tv) > 0) {
            std::string hs = "GET / HTTP/1.0\r\nHost: " + gState.serverIp + ":" + std::to_string(gState.serverPort) + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nUser-Agent: Nintendo WiiU\r\nX-WiiU-Client: 1\r\n\r\n";
            send(gWsSock, hs.c_str(), hs.size(), 0);
            gRxBuf.clear();
            gPhase = 3;
            gState.connected = true;
        } else if (gTimerTick > 180) {
            close(gWsSock); gWsSock = -1; gPhase = 0;
        }
    } else if (gPhase == 3) {
        uint8_t tmp[2048];
        int n = recv(gWsSock, tmp, sizeof(tmp), 0);
        if (n > 0) {
            gRxBuf.insert(gRxBuf.end(), tmp, tmp + n);
            if (gRxBuf.size() >= 4 && std::memcmp(gRxBuf.data(), "HTTP", 4) == 0) {
                std::string s((char*)gRxBuf.data(), gRxBuf.size());
                size_t p = s.find("\r\n\r\n");
                if (p != std::string::npos) {
                    gRxBuf.erase(gRxBuf.begin(), gRxBuf.begin() + p + 4);
                    wsSendText("{\"type\":\"WIIU_HELLO\"}");
                }
                return ;
            }
            while (gRxBuf.size() >= 2) {
                uint8_t op = gRxBuf[0] & 0x0F;
                uint64_t plen = gRxBuf[1] & 0x7F;
                size_t hdr = 2;
                if (plen == 126) { if (gRxBuf.size() < 4) break; plen = (gRxBuf[2] << 8) | gRxBuf[3]; hdr = 4; }
                else if (plen == 127) { if (gRxBuf.size() < 10) break; plen = 0; for (int i = 0; i < 8; ++i) plen = (plen << 8) | gRxBuf[2 + i]; hdr = 10; }
                if (gRxBuf.size() < hdr + plen) break;
                if (op == 1) {
                    std::string msg((char*)&gRxBuf[hdr], (size_t)plen);
                    if (msg.find("\"type\":\"STATE\"") != std::string::npos) {
                        gState.keyShift = extractJsonInt(msg, "keyShift", 0);
                        std::string sid = extractJsonStr(msg, "id"); std::string t = extractJsonStr(msg, "title");
                        std::string a = extractJsonStr(msg, "artist");
                        gState.nowSongId = sid; gState.isPlaying = !t.empty();
        size_t qPos = msg.find("\"queue\"");
        if (qPos != std::string::npos) {
            std::string qSub = msg.substr(qPos);
            gState.nextTitle = extractJsonStr(qSub, "title");
        }
                        gState.nowTitle = t.empty() ? "待機中" : t;
                        gState.nowArtist = a;
                        if (t.empty()) { gState.curLyric = "♪ GamePadから選曲してください"; gState.nextLyric = ""; gLocalLyrics.clear(); gLastLyrPackHash.clear(); }
                    } else if (msg.find("\"type\":\"TIME_SYNC\"") != std::string::npos) {
                        gState.curSec = extractJsonFloat(msg, "current", 0.0f);
                        gState.durSec = extractJsonFloat(msg, "duration", 0.0f);
                        gState.lyricLineStartSec = extractJsonFloat(msg, "lineStart", gState.lyricLineStartSec);
                        gState.lyricLineEndSec = extractJsonFloat(msg, "lineEnd", gState.lyricLineEndSec);
                        float ls = extractJsonFloat(msg, "liveScore", -1.0f);
                        if (ls >= 0.0f) gState.liveScore = ls;
                        std::string cl = extractJsonStr(msg, "curLyric");
                        std::string nl = extractJsonStr(msg, "nextLyric");
                        if (!cl.empty()) gState.curLyric = cl;
                        gState.nextLyric = nl;
                    } else if (msg.find("\"type\":\"CMD\"") != std::string::npos) {
                        std::string cmd = extractJsonStr(msg, "cmd");
                        if (cmd == "SEEK") {
                            float t = extractJsonFloat(msg, "time", 0.0f);
                            gState.curSec = t;
                            bgmSeekMusic(t);
                        } else if (cmd == "PAUSE") {
                            bgmSetPlayingSong(false);
                        } else if (cmd == "RESUME") {
                            bgmSetPlayingSong(true);
                        }
                    } else if (msg.find("\"type\":\"SHOW_JOIN_PIN\"") != std::string::npos) {
                        gState.joinPin = extractJsonStr(msg, "pin");
                        gState.joinPinIsAdmin = (msg.find("\"isAdmin\":true") != std::string::npos);
                    } else if (msg.find("\"type\":\"HIDE_JOIN_PIN\"") != std::string::npos) {
                        gState.joinPin.clear();
                    } else if (msg.find("\"type\":\"SCORE_RESULT\"") != std::string::npos) {
                        gState.showResult = true; gState.resultUntilMs = gTimerTick + 480;
                        gState.resultScore = extractJsonFloat(msg, "score", 88.500f);
                        gState.resultPlayer = extractJsonStr(msg, "player");
                        gState.resultTitle = extractJsonStr(msg, "title");
                    } else if (msg.find("\"type\":\"PITCH_UPDATE\"") != std::string::npos || msg.find("\"type\":\"PITCH\"") != std::string::npos) {
                        std::string pl = extractJsonStr(msg, "player");
                        float midi = extractJsonFloat(msg, "midi", -1.0f);
                        float hz = extractJsonFloat(msg, "hz", 0.0f);
                        float rms = extractJsonFloat(msg, "rms", 0.0f);
                        for (int i = 0; i < 7; ++i) {
                            if (pl == kRemoteNames[i]) gRemoteMics[i] = { midi > 30.0f || rms > 0.005f, midi, hz, rms, gTimerTick };
                        }
                    }
                }
                gRxBuf.erase(gRxBuf.begin(), gRxBuf.begin() + hdr + (size_t)plen);
            }
        } else if (n == 0 || (n < 0 && errno != EWOULDBLOCK && errno != EAGAIN)) {
            close(gWsSock); gWsSock = -1; gState.connected = false; gPhase = 1;
        }
    }
}

void netSystemShutdown() {
    if (gWsSock >= 0) { close(gWsSock); gWsSock = -1; }
    if (gHttpSock >= 0) { close(gHttpSock); gHttpSock = -1; }
}


RemoteMicSlot netGetRemoteMic(int idx) {
    if (idx < 0 || idx >= 7) return {};
    RemoteMicSlot r = gRemoteMics[idx];
    if (r.active && (gTimerTick - r.lastTick) > 45) r.active = false;
    return r;
}

float netGetLatestRemoteMidi() {
    for (int i = 0; i < 7; ++i) {
        RemoteMicSlot r = netGetRemoteMic(i);
        if (r.active && r.midi > 30.0f) return r.midi;
    }
    return -1.0f;
}

TvLiveState netGetState() { return gState; }
std::vector<SongItem> netGetSongs() { return gSongs; }
std::vector<PlaylistItem> netGetPlaylists() { return gPlaylists; }
std::vector<RankEntry> netGetRankings() { return gRankings; }

void netFetchPlaylistSongs(const std::string& plId) { gSongs.clear(); gHttpQueue.push_back({ "GET", "/api/playlists/" + plId, "", 1 }); }
void netFetchAllSongs() { gHttpQueue.push_back({ "GET", "/api/songs", "", 1 }); }
void netFetchRankings() { gHttpQueue.push_back({ "GET", "/api/scores", "", 3 }); gHttpQueue.push_back({ "GET", "/api/wiiu/qr-matrix", "", 5 }); }

void netReserveSongEx(const SongItem& s, const ReserveOptions& opt) {
    std::string sv = (opt.sourceType == "vocal") ? "vocaloid" : ((opt.sourceType == "karaoke") ? "normal" : "auto");
    std::string body = "{\"song\":{\"id\":\"" + s.id + "\",\"title\":\"" + s.title + "\",\"artist\":\"" + s.artist + "\"},\"priority\":" + (opt.priority ? "true" : "false") + ",\"reservedBy\":\"" + opt.player + "\",\"scoring\":" + (opt.scoring ? "true" : "false") + ",\"keyMode\":\"manual\",\"keyShift\":" + std::to_string(opt.keyShift) + ",\"synthVocal\":\"" + sv + "\",\"guideVisible\":" + (opt.pitchBar ? "true" : "false") + ",\"lyricFormat\":\"" + opt.lyricPref + "\"}";
    gHttpQueue.push_back({ "POST", "/api/queue", body, 4 });
}

void netSendControl(const std::string& jsonPayload) { gHttpQueue.push_back({ "POST", "/api/wiiu/control", jsonPayload, 4 }); }

void netSendPitch(const char* slot, float midi, float rms) {
    char buf[160];
    if (midi > 0.0f) std::snprintf(buf, sizeof(buf), "{\"type\":\"PITCH\",\"player\":\"%s\",\"midi\":%.2f,\"rms\":%.4f}", slot, midi, rms);
else std::snprintf(buf, sizeof(buf), R"j({"type":"PITCH","player":"%s","midi":null,"rms":%.4f})j", slot, rms);
wsSendText(buf);
}
