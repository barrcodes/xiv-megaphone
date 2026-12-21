<div align="center">
  <h1>XIV Megaphone</h1>

  <img src="frontend/art-assets/icon-wake-256.png" alt="Megaphone" width="128" />

### Hear the story you've been reading.

Bring unvoiced Final Fantasy XIV dialogue to life with natural, expressive AI voices that respond in real time. Available on Windows and Linux.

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

Windows: Download and run `xiv-megaphone-<version>.Setup.exe` from the [latest release](https://github.com/barrcodes/xiv-megaphone/releases/latest).

Linux (x86_64): Use the AppImage on a glibc-based desktop distribution.

<details>
<summary>Linux dependencies, installation and updates</summary>

#### Dependencies

The installer uses Bash, curl and Python 3. Install missing dependencies and desktop integration tools with:

```sh
# Ubuntu / Debian
sudo apt install curl python3 desktop-file-utils xdg-utils

# Fedora
sudo dnf install curl python3 desktop-file-utils xdg-utils

# Arch Linux (the Python 3 package is named "python")
sudo pacman -S --needed curl python desktop-file-utils xdg-utils
```

The AppImage also needs FUSE 2 (`libfuse.so.2`):

| Distribution | Command |
| --- | --- |
| Ubuntu 22.04 / Debian 12 | `sudo apt install libfuse2` |
| Ubuntu 24.04+ / Debian 13 | `sudo apt install libfuse2t64` |
| Fedora | `sudo dnf install fuse fuse-libs` |
| Arch Linux | `sudo pacman -S fuse2` |

On modern Ubuntu, install the library listed above rather than the older `fuse` package, which can conflict with the system's existing FUSE setup.

#### Option 1: Script Installer

The following downloads the latest published AppImage, checks its SHA-512 digest against the release update metadata, and installs it under `~/Applications`:

```sh
curl --fail --location --show-error https://raw.githubusercontent.com/barrcodes/xiv-megaphone/refs/heads/feature/linux/scripts/install-linux.sh --output /tmp/install-xiv-megaphone.sh
bash /tmp/install-xiv-megaphone.sh
rm /tmp/install-xiv-megaphone.sh
```

Launch **xiv-megaphone** from your application menu or run:

```sh
"$HOME/Applications/xiv-megaphone.AppImage"
```

#### Option 2: Manual Install

Alternatively, download `xiv-megaphone-linux-x64.AppImage` from the [Releases](../../releases) page, mark it executable with `chmod +x xiv-megaphone-linux-x64.AppImage`, and run it. The installer also sets up the application menu entry and authentication links.

#### Updating

Linux automatic updates are supported for installed AppImages. When an update is found, choose **Download Update** or **Later**. After download, choose **Restart to Update** from the prompt, application menu, or tray menu. Extracted AppImages are not automatically updated. Launch-on-startup uses the installed AppImage path.

</details>

Launch Megaphone, create an account and sign in. [Request trial credits](https://discord.gg/GSEuGqAGAf) or buy credits in the app.

### 2. Connect TextToTalk

Install [TextToTalk](https://github.com/karashiiro/TextToTalk) through the in-game Dalamud plugin manager. Version 1.39.2 and later include Megaphone.

Open TextToTalk settings, go to **Voices** and select **Megaphone** from the provider dropdown.

![Megaphone selected as the TextToTalk provider](screenshots/ttt-megaphone.png)

### 3. Talk to an NPC

Leave Megaphone running and start an unvoiced conversation. The default preset picks voices by race and gender, with assignments for beast tribes and some named NPCs.

## Make it your own

### Voices

Create a preset to give individual characters a different voice. Here I've given Alphinaud the voice of a Lalafell.

![Custom voice assignment for Alphinaud](screenshots/megaphone-voice-override.png)

### Pronunciation

Use the lexicon to teach Megaphone how to pronounce your Warrior of Light's name. You can even have NPCs call you by a nickname.

![Custom pronunciation entries in the lexicon](screenshots/megaphone-lexicon.png)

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
| `bun run package:linux` | Build an AppImage in `dist/linux/` on Linux x86_64 |

Reserve `bun run publish:linux` for releases. It publishes to GitHub.
