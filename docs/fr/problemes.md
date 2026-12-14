# Problèmes fréquents

*[English](../en/troubleshooting.md)*

Ce qui coince le plus souvent, et quoi faire. La recherche, en haut du
guide, trouve aussi les autres sujets.

## Compiler

### Le projet ne compile pas

Le **Journal** liste les erreurs avec leur fichier et leur ligne; un clic
mène à la ligne, et une explication dit, sous chaque erreur fréquente, ce
que TeX n'a pas compris et comment corriger (voir [Comprendre une
erreur](compiler.md#comprendre-une-erreur)). Si l'erreur vient d'un paquet
que pdfLaTeX ne compile pas (`fontspec`, `unicode-math`…), le Journal offre
**Compiler avec XeLaTeX**. Si rien ne change après une correction,
**Vider le cache et compiler**, dans le menu de compilation, repart de zéro.

### Les citations affichent « ? »

La bibliographie se fait d'elle-même, BibTeX ou Biber compris, en autant de
passes qu'il faut : une citation qui reste un « ? » vient le plus souvent
d'une clé qu'aucun `.bib` du projet ne donne. Ouvrez le `.bib` : ces clés
sont listées au-dessus de ses fiches, avec **Ajouter son entrée**, et une
clé qui ne diffère d'une entrée que par la casse s'y corrige (voir [Les
citations](editeur.md#les-citations)).

### La compilation s'arrête au bout de trois minutes

Le Journal dit alors « Compilation stopped after 180 seconds ». Sur un
serveur Feuillet, chaque compilation est limitée dans le temps (trois
minutes par défaut, réglées par son administrateur). Le **mode de
compilation** rapide (brouillon), dans le menu de compilation, dessine les
images comme des cadres et va plus vite.

## Hors ligne

### Feuillet ne s'ouvre pas sans connexion

Il faut l'avoir installé dans le navigateur, connecté : **Paramètres**,
**Connectivité**, **Mode hors ligne**, **Installer** (voir [Installer
Feuillet dans le navigateur](hors-ligne.md#installer-feuillet-dans-le-navigateur)).

### Hors ligne, le projet ne compile pas

**Préparer la compilation hors ligne**, dans le menu de compilation, avant
de partir : il télécharge le compilateur du navigateur et les paquets dont
ce projet a besoin. Refaites-le pour chaque projet, et après avoir ajouté
un paquet (voir [Compiler hors ligne](hors-ligne.md#compiler-hors-ligne)).
Avec TeX Live installé sur votre ordinateur, Feuillet peut aussi s'en
servir (voir [Compiler avec votre propre
TeX Live](hors-ligne.md#compiler-avec-votre-propre-tex-live)).

### Le serveur de compilation de l'ordinateur ne répond pas

Quand il ne répond pas après l'installation, le script le dit, avec la
commande qui montre son journal. Relancer la commande d'installation le
réinstalle et le redémarre (voir [L'installer](hors-ligne.md#linstaller)).

## Collaborer

### Mes modifications n'arrivent pas chez mes collaborateurs

L'indicateur en haut de l'éditeur affiche **Collab** quand la
collaboration en direct fonctionne, **Hors ligne** sinon. Hors ligne, vos
modifications restent dans le navigateur et partent au retour de la
connexion; rien n'est perdu. S'il reste hors ligne alors que la connexion
est revenue, rechargez la page.

### L'invitation n'est pas arrivée

Feuillet envoie lui-même l'invitation si le courriel de votre compte est
confirmé, et si le serveur envoie des courriels; sinon, il ouvre votre
logiciel de courriel avec l'invitation, à envoyer vous-même. **Renvoyer**,
dans **Partager**, l'envoie de nouveau; inviter par le nom du compte, s'il
en a un, fait apparaître le projet dans sa liste sans courriel (voir
[Inviter des personnes](collaborer.md#inviter-des-personnes)).

### Je ne peux pas inviter, ou le projet ne se compile pas sur le serveur

Une session invitée n'a pas de compte sur le serveur : elle ne peut ni
inviter ni être invitée, et ses propres projets se compilent dans le
navigateur. Créez un compte (voir [Créer un
compte](demarrer.md#créer-un-compte)).

### Un onglet propose de recharger la page

Une nouvelle version de Feuillet a été publiée : **Recharger** enregistre
les documents ouverts, puis ouvre la nouvelle version.

## Compte

### Je ne retrouve pas mes projets sur un autre appareil

Connectez-vous avec le même nom et le même mot de passe : la liste de vos
projets, les projets eux-mêmes et vos préférences suivent le compte (voir
[Plusieurs appareils](compte.md#plusieurs-appareils)). Les projets d'une
session invitée restent dans le navigateur où ils ont été créés.

### J'ai oublié mon mot de passe

**Mot de passe oublié?**, sur la page de connexion, envoie un lien à
l'adresse confirmée du compte, ou accepte un code de récupération. Ces
deux moyens se préparent à l'avance, dans le profil (voir [Mot de passe
oublié](compte.md#mot-de-passe-oublié)). Après coup, vos autres appareils
devront se reconnecter, et Claude devra être connecté de nouveau.

## Fichiers, GitHub et Claude

### Le projet lié à un dossier ne s'y enregistre pas

Seuls Chrome et Edge laissent une page écrire dans un dossier. Dans Firefox
et Safari, le projet reçoit une copie du dossier, et **Modifications pour**,
en bas de l'éditeur, télécharge les fichiers modifiés pour les remettre
dans le dossier (voir [Depuis un dossier de
l'ordinateur](demarrer.md#depuis-un-dossier-de-lordinateur)).

### GitHub refuse le jeton, ou le fichier de compilation

Un jeton expiré ou révoqué se remplace par **Changer de jeton**. Pour
compiler sur GitHub à chaque envoi, le jeton doit avoir la portée
**workflow** en plus de **repo** (voir [Compiler sur GitHub à chaque
envoi](github.md#compiler-sur-github-à-chaque-envoi)).

### Claude ne voit plus mes projets

Après un changement de mot de passe, oublié ou non, les assistants perdent
leur accès :
connectez Claude de nouveau (voir [Connecter
Claude](claude.md#connecter-claude)). Il faut un compte sur le serveur;
une session invitée n'en a pas.

### Un mot correct est souligné comme une faute

Clic droit, **Ajouter au dictionnaire**. Si la langue n'est pas la bonne,
**Paramètres**, **Vérification orthographique** en impose une (voir
[L'orthographe](editeur.md#lorthographe)).
