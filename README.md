# 🎤 Jellyfin Karaoke Pro (`karaoke-new`)

<p>
  <a href="#-4画面システム機能一覧"><img src="https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js"></a>   <a href="#-起動方法アクセスurl"><img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker"></a>   <a href="#-カラオケシステム全体配線接続図"><img src="https://img.shields.io/badge/Jellyfin-Integration-00A4DC?logo=jellyfin&logoColor=white" alt="Jellyfin"></a>   <a href="#-4画面システム機能一覧"><img src="https://img.shields.io/badge/WebRTC-7_Mic_Sync-f59e0b?logo=webrtc&logoColor=white" alt="WebRTC"></a>
</p>

> **Jellyfin と連携して動作する、自宅用・本格精密採点カラオケシステムです。**
> TV画面・スマホリモコン（スマモク）・管理画面に加え、別リポジトリの **[karaoke-mic-sender](https://github.com/tmas0002/karaoke-mic-sender)**（Raspberry Pi 有線マイク専用機）とリアルタイムに連携します。

---

## 🔌 カラオケシステム全体配線・接続図

* **実線（───▶）**：有線接続（ケーブル）
* **点線（┄┄┄▶）**：無線接続（Wi-Fi）
* **※ 音響機器（レーザーカラオケ本体）の代替について**：配線図では一例として「レーザーカラオケ本体・内蔵スピーカー」と記載していますが、**マイク入力端子（ミキシング機能・エコー機能等）が付いている機器であれば何でも代用可能**です（市販のカラオケ用ミキシングアンプ、マイク端子付きラジカセ・スピーカー、小型アナログミキサー＋お好みのスピーカーなどでも同様に遅延0msの同時ミキシング歌唱が可能です）。

```mermaid
flowchart TD
    MIC["マイク 1・2"] -->|マイクケーブル| AIF["オーディオインターフェース・UR22C / M-Audio Duo"]
    AIF -->|USB| RPI["ラズベリーパイ・karaoke-mic-sender"]
    RPI -->|有線LAN・WebSocket| SRV["カラオケサーバー・karaoke-new"]
    SRV -.->|Wi-Fi| PHONE["スマホリモコン・管理画面"]
    SRV -.->|Wi-Fi| STICK["ストリーミング端末（Fire TV / Android TV 等）"]
    STICK -->|HDMI| TV["テレビ画面・内蔵スピーカー"]
    TV -->|伴奏音声| L_AUDIO["音響部"]
    AIF -->|ダイレクトモニター出力・遅延0ms| L_MIC["マイク部"]

    subgraph LASER["レーザーカラオケ本体・内蔵スピーカー"]
        L_AUDIO
        L_MIC
    end
```

---

## ✨ 4画面・システム機能一覧

### 📺 TVモニター画面 (`/tv`)
* `🎨 UI・演出` 3カラムワイドUI（左サイドバー・中央歌詞＆音程モニター・右インフォカード）＋音楽＆歌声連動ライブステージパーティクル背景
* `あ 歌詞表示` `.elrc`（1文字ワイプ）＆ `.lrc`（1行色付け）、括弧表記からの**自動フリガナ（ルビ）真上表示**、イントロ・間奏・アウトロの自動判定と採点除外
* `🎯 精密採点AI` 4大技法加点（しゃくり・ビブラート・こぶし・フォール）、事後メロディ精密修復＆全フレーム再採点、**デュエット（`M:` / `F:`）パート別採点＆相性度診断**、全モード一括事前解析＆0ms切替

### 📱 スマホリモコン・スマモク (`/`)
* `🔍 選曲・マイリスト` 歌い出し3行プレビュー付き予約詳細モーダル、**⭐ お気に入り（My十八番）**、**🕒 歌った履歴**、**🏆 ランキング（本日＆曲別歴代TOP3）** タブ
* `🎛️ 演奏・盛り上げ操作` 予約ごとの個別設定（担当枠・採点ON/OFF・キー・音源タイプ・音程バー・ELRC/LRC切替）、**解析モードリアルタイム切替**、**⏩ 歌い出しスキップ**、**👏 拍手 / 🥁 タンバリン / 🎉 ファンファーレ SE**

### 🛠️ 管理画面 (`<ADMIN_PATH>`)
* `⚙️ 進行・音響管理` シークバー操作、歌詞タイミング微調整（±0.1s / ±0.5s / ±1.0s）、解析エンジン切替、全7マイク WebRTC リアルタイムテストモニター出力、全スマホ強制ログアウト
* `💾 データ管理` 永続ランキングデータの **JSON バックアップ保存・復元・本日順位リセット・全初期化**

### 🎙️ 有線マイク専用機 (`karaoke-mic-sender`)
* `🔗 7スロット同時採点` ラズパイから WebSocket で送信される `MIC1`・`MIC2` をスマホ枠（`1P`〜`5P`）と独立受信し、全7スロット・7色完全色分けで同時採点（スマホ強制ログアウト時も有線マイク接続を維持）

---

## 🚀 起動方法・アクセスURL

> 📖 **初めて構築する方へ**：Jellyfin の API キー発行・`.env` の詳細な設定項目・HTTPS 公開時の注意点は **[詳細構築・セットアップガイド (SETUP.md)](./SETUP.md)** をご覧ください。

```bash
docker compose up -d --build
```

起動後、以下の URL で各画面にアクセスできます（ポート `7300`）：
* **📺 TVモニター画面**: `http://<サーバーIP>:7300/tv`
* **📱 スマホリモコン**: TV画面のワンタイムQRコードから入室（直リンク `/` はアクセス制限）
* **🛠️ 管理画面**: `http://<サーバーIP>:7300/admin-panel-example`（TV画面の4桁管理者PIN入力が必要）
