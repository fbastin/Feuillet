# Hors ligne

*[English](../en/offline.md)*

Vos projets sont gardés dans le navigateur : vous y écrivez sans connexion
comme d'habitude, et vos modifications partent vers vos collaborateurs au
retour de la connexion. La collaboration en direct, la connexion avec double
authentification et ce qui passe par le serveur (export Word, Git, GitHub)
attendent la connexion.

## Installer Feuillet dans le navigateur

Pour que Feuillet lui-même s'ouvre sans connexion, il faut l'installer dans
le navigateur, connecté : Feuillet ne garde rien sans votre accord.
**Paramètres**, **Connectivité**, **Mode hors ligne**, **Installer**
télécharge ses fichiers (environ 24 Mo); le navigateur peut vous demander
d'autoriser leur stockage persistant, pour ne pas les effacer quand l'espace
manque. Feuillet installé se met à jour à chaque nouvelle version.

Quand une nouvelle version de Feuillet est publiée, les onglets ouverts le
disent : **Recharger** enregistre les documents ouverts, puis ouvre la
nouvelle version.

## Compiler hors ligne

Hors ligne, un projet qui se compile sur TeX Live se compile dans le
navigateur (BusyTeX, TeX Live 2026), avec le même moteur; le pied de page
affiche alors **LaTeX (hors ligne, dans le navigateur)**. De retour en
ligne, il se compile de nouveau sur TeX Live. Rien ne change pour vos
collaborateurs.

**Préparer la compilation hors ligne**, dans le menu de compilation (la
flèche à côté du bouton de compilation), dit d'abord ce qu'il téléchargera,
et attend votre accord :

- Feuillet lui-même, s'il n'est pas encore installé;
- BusyTeX, le compilateur qui s'exécute dans le navigateur (environ 45 Mo),
  avec ses paquets (environ 200 Mo avec TeX Live Recommended, le **Paquet
  préchargé BusyTeX** par défaut des paramètres de compilation);
- les paquets dont ce projet a besoin en plus (le français de `babel`, par
  exemple), du serveur TeX Live de Feuillet, par une compilation d'essai
  dans le navigateur.

Le menu affiche ensuite **Prêt pour la compilation hors ligne**. BusyTeX et
ses paquets valent pour tous vos projets; la compilation d'essai, pour ce
projet seulement : refaites-la pour chaque projet dont vous aurez besoin
hors ligne, et après y avoir ajouté un paquet. Un projet non préparé essaie
quand même de se compiler hors ligne; si cela échoue, le journal dit
pourquoi.

Si TeX Live est installé sur votre ordinateur, Feuillet peut s'en servir au
lieu de BusyTeX, par son serveur de compilation installé sur l'ordinateur
(section suivante). Hors ligne, et quand le serveur de Feuillet ne répond
pas, les projets s'y compilent; préparer la compilation hors ligne n'installe
alors que Feuillet lui-même.

## Compiler avec votre propre TeX Live

Le serveur de compilation de Feuillet peut aussi tourner sur votre
ordinateur, avec le TeX Live qui y est installé : hors ligne, et quand le
serveur de Feuillet ne répond pas, les projets s'y compilent. Il faut TeX
Live (ou MiKTeX sous Windows) avec `latexmk`, et Node.js 20 ou plus récent;
Pandoc aussi, pour Word, et Ghostscript pour ses figures.

### L'installer

**Paramètres**, **Connectivité**, **Mode hors ligne**, **TeX Live de cet
ordinateur** donne la commande qui l'installe, à copier dans un terminal
sous Linux et macOS :

```
curl -fsSL https://feuillet.exemple.org/local-texlive/feuillet-texlive.sh | sh -s -- https://feuillet.exemple.org
```

et dans PowerShell sous Windows :

```
& ([scriptblock]::Create((irm https://feuillet.exemple.org/local-texlive/feuillet-texlive.ps1))) https://feuillet.exemple.org
```

Le script (**Lire le script**) dit ce qu'il installera et attend votre
accord. Il ne demande pas de droits d'administrateur et n'installe que :

- le serveur et la bibliothèque `ws`, dans `~/.local/share/feuillet-texlive`
  (`%LOCALAPPDATA%\feuillet-texlive` sous Windows);
- ce qui le lance à l'ouverture de votre session : un service systemd sous
  Linux (`~/.config/systemd/user/feuillet-texlive.service`), launchd sous
  macOS (`~/Library/LaunchAgents/org.feuillet.texlive.plist`), sous Windows
  une valeur **Feuillet TeX Live** de la clé `Run` de votre compte, qui le
  lance sans fenêtre.

Avec MiKTeX, `latexmk` a besoin de Perl (Strawberry Perl), et MiKTeX doit
installer les paquets manquants sans demander : le serveur, sans fenêtre,
ne peut pas répondre à sa question. Le script le vérifie et le dit.

Le serveur écoute sur `127.0.0.1:7045`, pour les pages de Feuillet
seulement. Relancer la commande le met à jour. Ensuite, dans le même
panneau, **Utiliser le TeX Live de cet ordinateur** vérifie qu'il répond et
s'en sert : le panneau dit alors quelle année de TeX Live il a. Votre
navigateur peut vous demander de laisser Feuillet joindre votre ordinateur.

### Ne plus l'utiliser

**Ne plus l'utiliser** revient à BusyTeX hors ligne. La commande que donne
alors le panneau retire le serveur et son service, après avoir dit ce
qu'elle retire :

```
curl -fsSL https://feuillet.exemple.org/local-texlive/feuillet-texlive.sh | sh -s -- --uninstall
```

(sous Windows, la même commande PowerShell, terminée par `-Uninstall`).

Node.js et TeX Live restent. Le port 7045 pris, `FEUILLET_TEXLIVE_PORT=7046`
avant `sh` en choisit un autre (sous Windows,
`$env:FEUILLET_TEXLIVE_PORT = 7046` avant la commande) : donnez alors
`ws://127.0.0.1:7046/` comme **Serveur TeX Live de cet ordinateur**
(**Paramètres**, **Compilation**).

### Le lancer vous-même

Ce serveur ne demande pas de compte : une session invitée compile aussi avec
lui. Feuillet lui envoie `feuillet.sty`, si le projet n'en a pas sa propre
copie. Vous pouvez aussi le lancer vous-même :

```
git clone https://github.com/fbastin/Feuillet.git
cd Feuillet/server/texlive
npm ci --omit=dev
HOST=127.0.0.1 ALLOWED_ORIGINS=https://feuillet.exemple.org node server.js
```

puis donnez `ws://127.0.0.1:7045/` comme **Serveur TeX Live de cet
ordinateur**.

`ALLOWED_ORIGINS` ne laisse que Feuillet s'y connecter. Les documents n'y
lisent que leurs propres fichiers et ceux de TeX Live (ni chemin absolu, ni
rien au-dessus du dossier du document principal), et n'y lancent pas de
programmes : `\write18` y est restreint, comme dans une installation de TeX
Live ordinaire.

## Tout retirer

Tout se retire au même endroit : **Paramètres**, **Connectivité**, **Mode
hors ligne**, **Désinstaller** pour Feuillet, **Retirer** pour BusyTeX et
ses paquets. Vos projets restent dans le navigateur.
