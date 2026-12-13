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
invitation. Comme sur Overleaf, ses propres projets ne se compilent pas sur
le serveur, mais dans le navigateur; un projet ouvert par le lien de son
propriétaire, si.

Selon le serveur, créer un compte peut demander une invitation : à un
projet, ou un lien de son administrateur; ou une adresse courriel d'un
domaine qu'il accepte, à laquelle il envoie un lien.

## La liste des projets

La colonne de gauche classe les projets : **Tous les projets**, **Mes
projets**, **Partagés avec moi**, **Archivés** et **Corbeille**. Comme sur
Overleaf, chaque carte dit quand le projet a été modifié en dernier, et par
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
liste. Comme sur Overleaf, chaque étiquette peut avoir une couleur : le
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
nouveau. Le `.bbl` et l'index suivent les sources.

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
  souvient pour ce dossier. Un fichier seul se télécharge aussi par le menu
  ⋮ de l'arborescence (**Télécharger**); `git pull` dans le clone du projet
  (voir [Git](git.md)) ou l'archive `.zip` du projet donnent tout le projet.
  Dans Firefox, « Toujours demander où enregistrer les fichiers »
  (Paramètres, Général) laisse choisir le dossier à chaque téléchargement.

### Importer

**Importer** crée un projet à partir :

- d'un dossier de l'ordinateur (voir plus haut);
- d'une archive `.zip`, par exemple un projet téléchargé d'Overleaf;
- d'un dépôt GitHub, GitLab, Gitea ou Forgejo (voir aussi [GitHub](github.md));
- d'une adresse web (dépôt ou archive);
- de la galerie de modèles de TeXlyre;
- d'un fichier Markdown (`.md`), ou d'une archive `.zip` qui en contient un
  et ses images, comme « Import Markdown » d'Overleaf : Pandoc, sur le
  serveur de Feuillet, en fait un document LaTeX (`main.tex`, à côté du
  Markdown), dans sa langue, avec son titre, ses sections, l'emphase, les
  listes, les liens, les tableaux, les mathématiques et les images. Pour les
  comptes;
- d'un document Word (`.docx`), comme l'import de documents Word
  d'Overleaf : voir ci-dessous.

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

### Ouvrir dans Feuillet

Comme « Open in Overleaf », un lien ou un formulaire d'une autre page crée un
projet dans Feuillet. L'adresse est celle du serveur suivie de `/docs`
(`https://feuillet.exemple.org/docs`), avec les mêmes champs que celle
d'Overleaf (`https://www.overleaf.com/docs`) : remplacer l'une par l'autre
suffit.

- `snip_uri` : l'adresse d'un fichier (`.tex`, `.bib`, image…) ou d'une
  archive `.zip`, ou une adresse `data:`. Plusieurs fichiers :
  `snip_uri[]=…&snip_uri[]=…`;
- `snip` ou `encoded_snip` : du code LaTeX, tel quel ou encodé
  (`encodeURIComponent`). Sans `\documentclass`, il est placé dans le
  préambule d'Overleaf (article 12 pt, `amsmath`, `tikz`);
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

## L'éditeur

- À gauche, l'arbre des **Fichiers**, avec les **Collaborateurs** (voir
  [Collaborer](collaborer.md)), la **Recherche** dans tout le projet, la
  **Relecture**, les **Versions** et l'**Historique Git**. Le
  bouton **Nouveau fichier** crée un fichier LaTeX, BibTeX ou autre; on peut
  aussi y déposer des images. Un clic droit sur un fichier ou un dossier
  ouvre son menu (renommer, déplacer, dupliquer, supprimer…).
- Au centre, le texte, en mode **Code** ou **Visuel**. Le mode visuel montre
  les titres, les listes, les formules, les figures et les tableaux comme
  dans le document; une barre d'outils sert à la mise en forme, et
  **Ctrl+B** et **Ctrl+I** (**Cmd** sur Mac) mettent la sélection en gras
  ou en italique. Changer le nom d'un environnement, dans `\begin{…}` ou
  dans `\end{…}`, change aussi l'autre (sauf pendant le suivi des
  modifications, où chaque changement est proposé à part).
- À droite, la sortie : le **Journal** de compilation et le PDF. L'éditeur
  et le PDF se partagent la largeur à moitié; la séparation se déplace, et
  la proportion choisie suit la fenêtre.

En mode visuel, comme dans l'éditeur de tableaux d'Overleaf, un clic dans un
tableau sélectionne une cellule et montre sa barre d'outils : lignes,
colonnes, alignement, bordures, fusion et légende. Un double clic édite la
cellule. **Maj** avec un clic ou les flèches sélectionne plusieurs cellules
d'une ligne; **Fusionner les cellules** les réunit (`\multicolumn`), et
**Séparer les cellules** les défait. Le menu **Légende** met la légende
au-dessus ou en dessous du tableau, ou la retire avec son étiquette; un
tableau sans environnement `table` en reçoit un, centré.

Une image collée dans le texte, ou glissée depuis l'ordinateur, s'ajoute au
projet dans le dossier `images` (avec son nom, si on la glisse) et devient
une figure à cet endroit. Un fichier glissé depuis l'arbre des fichiers met
ce qui y renvoie : une figure pour une image, `\input` pour un fichier
`.tex`, `\bibliography` (ou `\addbibresource` avec biblatex) pour un
`.bib`, `#include` ou `#bibliography` en Typst, sinon son chemin.

Le bouton **Figure** de la barre de l'éditeur prend l'image parmi les
fichiers du projet, depuis l'ordinateur, depuis un autre projet ou depuis
une URL, comme sur Overleaf; les deux dernières gardent leur source, pour
être rafraîchies comme les autres fichiers importés. Le curseur au début
d'une ligne (sur `\end{document}`, par exemple), la figure se place avant
elle.

Dans `\cite{…}` (et `\citep`, `\parencite`…), comme la recherche avancée de
références d'Overleaf, l'éditeur propose les entrées des fichiers `.bib` du
projet d'après n'importe quels mots de leur clé, de leurs auteurs, de leur
titre, de leur année ou de leur revue, dans n'importe quel ordre et sans
égard aux accents : `\cite{einstein 1905`, ou `\cite{schrodinger` pour
`Schr{\"o}dinger`. **Entrée** remplace les mots par la clé choisie; après
une virgule, on cherche la référence suivante.

Un fichier `.bib` s'ouvre sur ses **Fiches**, comme JabRef les montre : la
liste des entrées, à chercher (n'importe quels mots de n'importe quel champ,
sans égard aux accents) et à trier par type, clé, auteurs, titre, année ou
lieu de publication, puis les champs de l'entrée choisie en formulaire, avec
son aperçu tel qu'une bibliographie l'imprime. Le formulaire montre les
champs que le type de l'entrée demande (`author` ou `editor` pour un
`@book`…), puis ses champs facultatifs, au sens de BibTeX ou de biblatex :
**Champs de** suit les fichiers LaTeX (`biblatex` chargé ou
`\addbibresource`), sinon la façon dont les entrées sont écrites, et se
choisit pour le fichier. En biblatex, `journal` vaut `journaltitle`,
`address` vaut `location` et `school` vaut `institution`, comme biber les
lit. Chaque changement (une valeur, un champ ajouté ou retiré, la clé, le
type, une entrée nouvelle ou supprimée) se fait dans le texte à sa place,
comme s'il était tapé : le reste du fichier reste tel qu'il était écrit, les
collaborateurs le voient aussitôt, et **Texte** le montre; **Dans le texte**
mène à l'entrée dans le texte et, en sens inverse, les fiches s'ouvrent sur
celle où était le curseur. Une entrée à laquelle manque un champ obligatoire,
dont la clé est celle d'une autre, ou qui ne se lit pas jusqu'au bout est
marquée dans la liste; lecteurs et relecteurs ne font que lire.

**Nouvelle entrée** prend aussi un DOI, un numéro arXiv ou un ISBN, tel quel
ou en lien (`10.1103/PhysRev.47.777`, `https://arxiv.org/abs/1706.03762`,
`978-0-262-03561-3`), comme le « New entry from ID » de JabRef : le
navigateur en demande les données à Crossref, à doi.org (DataCite pour
arXiv) ou à Open Library, en n'envoyant que l'identifiant, puis montre
l'entrée qu'il en fait, avec son aperçu, aux champs du dialecte du fichier
(`journal` ou `journaltitle`, `year` ou `date`, `eprint` et sa catégorie
pour arXiv, le livre et sa collection pour un chapitre) et écrite comme ses
autres entrées (retrait, `=` alignés). La clé proposée (`einstein1935`, ou
`einstein1935a` si elle est prise) se change avant l'ajout, et une
référence que le fichier a déjà est signalée. Un identifiant tapé dans la
recherche, qu'aucune entrée ne contient, s'ajoute d'un clic.

Les fiches lisent aussi les documents du projet, à jour de ce que les
collaborateurs y tapent. La colonne **Citations** dit combien de fois chaque
entrée est citée, et dans quels fichiers : en LaTeX, `\cite`, `\citep`,
`\parencite`, `\textcite`, `\nocite` et les autres commandes de natbib,
biblatex ou apacite, hors commentaires et texte verbatim; en Typst, `@clé`
et `#cite(<clé>)` (une référence `@nom` à une étiquette `<nom>` n'en est pas
une); en Markdown, les citations de Pandoc (`[@clé, p. 3]`, `@clé`,
`nocite` de l'en-tête), dans un fichier qui déclare une bibliographie ou
cite entre crochets, les renvois `@fig-…` de Quarto exceptés; le filtre à côté de la recherche
montre les entrées citées ou les autres. Les clés citées qu'aucun `.bib` du
projet ne donne sont listées au-dessus : **Ajouter son entrée** ouvre la
nouvelle entrée avec cette clé, depuis un DOI ou vide, et une clé qui ne
diffère d'une entrée que par la casse (`Knuth84` pour `knuth84`, que biber
ne trouve pas) se corrige dans les citations. Renommer une clé renomme aussi
ses citations dans tous les documents, sauf si l'on décoche **Les
renommer avec la clé**.

Les doublons probables sont signalés, comme le « Find duplicates » de
JabRef : deux entrées de même clé, de même DOI, de même numéro arXiv (dans
`eprint`, un lien arxiv.org ou le « arXiv preprint arXiv:… » de Google
Scholar), deux livres de même ISBN, ou le même titre (à une faute de frappe
près), le même premier auteur et la même année. Le filtre **Doublons
probables** les montre l'un après l'autre. **Comparer et fusionner** les met
côte à côte, champ par champ, comme le « Merge entries » de JabRef : on
choisit la clé gardée (l'entrée citée d'abord), le type et, pour chaque
champ qui diffère, la valeur; les champs qu'une seule des deux a sont gardés,
écrits comme l'entrée gardée écrit les siens, et l'autre entrée est
supprimée. Les citations de la clé qui disparaît peuvent prendre celle qui
reste. **Ce n'est pas la même** écarte une paire signalée à tort.

**Nettoyer**, comme le « Cleanup entries » de JabRef, propose pour toutes les
entrées, celles affichées ou celle choisie : les caractères mal encodés
(« TrÃ©panier », de l'UTF-8 lu comme du Latin-1, redevient « Trépanier »),
les intervalles de pages (`12-34` en `12--34`), le DOI sans son lien, les
`& % # _` échappés hors des formules et des URL (LaTeX s'y arrête), les
accents et la typographie en LaTeX (`é` en `{\'e}`, utile à BibTeX; biber
lit l'Unicode) et les majuscules qu'un style ne doit pas abaisser, protégées
dans les titres (les sigles, et les noms propres d'un titre en minuscules,
écrits `{Monte}` ou `{M}onte` comme le fait le fichier). Les noms propres
que le fichier protège déjà dans un titre en minuscules, et n'écrit jamais
en minuscules, le sont aussi dans ses autres titres, ceux en « Title Case »
compris : protéger un mot une fois à la main (`{Markov}`) suffit pour qu'il
le soit partout. Chaque changement
est montré avant d'être fait et peut être décoché; ils se font d'un coup,
et un seul « annuler » dans **Texte** les défait.

Dans `\usepackage{…}`, `\documentclass{…}`, `\bibliographystyle{…}` et les
thèmes de Beamer (`\usetheme{…}`…), l'éditeur propose, comme Overleaf, tous
les paquets, classes, styles BibTeX et thèmes de TeX Live, et d'abord ceux du
projet (ses fichiers `.sty`, `.cls` et `.bst`). À côté du nom paraît le paquet
de TeX Live qui le fournit, s'il s'appelle autrement (`tikz` vient de `pgf`),
et le moteur qu'il demande, s'il n'est que pour LuaLaTeX ou XeLaTeX; la
description de ce paquet s'affiche à côté de la liste, ou dessous.

Les commandes et les environnements des paquets et de la classe que le
projet charge sont proposés aussi, avec leurs arguments comme champs à
remplir (**Tab** passe au suivant) : `\usepackage{siunitx}` apporte
`\qty{number}{unit}`, `\documentclass{beamer}` apporte `\frametitle`, et
`\begin{` propose `align` dès qu'amsmath est chargé. Un paquet chargé dans
un autre fichier du projet compte aussi.

Dans les options, les clés que la commande accepte sont proposées :
`\includegraphics[` offre `width`, `angle` ou `keepaspectratio`,
`\usepackage[…]{geometry}` offre `margin` ou `paper`, `\documentclass[` les
options de la classe, `\begin{tcolorbox}[` celles de tcolorbox. Une clé qui
attend une longueur ou un texte arrive avec ce champ sélectionné; après une
clé qui a des valeurs, comme `labelfont=` de `\captionsetup`, ses valeurs
sont proposées. Ces listes viennent de celles de
[TeXstudio](https://github.com/texstudio-org/texstudio).

Le curseur sur un `\begin{…}` ou sur son `\end{…}`, les deux sont
encadrés, comme des parenthèses qui se répondent; en rouge si leurs noms
diffèrent.

Au-dessus de l'éditeur, après le chemin du fichier, les titres sous
lesquels se trouve le curseur suivent : `/main.tex › Méthodes › Données`
(parties, chapitres, sections… en LaTeX, titres en Typst). Un clic sur l'un
d'eux y place le curseur.

Le correcteur d'orthographe souligne les fautes dans le texte LaTeX et
Typst; un clic droit propose des corrections. Il connaît 15 langues :
français, anglais (États-Unis et Royaume-Uni), allemand, espagnol, italien,
portugais (Brésil et Portugal), néerlandais, catalan, polonais, russe,
suédois, danois et roumain. La langue suit celle du document : celle de
babel ou de polyglossia en LaTeX, celle de `#set text(lang: "fr")` en
Typst, sinon celle dans laquelle le texte est écrit; **Paramètres**,
**Vérification orthographique** en impose une. Les mots ajoutés au dictionnaire se
revoient, se retirent ou s'ajoutent dans **Paramètres**, **Mots ajoutés au
dictionnaire**; le compte les emporte sur vos autres appareils.

Comme le fait Writefull sur Overleaf, la grammaire et le style sont aussi
vérifiés, avec LanguageTool sur le serveur de Feuillet, dans les mêmes
langues : les fautes sont soulignées en bleu (l'orthographe reste en rouge).
Le survol d'une faute montre l'explication et les corrections, à choisir d'un
clic; **Ignorer** l'écarte, **Désactiver cette règle** coupe la règle partout
(les règles désactivées se réactivent dans **Paramètres**). Les commandes,
les formules et les citations ne comptent pas, ni les espaces avant « : ; ! ? »
que babel ajoute. La vérification demande d'être connecté au serveur, et se
coupe dans **Paramètres**, **Vérification grammaticale et stylistique**.

Comme sur Overleaf, on peut écrire à plusieurs endroits à la fois.
**Ctrl+Alt+→** (**Cmd+Alt+→** sur Mac) sélectionne le mot sous le curseur,
puis, à chaque nouvel appui, son occurrence suivante, et **Ctrl+Alt+←** la
précédente; **Ctrl+Alt+↑** et **Ctrl+Alt+↓** ajoutent un curseur à la ligne
du dessus ou du dessous;
**Ctrl+clic** (**Cmd+clic**) en ajoute un où l'on clique (sur un lien, il
le suit, comme avant); **Alt** en glissant sélectionne un rectangle, les
mêmes colonnes sur plusieurs lignes. Ce qu'on tape va à chaque curseur, les
boutons de la barre d'outils (gras, italique…) agissent sur chaque
sélection, une annulation défait le tout, et le suivi des modifications
propose un changement par endroit. **Échap** revient au seul curseur
principal. **Ctrl+D** (**Cmd+D**) supprime la ligne, comme sur Overleaf.

Les autres raccourcis d'Overleaf y sont aussi : **Ctrl+/** commente ou
décommente les lignes, **Ctrl+U** et **Ctrl+Maj+U** mettent la sélection
(ou le mot sous le curseur) en majuscules ou en minuscules, **Ctrl+Maj+L**
va à une ligne, **Ctrl+J** affiche ou masque le panneau de relecture et
**Ctrl+Maj+A** active ou désactive le suivi des modifications. La liste
complète s'ouvre par le lien **Mappage du clavier**, en bas de la page (au
besoin derrière le bouton **⋯**).

Un clic droit dans le texte ouvre le menu de l'éditeur, comme sur Overleaf :
**Couper**, **Copier**, **Coller**, **Tout sélectionner**; **Aller à cet
endroit dans le PDF** une fois le projet compilé; **Ajouter un
commentaire** sur la sélection; pour qui peut décider, accepter ou rejeter
les modifications suivies de la sélection, et activer ou désactiver le
suivi des modifications. Un clic droit hors de la sélection y place d'abord
le curseur; sur un mot mal orthographié, il donne les suggestions
d'orthographe, et Maj+clic droit le menu du navigateur.

**Ctrl+Maj+M** (**Cmd+Maj+M**), ou le bouton aux quatre coins à côté du
bouton de compilation, active le mode concentration, comme sur Overleaf :
l'éditeur et le PDF seuls, sans la barre de menus, le panneau latéral, la
barre d'outils de l'éditeur ni le bas de la page. Le nom du projet, la
compilation et le bouton restent; les mêmes touches, ou le bouton, le
désactivent, de même qu'ouvrir le panneau de recherche (**Ctrl+Maj+F**).

**Ctrl+P** (**Cmd+P**) ouvre la palette de commandes, comme sur Overleaf, en
mode concentration aussi : tapez quelques lettres d'une commande ou du nom
d'un fichier, dans n'importe quel ordre (`meth chap` trouve
`chapitres/methode.tex`), puis **Entrée**. Elle offre la compilation, aller
à une ligne, rechercher, changer la casse, mettre en forme, ce qu'insère la
barre d'outils de l'éditeur (gras, figure, tableau, citation…), commenter la
sélection, le panneau de relecture et le suivi des modifications, le mode
concentration, l'éditeur de code ou visuel, aller au PDF, les panneaux
latéraux (fichiers, recherche, versions, historique Git, collaborateurs), le
partage, les paramètres et les raccourcis clavier, et chaque fichier du
projet, pour l'ouvrir. Chaque commande montre ses touches. **Échap** la
ferme. Avec les raccourcis Vim ou Emacs, dont le Ctrl+P monte d'une ligne,
**Ctrl+Maj+P** l'ouvre depuis l'éditeur.

Comme dans les réglages d'Overleaf, **Paramètres** règle l'**Interligne** de
l'éditeur (serré, normal ou large, dans **Apparence**), sa **Police**, dont
**OpenDyslexic Mono**, conçue pour les lecteurs dyslexiques, un **Curseur
clignotant** ou fixe, et la **Fermeture automatique des parenthèses** : quand elle est coupée, taper `{`, `[` ou
`$` n'écrit pas le caractère fermant. En LaTeX, comme sur Overleaf, `$`
s'écrit par paire (`$|$`), une `(` seule et les guillemets ne se ferment
pas, et rien ne se ferme après une barre oblique inverse (`\$`, `\{`).

Quand la fenêtre est étroite, les outils les moins utilisés de la barre de
l'éditeur passent dans le menu **…**.

## Compiler

**Ctrl+Entrée** (ou **Cmd+Entrée**) compile le projet avec TeX Live, sur le
serveur de Feuillet; **Ctrl+S** (**Cmd+S**) aussi, comme sur Overleaf. Le menu à côté du bouton de compilation offre :

- le **document principal** du projet et le **moteur** (pdfLaTeX, LaTeX,
  XeLaTeX ou LuaLaTeX), communs à tous les collaborateurs. Comme sur
  Overleaf et sur arXiv, **LaTeX** passe par le DVI et le PostScript (`latex`,
  `dvips`, puis `ps2pdf`) : c'est le moteur de PSTricks, et les images sont
  alors en EPS. Un projet dont personne n'a encore choisi le moteur prend,
  à sa première compilation, XeLaTeX ou LuaLaTeX si son préambule charge un
  paquet que pdfLaTeX ne compile pas (`fontspec`, `unicode-math`, `xeCJK`,
  `luacode`…) ou le demande par `% !TEX program = xelatex`; une notice le
  dit. Un moteur choisi reste : si pdfLaTeX bute sur un tel paquet, le
  **Journal** offre **Compiler avec XeLaTeX** (ou LuaLaTeX);
- la **version de TeX Live**, elle aussi commune : **La plus récente**, par
  défaut, suit les mises à jour de Feuillet; une année reste la même pour le
  projet, comme TeX Live 2025, celle avec laquelle arXiv compile. Choisir
  l'année de la plus récente fige le projet sur celle-ci quand TeX Live
  passe à une nouvelle année;
- le **mode de compilation** : normal, ou rapide (brouillon), qui dessine les
  images comme des cadres;
- la **gestion des erreurs** : compiler malgré les erreurs, ou s'arrêter à
  la première;
- la **Compilation automatique**, comme l'« Auto Compile » d'Overleaf : le
  projet se compile deux secondes après que vous avez cessé de taper, avec
  ce que vous venez d'écrire. Les modifications d'un collaborateur se
  compilent chez lui, s'il l'a activée. Le réglage est propre à chaque projet;
- la compilation avec le cache vidé.

Comme sur Overleaf, la bibliographie (BibTeX ou Biber), l'index, les
glossaires du paquet `glossaries` (glossaire, acronymes, symboles, nombres)
et la nomenclature de `nomencl` se font d'eux-mêmes, en autant de passes
qu'il faut. Pour la sécurité du serveur, Feuillet lance lui-même
`makeindex` au lieu de `makeglossaries`; xindy et bib2gls ne sont pas
lancés.

Comme sur Overleaf, un document peut lancer des programmes pendant la
compilation (`\write18`, l'échappement shell) : Inkscape pour le paquet `svg`,
l'externalisation TikZ, PythonTeX, minted, gnuplot… Le serveur de compilation
n'a aucun accès au réseau : un document ne peut rien télécharger ni rien
joindre.

Comme sur Overleaf, un projet se compile quand on l'ouvre; son dernier PDF
s'affiche d'abord, le temps de la compilation. Le réglage **Compiler
automatiquement à l'ouverture du projet** (Paramètres, Compilation) désactive
cette compilation.

Les projets créés avant que Feuillet ait TeX Live compilaient dans le
navigateur : ils passent à TeX Live, avec leur moteur, la prochaine fois
qu'un éditeur les ouvre. Le compilateur du navigateur reste offert :
choisissez **LaTeX** comme compilateur dans les détails du projet (le crayon
à côté de son nom), et le projet le garde.

Le compilateur du navigateur compile avec BusyTeX (TeX Live 2026), dont les
fichiers viennent du site de Feuillet; le premier chargement prend une
demi-minute. Les moteurs de SwiftLaTeX restent dans les options de
compilation : ils compilent avec TeX Live 2020 et téléchargent leurs
fichiers du serveur de TeXlyre, qui ne répond pas toujours; s'ils n'arrivent
pas à charger leur format, le journal le dit.

### Hors ligne

Vos projets sont gardés dans le navigateur : vous y écrivez sans connexion
comme d'habitude, et vos modifications partent vers vos collaborateurs au
retour de la connexion. La collaboration en direct, la connexion avec double
authentification et ce qui passe par le serveur (export Word, Git, GitHub)
attendent la connexion.

Pour que Feuillet lui-même s'ouvre sans connexion, il faut l'installer dans
le navigateur, connecté : Feuillet ne garde rien sans votre accord.
**Paramètres**, **Connectivité**, **Mode hors ligne**, **Installer**
télécharge ses fichiers (environ 24 Mo); le navigateur peut vous demander
d'autoriser leur stockage persistant, pour ne pas les effacer quand l'espace
manque. Feuillet installé se met à jour à chaque nouvelle version.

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
  exemple), par une compilation d'essai dans le navigateur.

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

Tout se retire au même endroit : **Paramètres**, **Connectivité**, **Mode
hors ligne**, **Désinstaller** pour Feuillet, **Retirer** pour BusyTeX et
ses paquets. Vos projets restent dans le navigateur.

Quand une nouvelle version de Feuillet est publiée, les onglets ouverts le
disent : **Recharger** enregistre les documents ouverts, puis ouvre la
nouvelle version.

### Compiler avec votre propre TeX Live

Le serveur de compilation de Feuillet peut aussi tourner sur votre
ordinateur, avec le TeX Live qui y est installé : hors ligne, et quand le
serveur de Feuillet ne répond pas, les projets s'y compilent. Il faut TeX
Live (ou MiKTeX sous Windows) avec `latexmk`, et Node.js 20 ou plus récent;
Pandoc aussi, pour Word.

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

### Comprendre une erreur

Le **Journal** liste les erreurs et les avertissements avec leur fichier et
leur ligne; un clic mène à la ligne. Sous chaque erreur fréquente, une
explication dit ce que TeX n'a pas compris et comment corriger, par exemple
une commande inconnue ou un environnement qui demande un paquet. Les lignes
en cause sont aussi marquées dans l'éditeur, et leur info-bulle donne la
même explication. Ces explications sont dans la langue de l'interface.

### Les autres fichiers de la compilation

Sous le Journal, le menu **Autres journaux et fichiers** liste, comme sur
Overleaf, les fichiers que la dernière compilation a écrits sur le serveur :
le journal complet (`.log`), la bibliographie mise en forme (`.bbl`), le
journal de BibTeX ou de Biber (`.blg`), le `.aux`, etc. Un clic télécharge le
fichier. Le serveur les garde tant que l'éditeur reste ouvert : après une
longue pause, compilez de nouveau pour les obtenir.

### Soumettre à arXiv

Dans le menu d'exportation (la flèche à côté du bouton de téléchargement),
**Paquet pour arXiv (.zip)** compile le projet puis télécharge une archive
prête à téléverser sur arXiv :

- les sources du projet, sans ce qu'écrit la compilation (`.aux`, `.log`,
  le PDF du document…) ni les fichiers cachés;
- le `.bbl` de cette compilation, au nom du document principal comme arXiv
  le demande, car arXiv ne lance ni BibTeX ni Biber (et aussi l'index et les
  glossaires : `.ind`, `.gls`, `.acr`, `.sls` ou `.nls`, s'il y en a);
- un fichier `00README.json` qui indique à arXiv le document principal, le
  compilateur (pdfLaTeX, LaTeX ou XeLaTeX) et l'année de TeX Live. Si le projet a
  déjà son propre `00README`, c'est le sien qui part.

Le menu dit ensuite ce que contient l'archive et ce qu'arXiv pourrait
refuser : LuaLaTeX, qu'arXiv n'offre pas; un document principal hors de la
racine, car arXiv compile depuis la racine; une bibliographie sans `.bbl`;
un `.bbl` de biblatex d'un autre format que celui d'arXiv; des erreurs de
compilation. Pour que le `.bbl` soit celui qu'attend arXiv, choisissez
**TeX Live 2025 (arXiv)** comme version de TeX Live avant l'exportation.

### Word

Dans le même menu, **Word (.docx)** compile le projet, puis le convertit en
document Word avec Pandoc, comme l'exportation de ColTex, et le télécharge :

- le titre, les auteurs, la date et le résumé en tête, les sections
  numérotées, les tableaux modifiables, les notes, et les mathématiques en
  équations Word;
- la page de titre des classes de revues (Elsevier, IEEE, ACM, Springer
  Nature, LNCS, REVTeX, OUP, BMC, `amsart`, `authblk`) : les auteurs avec
  les renvois à leurs affiliations, tels que la classe les écrit (a, b chez
  Elsevier), l'auteur correspondant, les courriels, les notes sur les
  auteurs, puis le résumé et les mots-clés;
- les numéros que LaTeX a donnés dans le PDF : figures, tableaux, équations
  et renvois (`\ref`, `\eqref`, `\autoref`, `\cref`), dans la langue du
  document (« figure 1 », « Tableau 2 – … »);
- la bibliographie telle que le style BibTeX du document l'écrit, ou telle
  que le document l'écrit lui-même (`thebibliography`), et les citations
  comme dans le PDF (`[1]`, ou « Knuth (1984) » avec natbib). Avec
  biblatex et un style numérique ou alphabétique (`numeric`, `numeric-comp`,
  `alphabetic`…), les citations portent les numéros ou les étiquettes du
  PDF, et la bibliographie suit le style standard de biblatex, dans la
  langue du document. Avec un autre style biblatex (auteur-année…), ou si
  le projet contient un style `.csl`, les citations et les références sont
  mises en forme par Pandoc, dans ce style;
- les guillemets de `\enquote` tels que csquotes les donne dans la langue
  du document (« … » en français, „…“ en allemand);
- les figures en images, y compris celles en PDF, EPS ou SVG, que Word ne
  montre pas, converties en PNG;
- les dessins (TikZ, PGF, circuitikz), que Pandoc laisse de côté : LaTeX
  les redessine avec le préambule du document, et des dessins côte à côte
  (minipages, sous-figures) le restent, chacun au-dessus de sa sous-légende.

Si le projet contient un document Word (`.docx`), le seul ou celui dont le
nom dit que c'est un modèle (`modele-revue.docx`, `template.docx`), le
document en prend les styles : c'est ainsi qu'on suit le modèle Word d'une
revue. Ce que Word ne peut pas contenir est laissé de côté (vos propres
commandes LaTeX, par exemple), et un dessin que LaTeX n'a pas pu refaire le
dit à sa place : le menu le signale, comme les erreurs de compilation, qui
peuvent priver le document de numéros. La palette de commandes (**Ctrl+P**) offre aussi
**Exporter en Word**.

### Markdown

Dans le même menu, **Markdown (.md)** convertit le projet en Markdown
GitHub avec Pandoc, comme l'exportation d'Overleaf, puis le télécharge : les
sections, l'emphase, les listes, les liens, les tableaux, les notes et les
mathématiques (`$…$`), les fichiers qu'inclut le document principal, et les
citations écrites d'après la bibliographie du projet, suivies des
références, dans la langue du document. Quand le document montre des
images, une archive `.zip` contient le Markdown et ces images. Ce que le
Markdown ne peut pas dire (mise en page, étiquettes de renvoi, commandes
de votre cru) est laissé de côté : le menu le signale. La palette de
commandes (**Ctrl+P**) offre aussi **Exporter en Markdown**.

Un document Markdown se compile aussi en PDF, sur le serveur TeX Live :
Pandoc en fait un document LaTeX, qui se compile ensuite avec le moteur du
projet. Un fichier `.md` ouvert se compile lui-même, quel que soit le
document principal; pour compiler celui-ci, ouvrez un fichier LaTeX. Chacun
garde son PDF : en passant de l'un à l'autre, la sortie montre celui du
document ouvert, ou rien s'il n'a pas encore été compilé dans ce navigateur.
Un `.md` peut aussi être choisi comme fichier principal dans les options de
compilation, et un `.md` qui commence par un en-tête YAML (`title:`,
`author:`…) l'est d'office dans un projet sans document LaTeX. Les citations
de Pandoc (`[@clé, p. 3]`, `@clé`) sont mises en forme d'après la
bibliographie que nomme l'en-tête (`bibliography: refs.bib`), dans le style
qu'il nomme éventuellement (`csl: apa.csl`), et suivies des références à la
fin du document. Une citation introuvable est signalée dans le journal. Le
LaTeX que fait Pandoc (`<nom>.pandoc.tex`) se trouve parmi les autres
fichiers de la compilation; le double-clic du PDF vers le texte ne vaut
pas pour le Markdown.

### Du texte au PDF, et retour

Un double-clic dans le PDF mène à la ligne correspondante du texte. Le
bouton de synchronisation de la barre de l'éditeur fait l'inverse : il montre
dans le PDF l'endroit où se trouve le curseur.

### Présenter des transparents

Le bouton **Mode présentation** de la barre du PDF (l'écran sur son pied)
montre le PDF seul, en plein écran sur fond noir, une page à la fois aussi
grande que l'écran le permet, comme sur Overleaf; c'est fait pour les
transparents Beamer. Les flèches, la barre d'espace, Page préc./Page suiv.
(celles d'une télécommande de présentation), un clic ou la molette tournent
les pages; Maj+clic revient en arrière, Début et Fin vont à la première et à
la dernière. Les liens du PDF restent actifs, et le pointeur se cache quand
la souris ne bouge plus. Échap termine la présentation, à la page atteinte.
Pour présenter sur un projecteur en gardant l'éditeur sous les yeux, ouvrez
d'abord le PDF dans une fenêtre à part (**Ouvrir la sortie dans une nouvelle
fenêtre**, à côté du bouton de compilation), glissez-la sur le projecteur,
puis lancez-y le mode présentation.

### Le PDF avec un thème sombre

Avec un thème sombre, comme sur Overleaf, le PDF s'affiche en couleurs
sombres : les couleurs de ses pages sont inversées à l'écran, alors que le
PDF lui-même, téléchargé ou présenté, garde les siennes. Le bouton soleil de
la barre du PDF le montre dans ses couleurs, le bouton lune de nouveau en
couleurs sombres; le choix est gardé, et se trouve aussi dans
**Paramètres**, *Sortie PDF* : **PDF sombre avec un thème sombre**.
