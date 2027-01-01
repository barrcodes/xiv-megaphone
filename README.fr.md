<div align="center">
  <h1>XIV Megaphone</h1>

  <img src="frontend/art-assets/icon-wake-256.png" alt="Megaphone" width="128" />

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [日本語](README.ja.md)

### L’histoire que vous lisiez prend enfin vie à voix haute.

Donnez vie aux dialogues non doublés de Final Fantasy XIV grâce à des voix naturelles et expressives, générées en temps réel par l’IA. Disponible sur Windows.

[Visiter le site de Megaphone](https://megaphone.barr.codes)

[![Rejoindre notre Discord](https://img.shields.io/badge/REJOINDRE%20DISCORD-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/GSEuGqAGAf) [![Dernière version](https://img.shields.io/github/v/release/barrcodes/xiv-megaphone?style=for-the-badge&logo=github&label=Derni%C3%A8re%20version)](https://github.com/barrcodes/xiv-megaphone/releases/latest)

Plus de 40 000 demandes de synthèse vocale traitées

### ▶ Écoutez par vous-même

[<img src="screenshots/megaphone-teaser.png" alt="Voir la bande-annonce de Megaphone sur YouTube" width="640" />](https://www.youtube.com/watch?v=SIuOKiCDvGE)

</div>

Envie de reposer vos yeux, de jouer dans une autre langue ou de découvrir votre quête secondaire préférée en version doublée ? Il suffit de parler à un PNJ. Megaphone choisit une voix pour chaque personnage et lit ses répliques à mesure qu’elles sont générées, pour suivre le rythme du dialogue.

## Essayer gratuitement

[Rejoignez le serveur Discord](https://discord.gg/GSEuGqAGAf) et demandez-moi des crédits d’essai. Je vous les enverrai moi-même. Aucun achat n’est nécessaire.

Le téléchargement de Megaphone est gratuit. Après l’essai, achetez des crédits selon vos besoins pour couvrir les frais de synthèse vocale.

## Premiers pas

Vous aurez besoin de FFXIV et de [XIVLauncher](https://goatcorp.github.io/) avec Dalamud.

### 1. Installer Megaphone

Téléchargez le fichier `xiv-megaphone-<version>.Setup.exe` depuis la [page de la dernière version](https://github.com/barrcodes/xiv-megaphone/releases/latest), puis exécutez-le.

Lancez Megaphone, créez un compte et connectez-vous. [Demandez des crédits d’essai](https://discord.gg/GSEuGqAGAf) ou achetez des crédits dans l’application.

### 2. Connecter TextToTalk

Installez [TextToTalk](https://github.com/karashiiro/TextToTalk) depuis le gestionnaire de plugins Dalamud en jeu. Megaphone est pris en charge à partir de la version 1.39.2.

Dans les paramètres de TextToTalk, ouvrez **Voices** et sélectionnez **Megaphone** dans la liste déroulante des fournisseurs.

![Megaphone sélectionné comme fournisseur dans TextToTalk](screenshots/ttt-megaphone.png)

### 3. Parler à un PNJ

Laissez Megaphone ouvert et lancez une conversation non doublée. Megaphone choisit des voix selon le peuple et le genre du personnage, avec des voix attitrées pour les tribus et certains PNJ en particulier.

## Personnaliser Megaphone

Dans **Paramètres vocaux**, ouvrez **Voix des personnages** pour attribuer une autre voix à un personnage. Écoutez un aperçu pour trouver celle qui lui convient.

![Onglet Voix des personnages avec les voix attribuées et les boutons d’aperçu](screenshots/megaphone-voice-override.png)

Utilisez le **Lexique** pour indiquer à Megaphone comment prononcer certains mots ou noms, comme celui de votre Guerrier ou Guerrière de la Lumière.

![Onglet Lexique avec des entrées de prononciation personnalisées](screenshots/megaphone-lexicon.png)

Vous pouvez aussi régler la **Vitesse de lecture** dans **Général**. Vos paramètres vocaux sont associés à votre compte et vous suivent d’un ordinateur à l’autre.

Pour continuer à écouter les longs dialogues de quête tout en faisant défiler le texte, ouvrez **Configuration → Synthesizer Settings → General** dans TextToTalk. Activez **Read NPC Dialogue from Dialogue Window** et désactivez **Cancel Speech on Text Advance**.

Si **Cancel Speech on Text Advance** est activé, TextToTalk envoie une demande d’annulation chaque fois que vous avancez dans le texte. Megaphone interrompt alors la réplique du PNJ en cours et supprime toutes les répliques de PNJ en attente.

### Volume

Une fois la connexion établie, utilisez le curseur dans la barre latérale pour équilibrer les voix générées et celles du jeu. Megaphone mémorise votre réglage, tient compte du volume général et du volume des voix de FFXIV, et compense les écarts de volume entre les voix.

## Questions fréquentes

### Faut-il une carte graphique puissante ?

Non. La synthèse vocale s’effectue dans le cloud : vous n’avez aucun modèle vocal à télécharger ni à exécuter sur votre PC.

### Megaphone fonctionnera-t-il après une mise à jour de FFXIV ?

Après une mise à jour du jeu, il peut falloir quelques jours pour que Dalamud et ses plugins soient compatibles, surtout après la sortie d’une extension.

### Megaphone est-il affilié à Square Enix ?

Non. Megaphone est un projet indépendant. L’utilisation d’outils tiers enfreint les conditions d’utilisation de FFXIV et peut mettre votre compte en danger.

### Pourquoi les dialogues ne sont-ils pas lus ?

Vérifiez qu’une seule instance de Megaphone est ouverte et que Megaphone est bien sélectionné dans TextToTalk. Une fois la connexion établie, lancez une nouvelle conversation. Megaphone ne peut pas rejouer les répliques déjà passées.

Le problème persiste ? [Écrivez-moi sur Discord](https://discord.gg/GSEuGqAGAf) ou [ouvrez un ticket sur GitHub](https://github.com/barrcodes/xiv-megaphone/issues).

## Communauté

Je développe Megaphone en solo, et beaucoup de ses fonctionnalités sont nées de suggestions de la communauté. Si vous avez une idée ou envie de me raconter comment vous utilisez Megaphone, [écrivez-moi sur Discord](https://discord.gg/GSEuGqAGAf) : ça me ferait plaisir d’avoir de vos nouvelles !

## Développement et contributions

L’application de bureau utilise Electron, React, Vite et TypeScript. Installez [Node.js](https://nodejs.org/) 20.19 ou supérieur et [Bun](https://bun.sh/), puis exécutez `./install.sh` ou `./install.ps1` depuis la racine du dépôt.

Exécutez les commandes suivantes depuis `frontend/` :

| Commande | Résultat |
| --- | --- |
| `bun run dev` | Lance l’application avec rechargement à chaud |
| `bun run test` | Exécute les tests |
| `bun run lint` | Vérifie le formatage et les règles de lint |
| `bun run build` | Compile dans `build/` |
| `bun run build:make` | Crée le programme d’installation Windows dans `out/make/squirrel.windows/x64/` |
