<div align="center">
  <h1>XIV Megaphone</h1>

  <img src="frontend/art-assets/icon-wake-256.png" alt="Megaphone" width="128" />

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [日本語](README.ja.md)

### 読んできた物語を、今度は耳で。

『ファイナルファンタジーXIV』のボイスのないセリフを、自然で表情豊かなAI音声でリアルタイムに読み上げます。Windows対応です。

[Megaphoneのウェブサイト](https://megaphone.barr.codes)

[![Discordに参加](https://img.shields.io/badge/Discord%E3%81%AB%E5%8F%82%E5%8A%A0-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/GSEuGqAGAf) [![最新版](https://img.shields.io/github/v/release/barrcodes/xiv-megaphone?style=for-the-badge&logo=github&label=%E6%9C%80%E6%96%B0%E7%89%88)](https://github.com/barrcodes/xiv-megaphone/releases/latest)

音声生成リクエストを4万件以上処理

### ▶ 実際の音声を聞いてみる

[<img src="screenshots/megaphone-teaser.png" alt="YouTubeでMegaphoneの紹介動画を見る" width="640" />](https://www.youtube.com/watch?v=SIuOKiCDvGE)

</div>

目を休めたいときや、別の言語でプレイしているとき、お気に入りのサブクエストに声がついたらどんな感じだろうと思ったときは、NPCに話しかけるだけ。MegaphoneがNPCごとに声を選び、音声を生成しながら再生するので、会話のテンポに合わせて楽しめます。

## 無料で試す

[Discordに参加](https://discord.gg/GSEuGqAGAf)して、お試し用クレジットが欲しいと気軽に声をかけてください。私から直接お送りします。購入は不要です。

Megaphoneは無料でダウンロードできます。お試し用クレジットを使い切った後は、音声生成に必要な分だけクレジットを購入できます。

## はじめに

FFXIVと、Dalamudが使える[XIVLauncher](https://goatcorp.github.io/)が必要です。

### 1. Megaphoneをインストールする

[最新版](https://github.com/barrcodes/xiv-megaphone/releases/latest)から `xiv-megaphone-<version>.Setup.exe` をダウンロードして実行します。

Megaphoneを起動し、アカウントを作成してログインします。[お試し用クレジットをリクエスト](https://discord.gg/GSEuGqAGAf)するか、アプリ内でクレジットを購入してください。

### 2. TextToTalkと連携する

ゲーム内のDalamudプラグイン管理画面から[TextToTalk](https://github.com/karashiiro/TextToTalk)をインストールします。バージョン1.39.2以降でMegaphoneに対応しています。

TextToTalkの設定を開き、**Voices** のプロバイダーのプルダウンメニューから **Megaphone** を選択します。

![TextToTalkのプロバイダーにMegaphoneを選択した状態](screenshots/ttt-megaphone.png)

### 3. NPCに話しかける

Megaphoneを起動したまま、ボイスのない会話を始めます。NPCの種族と性別に応じて声が選ばれます。友好部族や一部の名前付きNPCには個別に声が割り当てられています。

## 自分好みに設定する

**音声設定**の**キャラクターごとの音声**を開くと、キャラクターに別の声を割り当てられます。試聴して、キャラクターに合う声を選びましょう。

![キャラクターごとの音声タブに表示された音声の割り当てと試聴ボタン](screenshots/megaphone-voice-override.png)

**読み方辞書**では、光の戦士の名前など、固有名詞や読み間違えやすい言葉の読み方を登録できます。

![読み方辞書タブと登録済みの単語](screenshots/megaphone-lexicon.png)

**全般**では**読み上げ速度**も調整できます。音声設定はアカウントに保存され、別のパソコンでも引き継がれます。

クエストのテキストを先に進めながら、長いセリフを最後まで聞きたい場合は、TextToTalkの **Configuration → Synthesizer Settings → General** を開きます。**Read NPC Dialogue from Dialogue Window** をオンにし、**Cancel Speech on Text Advance** をオフにしてください。

**Cancel Speech on Text Advance** がオンの場合、テキストを進めるたびにTextToTalkからキャンセル通知が送られます。Megaphoneは再生中のNPCのセリフを中断し、再生待ちのNPCのセリフもすべて取り消します。

### 音量

連携後は、サイドバーのスライダーで読み上げ音声とゲーム内ボイスのバランスを調整できます。Megaphoneは設定を記憶し、FFXIVのマスター音量とボイス音量を反映しながら、声ごとの音量差も補正します。

## よくある質問

### 高性能なGPUは必要ですか？

いいえ。音声はクラウドで生成されるため、お使いのパソコンに音声モデルをダウンロードしたり、実行したりする必要はありません。

### FFXIVのパッチ適用後も使えますか？

ゲームのアップデート後は、Dalamudや各プラグインが対応するまで数日かかることがあります。特に拡張パッケージの発売直後は時間がかかる場合があります。

### Megaphoneはスクウェア・エニックスと関係がありますか？

いいえ。Megaphoneは独立したプロジェクトです。外部ツールの使用はFFXIVの利用規約に違反し、アカウントに対する措置を受ける可能性があります。

### セリフが読み上げられないのはなぜですか？

Megaphoneを二重に起動していないか、TextToTalkでMegaphoneが選択されているかを確認してください。連携できたら、新しい会話を始めてください。読み上げられなかったセリフを、後から再生することはできません。

解決しない場合は、[Discordで開発者に質問](https://discord.gg/GSEuGqAGAf)するか、[GitHubでIssueを作成](https://github.com/barrcodes/xiv-megaphone/issues)してください。

## コミュニティ

Megaphoneは個人で開発しており、多くの機能はプレイヤーの提案から生まれました。アイデアがある方や、ご自身の使い方を教えてくださる方は、ぜひ[Discordで声をかけてください](https://discord.gg/GSEuGqAGAf)。

## 開発・貢献

デスクトップアプリにはElectron、React、Vite、TypeScriptを使用しています。[Node.js](https://nodejs.org/) 20.19以降と[Bun](https://bun.sh/)をインストールしたら、リポジトリのルートで `./install.sh` または `./install.ps1` を実行してください。

以下のコマンドは `frontend/` で実行してください。

| コマンド | 内容 |
| --- | --- |
| `bun run dev` | ホットリロードを有効にして起動 |
| `bun run test` | テストを実行 |
| `bun run lint` | フォーマットとlintルールをチェック |
| `bun run build` | `build/` にコンパイル |
| `bun run build:make` | `out/make/squirrel.windows/x64/` にWindows用インストーラーを作成 |
