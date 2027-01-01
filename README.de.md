<div align="center">
  <h1>XIV Megaphone</h1>

  <img src="frontend/art-assets/icon-wake-256.png" alt="Megaphone" width="128" />

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [日本語](README.ja.md)

### Hör die Geschichte, die du bisher nur gelesen hast.

Erwecke die unvertonten Dialoge in Final Fantasy XIV mit natürlich klingenden, ausdrucksstarken KI-Stimmen zum Leben – in Echtzeit. Verfügbar für Windows.

[Zur Megaphone-Website](https://megaphone.barr.codes)

[![Unserem Discord beitreten](https://img.shields.io/badge/DISCORD%20BEITRETEN-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/GSEuGqAGAf) [![Neueste Version](https://img.shields.io/github/v/release/barrcodes/xiv-megaphone?style=for-the-badge&logo=github&label=Neueste%20Version)](https://github.com/barrcodes/xiv-megaphone/releases/latest)

Über 40.000 Anfragen zur Sprachausgabe verarbeitet

### ▶ Hör selbst rein

[<img src="screenshots/megaphone-teaser.png" alt="Den Megaphone-Teaser auf YouTube ansehen" width="640" />](https://www.youtube.com/watch?v=SIuOKiCDvGE)

</div>

Ob du deinen Augen eine Pause gönnen möchtest, in einer anderen Sprache spielst oder wissen willst, wie deine Lieblingsnebenquest mit Sprachausgabe klingt: Sprich einfach einen NPC an. Megaphone wählt für jeden NPC eine passende Stimme und beginnt mit der Wiedergabe, während die Sprache noch generiert wird. So bleibt die Sprachausgabe im Takt des Dialogs.

## Kostenlos ausprobieren

[Tritt dem Discord-Server bei](https://discord.gg/GSEuGqAGAf) und frag mich nach Testguthaben. Ich schicke es dir persönlich. Ein Kauf ist nicht nötig.

Megaphone kannst du kostenlos herunterladen. Nach der Testphase kannst du bei Bedarf Guthaben kaufen, um die Kosten der Sprachausgabe zu decken.

## Erste Schritte

Du brauchst FFXIV und [XIVLauncher](https://goatcorp.github.io/) mit Dalamud.

### 1. Megaphone installieren

Lade `xiv-megaphone-<version>.Setup.exe` von der Seite der [neuesten Version](https://github.com/barrcodes/xiv-megaphone/releases/latest) herunter und führe die Datei aus.

Starte Megaphone, erstelle ein Konto und melde dich an. [Fordere Testguthaben an](https://discord.gg/GSEuGqAGAf) oder kaufe Guthaben in der App.

### 2. TextToTalk verbinden

Installiere [TextToTalk](https://github.com/karashiiro/TextToTalk) über die Dalamud-Pluginverwaltung im Spiel. Ab Version 1.39.2 unterstützt TextToTalk Megaphone.

Öffne in den TextToTalk-Einstellungen den Bereich **Voices** und wähle **Megaphone** im Dropdown-Menü für den Anbieter aus.

![Megaphone als Anbieter in TextToTalk ausgewählt](screenshots/ttt-megaphone.png)

### 3. Mit einem NPC sprechen

Lass Megaphone geöffnet und beginne ein unvertontes Gespräch. Megaphone wählt Stimmen anhand von Volk und Geschlecht aus. Für Freundesvölker und bestimmte namentlich bekannte NPCs gibt es feste Zuordnungen.

## Megaphone anpassen

Öffne **Sprachausgabe** und wähle **Charakterstimmen**, um einem Charakter eine andere Stimme zu geben. Hör dir eine Vorschau an, um die passende Stimme zu finden.

![Reiter Charakterstimmen mit zugewiesenen Stimmen und Schaltflächen für Hörproben](screenshots/megaphone-voice-override.png)

Im **Aussprachewörterbuch** kannst du Megaphone beibringen, wie unbekannte Wörter oder Namen ausgesprochen werden, etwa der Name deines Kriegers oder deiner Kriegerin des Lichts.

![Reiter Aussprachewörterbuch mit benutzerdefinierten Aussprache-Einträgen](screenshots/megaphone-lexicon.png)

Unter **Allgemein** kannst du auch die **Sprechgeschwindigkeit** einstellen. Deine Einstellungen zur Sprachausgabe sind an dein Konto gebunden und stehen dir auch auf anderen Computern zur Verfügung.

Wenn du längeren Questdialogen weiter zuhören möchtest, während du den Text weiterklickst, deaktiviere in TextToTalk unter **Configuration → Synthesizer Settings → General** die Option **Cancel Speech on Text Advance**. **Read NPC Dialogue from Dialogue Window** muss dabei aktiviert sein.

Ist **Cancel Speech on Text Advance** eingeschaltet, sendet TextToTalk bei jedem Weiterklicken einen Abbruchbefehl. Megaphone stoppt daraufhin die aktuelle NPC-Zeile und verwirft alle noch ausstehenden NPC-Zeilen.

### Lautstärke

Sobald die Verbindung steht, kannst du die generierten Stimmen mit dem Schieberegler in der Seitenleiste an die Sprachausgabe im Spiel anpassen. Megaphone merkt sich deine Einstellung, berücksichtigt die Gesamt- und Stimmenlautstärke von FFXIV und gleicht Lautstärkeunterschiede zwischen Stimmen aus.

## Häufige Fragen

### Brauche ich eine leistungsstarke Grafikkarte?

Nein. Die Sprachausgabe wird in der Cloud generiert. Du musst kein Stimmenmodell herunterladen oder auf deinem PC ausführen.

### Funktioniert Megaphone nach einem FFXIV-Patch?

Nach einem Spielupdate kann es ein paar Tage dauern, bis Dalamud und seine Plugins wieder kompatibel sind, vor allem nach der Veröffentlichung einer Erweiterung.

### Hat Megaphone etwas mit Square Enix zu tun?

Nein. Megaphone ist ein unabhängiges Projekt. Die Verwendung von Drittanbieter-Tools verstößt gegen die Nutzungsbedingungen von FFXIV und kann dein Konto gefährden.

### Warum höre ich keinen Dialog?

Prüfe, ob nur eine Instanz von Megaphone läuft und in TextToTalk Megaphone ausgewählt ist. Beginne nach dem Verbinden ein neues Gespräch. Megaphone kann verpasste Zeilen nicht nachträglich vorlesen.

Klappt es immer noch nicht? [Frag mich auf Discord](https://discord.gg/GSEuGqAGAf) oder [erstelle ein Issue auf GitHub](https://github.com/barrcodes/xiv-megaphone/issues).

## Community

Ich entwickle Megaphone allein, und viele Funktionen sind aus Vorschlägen von Spielerinnen und Spielern entstanden. Wenn du eine Idee hast oder erzählen möchtest, wie du Megaphone nutzt, [schreib mir gern auf Discord](https://discord.gg/GSEuGqAGAf).

## Entwicklung und Mitarbeit

Die Desktop-App verwendet Electron, React, Vite und TypeScript. Installiere [Node.js](https://nodejs.org/) ab Version 20.19 und [Bun](https://bun.sh/) und führe dann `./install.sh` oder `./install.ps1` im Hauptverzeichnis des Repositorys aus.

Führe diese Befehle in `frontend/` aus:

| Befehl | Ergebnis |
| --- | --- |
| `bun run dev` | Startet die App mit Hot Reload |
| `bun run test` | Führt die Tests aus |
| `bun run lint` | Prüft die Formatierung und die Lint-Regeln |
| `bun run build` | Kompiliert in das Verzeichnis `build/` |
| `bun run build:make` | Erstellt das Windows-Installationsprogramm in `out/make/squirrel.windows/x64/` |
