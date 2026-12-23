# Premiers pas

*[English](../en/getting-started.md)*

## Créer un compte

Sur la page d'accueil de Feuillet, choisissez **Créer un compte** et donnez
un nom d'utilisateur, un mot de passe et, si vous le voulez, une adresse
courriel : un lien envoyé à cette adresse la confirme, et elle servira si
vous oubliez votre mot de passe (voir [Compte](compte.md)). Le compte
existe dans votre navigateur et sur le serveur de Feuillet : en vous
connectant sur un autre appareil avec le même nom et le même mot de passe,
vous retrouvez vos projets.

Une **session invitée** permet d'essayer Feuillet sans compte, mais elle n'a
pas de compte sur le serveur : on ne peut ni y être invité ni partager par
invitation. Ses propres projets ne se compilent pas sur
le serveur, mais dans le navigateur; un projet ouvert par le lien de son
propriétaire, si.

Selon le serveur, créer un compte peut demander une invitation : à un
projet, ou un lien de son administrateur; ou une adresse courriel d'un
domaine qu'il accepte, à laquelle il envoie un lien.

## La liste des projets

La colonne de gauche classe les projets : **Tous les projets**, **Mes
projets**, **Partagés avec moi**, **Archivés** et **Corbeille**. Chaque
carte dit quand le projet a été modifié en dernier, et par
qui (« par vous » pour vous-même), d'après sa dernière version. Elle offre
aussi :

- **Ouvrir**;
- **Faire une copie**, qui crée un projet à vous avec les mêmes documents et
  fichiers, sans la discussion ni les versions;
- **Télécharger le PDF** d'un projet LaTeX : Feuillet le compile aussitôt
  avec TeX Live, son document principal, son moteur et sa version de TeX
  Live, puis télécharge le PDF à son nom;
- **Archiver**, pour ranger un projet sans le supprimer;
- **Mettre à la corbeille**, d'où on peut le **Restaurer** ou le
  **Supprimer définitivement**. Supprimer définitivement un de vos projets
  l'efface aussi du serveur, pour ses collaborateurs également;
- pour un projet partagé avec vous, **Quitter le projet**
  (voir [Collaborer](collaborer.md)).

Les étiquettes données aux projets (dans **Modifier le projet**) filtrent la
liste. Chaque étiquette peut avoir une couleur : le
bouton palette à côté de **Toutes les étiquettes** en propose neuf, une
autre au choix, ou aucune. Les couleurs suivent votre compte sur vos autres
appareils.

### Nouveau projet

**Nouveau projet** propose des modèles : vide, exemple, article, livre,
lettre, devoir, affiche, présentation, rapport, thèse, CV. Le projet compile
avec TeX Live dès sa création.

### Depuis un dossier de l'ordinateur

**Nouveau projet depuis un dossier** (l'icône de dossier à côté de
**Nouveau projet**, ou **Partir d'un dossier** dans la fenêtre **Nouveau
projet**) fait un projet d'un dossier de votre ordinateur en une étape,
avec ses sous-dossiers, comme TeXstudio ouvre un dossier. Le projet prend le
nom du dossier. On peut aussi déposer le dossier sur la liste des projets.
Ce qu'une compilation a écrit à côté d'un fichier `.tex` (`main.aux`,
`main.log`, `main.pdf`...) reste sur l'ordinateur : Feuillet compile de
nouveau. Le `.bbl` et l'index suivent les sources, comme le PDF d'une figure
compilée à part (`figures/schema.tex`) que vos documents affichent.

- Dans Chrome et Edge, le projet reste lié au dossier, dans les deux sens :
  ce que vous modifiez dans Feuillet s'enregistre dans le dossier, et ce que
  vous modifiez dans le dossier avec un autre éditeur revient dans Feuillet
  quand vous revenez à l'onglet. Le lien vaut pour ce navigateur; le nom du
  dossier, en bas de l'éditeur, le montre, et devient rouge quand le
  navigateur redemande l'accès. **Ouvrir un dossier du disque**, en haut des
  fichiers d'un projet, lie de même un projet existant à un dossier.
- Firefox et Safari ne laissent pas une page écrire dans un dossier : le
  projet reçoit une copie du dossier, comme quand on dépose un dossier dans
  tout navigateur. Pour enregistrer vos modifications dans le dossier,
  **Modifications pour** (suivi du nom du dossier), en bas de l'éditeur,
  télécharge seulement les fichiers modifiés depuis l'importation ou le
  dernier téléchargement : un seul fichier tel quel, à enregistrer à sa
  place, ou plusieurs dans une archive `.zip`, avec leurs chemins, à
  décompresser dans le dossier en remplaçant ses fichiers (`unzip -o`). Il
  dit aussi quels fichiers ne sont plus dans le projet. Ce navigateur s'en
  souvient pour ce dossier. Si un téléchargement n'est pas arrivé jusqu'au
  dossier, cliquez de nouveau : quand rien n'a changé depuis, **Tout
  télécharger de nouveau** redonne toutes les modifications depuis
  l'importation. Un fichier seul se télécharge aussi par le menu
  ⋮ de l'arborescence (**Télécharger**); `git pull` dans le clone du projet
  (voir [Git](git.md)) ou l'archive `.zip` du projet donnent tout le projet.
  Dans Firefox, « Toujours demander où enregistrer les fichiers »
  (Paramètres, Général) laisse choisir le dossier à chaque téléchargement.

### Importer

**Importer** crée un projet à partir :

- d'un dossier de l'ordinateur (voir plus haut);
- d'une archive `.zip`, par exemple un projet téléchargé d'un autre éditeur en ligne;
- d'un dépôt GitHub, GitLab, Gitea ou Forgejo (voir aussi [GitHub](github.md));
- d'une adresse web (dépôt ou archive);
- de la galerie de modèles (articles, présentations, lettres, CV…);
- d'un fichier Markdown (`.md`), ou d'une archive `.zip` qui en contient un
  et ses images : Pandoc, sur le
  serveur de Feuillet, en fait un document LaTeX (`main.tex`, à côté du
  Markdown), dans sa langue, avec son titre, ses sections, l'emphase, les
  listes, les liens, les tableaux, les mathématiques et les images. Pour les
  comptes;
- d'un document Word (`.docx`) : voir ci-dessous;
- d'un PDF : voir plus bas.

### Depuis un document Word

**Depuis un document Word** fait un projet LaTeX d'un document Word
(`.docx`). Pandoc, sur le serveur de Feuillet, le convertit en `main.tex`, à
côté du document, qui reste dans le projet : l'exportation en Word en reprend
les styles. Un texte LibreOffice (`.odt`) s'importe une fois enregistré au
format Word. Le document LaTeX garde :

- le titre, les sections (numérotées si Word les numérotait, y compris à la
  main : « 1.2 Contexte » devient `\subsection{Contexte}`), les listes, les
  notes de bas de page, les tableaux, les équations de Word, en LaTeX, et la
  langue du document;
- les images, dans le dossier `images`, à leur largeur dans la page; les
  dessins de Word (EMF, WMF) deviennent des PDF. Une image suivie ou précédée
  de sa légende (« Figure 1 : … », ou le style Légende) devient une figure,
  et un tableau sa légende, sans le numéro, que LaTeX donne;
- la table des matières, en `\tableofcontents`, et celle des figures ou des
  tableaux;
- les citations Zotero et Mendeley, en citations biblatex (`\autocite`),
  leurs références dans `references.bib`, avec le style biblatex le plus
  proche de celui du document (APA, auteur-année, numérique, en notes…);
  la bibliographie se place là où Word l'avait;
- les commentaires, avec leurs réponses, et s'ils étaient résolus, en
  commentaires de Feuillet; les modifications suivies en suggestions, à
  accepter ou refuser comme les autres (voir [Collaborer](collaborer.md)).

Ce que LaTeX ne peut pas reprendre (les graphiques et les SmartArt de Word,
une image dans un autre format) est signalé dans un commentaire en tête de
`main.tex`. La mise en page de Word (polices, marges, couleurs) n'est pas
reprise : c'est celle de LaTeX. Pour les comptes.

### Depuis un PDF

**Depuis un PDF** fait un projet LaTeX d'un PDF dont vous n'avez plus la
source. [MinerU](https://github.com/opendatalab/MinerU), un logiciel libre
qui tourne sur le serveur de Feuillet, en lit les pages; le PDF ne va à aucun
autre service, et le serveur l'efface une fois lu. Il reste dans le projet, à
côté du document LaTeX, où une ligne de commentaire marque le début de chaque
page. Le document LaTeX a :

- le titre, les auteurs, le résumé, les sections et les listes;
- les formules, en LaTeX, numérotées comme dans le PDF;
- les tableaux, et les figures, en images dans le dossier `figures`, avec
  leurs légendes;
- les notes de bas de page, à leur appel;
- la bibliographie, en `thebibliography`, et les renvois du texte
  (« équation (2) », « figure 1 », « [3] ») en `\eqref`, `\ref` et `\cite`.

C'est un point de départ, **à relire à côté du PDF** :

- une formule peut être mal lue sans que rien ne le signale : le document
  compile quand même. Vérifiez-les toutes; celles que MinerU n'a pas données
  entières restent en texte, dans un cadre;
- un PDF ne contient ni les commandes de l'auteur, ni ses environnements
  (théorèmes, algorithmes), ni son fichier `.bib` : les théorèmes et les
  algorithmes deviennent du texte;
- la mise en page (colonnes, polices, marges) n'est pas reprise;
- les pages numérisées sont moins sûres, l'écriture manuscrite encore moins.

La lecture prend de 15 à 35 secondes par page, et les PDF passent un à la
fois : laissez la fenêtre ouverte, la fermer arrête l'importation. 40 pages au
plus à la fois, et 50 Mo : pour un livre, choisissez les pages. Pour les
comptes, si le serveur l'offre.

### Ouvrir dans Feuillet

Un lien ou un formulaire d'une autre page crée un projet dans Feuillet.
L'adresse est celle du serveur suivie de `/docs`
(`https://feuillet.exemple.org/docs`), avec ces champs :

- `snip_uri` : l'adresse d'un fichier (`.tex`, `.bib`, image…) ou d'une
  archive `.zip`, ou une adresse `data:`. Plusieurs fichiers :
  `snip_uri[]=…&snip_uri[]=…`;
- `snip` ou `encoded_snip` : du code LaTeX, tel quel ou encodé
  (`encodeURIComponent`). Sans `\documentclass`, il est placé dans un
  préambule simple (article 12 pt, `amsmath`, `tikz`);
- `snip_name` (ou `snip_name[]`) : le nom de chaque fichier, dans l'ordre;
- `engine` : `pdflatex`, `latex_dvipdf` (le moteur LaTeX), `xelatex` ou
  `lualatex`;
- `main_document` : le document principal;
- `visual_editor=true` : propose l'éditeur visuel.

Le lien se suit en GET; un formulaire s'envoie en POST
(`application/x-www-form-urlencoded`, jusqu'à 10 Mo). Feuillet montre les
fichiers et leur provenance, et ne crée le projet que si vous le demandez;
sans compte ouvert, il demande d'abord de se connecter. Le serveur
télécharge les fichiers des autres sites pour votre compte, comme l'ajout
d'un fichier **Depuis une URL externe**. Il garde la demande 30
minutes, en mémoire seulement : passé ce délai, rouvrez le lien.

Pour un dépôt GitHub public, ce badge ouvre une copie du dépôt (remplacez
`feuillet.exemple.org` par l'adresse du serveur et `PROPRIETAIRE/DEPOT` par
le dépôt) :

```markdown
[![Ouvrir dans Feuillet](https://feuillet.exemple.org/badges/ouvrir-dans-feuillet.svg)](https://feuillet.exemple.org/docs?snip_uri=https://github.com/PROPRIETAIRE/DEPOT/archive/HEAD.zip)
```

Le badge anglais est `badges/open-in-feuillet.svg`. Pour garder le projet
lié au dépôt et y pousser vos changements, importez plutôt le dépôt depuis
GitHub (voir [GitHub](github.md)).
