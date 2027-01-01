<div align="center">
  <h1>XIV Megaphone</h1>

  <img src="frontend/art-assets/icon-wake-256.png" alt="Megaphone" width="128" />

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [日本語](README.ja.md)

### Hear the story you've been reading.

Bring unvoiced Final Fantasy XIV dialogue to life with natural, expressive AI voices that respond in real time. Available on Windows.

[Visit the Megaphone website](https://megaphone.barr.codes)

  [![Join our Discord](https://img.shields.io/badge/JOIN%20DISCORD-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/GSEuGqAGAf) [![Latest Release](https://img.shields.io/github/v/release/barrcodes/xiv-megaphone?style=for-the-badge&logo=github&label=Latest%20Release)](https://github.com/barrcodes/xiv-megaphone/releases/latest)

40,000+ speech requests processed

### ▶ Hear it for yourself

[<img src="screenshots/megaphone-teaser.png" alt="Watch the Megaphone teaser on YouTube" width="640" />](https://www.youtube.com/watch?v=SIuOKiCDvGE)

</div>

Whether you're giving your eyes a break, playing in a second language, or wondering what your favorite side quest sounds like, just start a conversation. Megaphone picks a voice for each NPC and streams speech as it's generated, so it can keep up with the dialogue.

## Try it free

[Join the Discord](https://discord.gg/GSEuGqAGAf) and ask me for trial credits. I send them out personally. No purchase required.

Megaphone is free to download. After the trial, buy credits as you go to cover the cost of generating speech.

## Getting started

You'll need FFXIV and [XIVLauncher](https://goatcorp.github.io/) with Dalamud.

### 1. Install Megaphone

Download and run `xiv-megaphone-<version>.Setup.exe` from the [latest release](https://github.com/barrcodes/xiv-megaphone/releases/latest).

Launch Megaphone, create an account and sign in. [Request trial credits](https://discord.gg/GSEuGqAGAf) or buy credits in the app.

### 2. Connect TextToTalk

Install [TextToTalk](https://github.com/karashiiro/TextToTalk) through the in-game Dalamud plugin manager. Version 1.39.2 and later include Megaphone.

Open TextToTalk settings, go to **Voices** and select **Megaphone** from the provider dropdown.

![Megaphone selected as the TextToTalk provider](screenshots/ttt-megaphone.png)

### 3. Talk to an NPC

Leave Megaphone running and start an unvoiced conversation. Megaphone picks voices by race and gender, with assignments for beast tribes and some named NPCs.

## Make it your own

Open **Speech Settings** and select **Voice Changes** to give a character a
different voice. Try a preview before deciding what suits them.

![Voice Changes tab with character voice assignments and preview buttons](screenshots/megaphone-voice-override.png)

Use the **Lexicon** to teach Megaphone how to pronounce unfamiliar words or
names, like your Warrior of Light's name.

![Lexicon tab with custom pronunciation entries](screenshots/megaphone-lexicon.png)

You can also adjust the speaking rate under **General**. Your speech settings
follow your account across computers.

For long quest dialogue queues, TextToTalk has a **Cancel Speech on Text
Advance** option under **Configuration → Synthesizer Settings → General** (with
**Read NPC Dialogue from Dialogue Window** enabled). Turn this option **off**
to keep listening while you advance quest text. When it is on, TextToTalk sends
a cancel as you advance; Megaphone clears the current NPC line and its pending
NPC queue when that cancel arrives.

### Volume

Once connected, use the sidebar slider to balance generated speech with in-game voice acting. Megaphone remembers your setting, follows FFXIV's master and voice volumes, and adjusts for differences in loudness between voices.

## FAQ

### Do I need a powerful GPU?

No. Speech is generated in the cloud, so there's no voice model to download or run on your PC.

### Will it work after an FFXIV patch?

After a game patch, Dalamud and its plugins may need a few days to catch up, especially after an expansion launch.

### Is Megaphone affiliated with Square Enix?

No. Megaphone is an independent project. Using third-party tools violates FFXIV's terms of service and can put your account at risk.

### Why am I not hearing dialogue?

Check that only one copy of Megaphone is running and that TextToTalk has Megaphone selected. Start a new conversation once connected. Megaphone can't replay missed lines.

Still stuck? [Ask me on Discord](https://discord.gg/GSEuGqAGAf) or [open an issue](https://github.com/barrcodes/xiv-megaphone/issues).

## Community

I'm a solo developer, and many of Megaphone's features started as suggestions from players. If you have an idea or want to tell me how you use it, [I'd love to hear from you on Discord](https://discord.gg/GSEuGqAGAf).

## Development and contributing

The desktop app uses Electron, React, Vite and TypeScript. Install [Node.js](https://nodejs.org/) 20.19+ and [Bun](https://bun.sh/), then run `./install.sh` or `./install.ps1` from the repository root.

Run these commands from `frontend/`:

| Command | Result |
| --- | --- |
| `bun run dev` | Launch with hot reload |
| `bun run test` | Run tests |
| `bun run lint` | Check formatting and lint rules |
| `bun run build` | Compile to `build/` |
| `bun run build:make` | Create the Windows installer in `out/make/squirrel.windows/x64/` |
