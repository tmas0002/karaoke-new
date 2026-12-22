#pragma once
#include <string>
#include <vector>

struct SongItem { std::string id; std::string title; std::string artist; std::string album; int duration; };
struct PlaylistItem { std::string id; std::string name; };
struct RankEntry { std::string title; std::string player; float score; };
struct ReserveOptions { bool priority = false; int keyShift = 0; std::string player = "WIIU1"; bool scoring = true; std::string sourceType = "auto"; bool pitchBar = true; std::string lyricPref = "auto"; };

struct TvLiveState {
    bool connected;
    std::string serverIp;
    int serverPort;
    std::string nowSongId;
    std::string nowTitle;
    std::string nowArtist; std::string nextTitle; float liveScore;
    std::string curLyric;
    std::string nextLyric;
    int queueCount;
    int keyShift;
    float curSec;
    float durSec;
    bool isPlaying;
    int qrSize;
    std::string qrBits;
    std::string joinPin;
    bool joinPinIsAdmin;
    bool showResult;
    float resultScore;
    std::string resultPlayer;
    std::string resultTitle;
    uint32_t resultUntilMs;
    float lyricLineStartSec;
    float lyricLineEndSec;
};

void netSystemInit();
void netSystemUpdate();
void netSystemShutdown();
TvLiveState netGetState();
struct RemoteMicSlot { bool active; float midi; float hz; float rms; uint32_t lastTick; };
RemoteMicSlot netGetRemoteMic(int idx);
float netGetLatestRemoteMidi();
std::vector<SongItem> netGetSongs();
std::vector<PlaylistItem> netGetPlaylists();
std::vector<RankEntry> netGetRankings();
void netFetchPlaylistSongs(const std::string& plId);
void netFetchAllSongs();
void netFetchRankings();
void netReserveSongEx(const SongItem& s, const ReserveOptions& opt);
void netSendControl(const std::string& jsonPayload);
void netSendPitch(const char* slot, float midi, float rms);
