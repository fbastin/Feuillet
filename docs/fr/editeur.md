# L'éditeur

*[English](../en/editor.md)*

La page d'un projet a trois parties :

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

## Le mode visuel et les tableaux

En mode visuel, comme dans l'éditeur de tableaux d'Overleaf, un clic dans un
tableau sélectionne une cellule et montre sa barre d'outils : lignes,
colonnes, alignement, bordures, fusion et légende. Un double clic édite la
cellule. **Maj** avec un clic ou les flèches sélectionne plusieurs cellules
d'une ligne; **Fusionner les cellules** les réunit (`\multicolumn`), et
**Séparer les cellules** les défait. Le menu **Légende** met la légende
au-dessus ou en dessous du tableau, ou la retire avec son étiquette; un
tableau sans environnement `table` en reçoit un, centré.

## Images et figures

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

## Citer

Dans `\cite{…}` (et `\citep`, `\parencite`…), comme la recherche avancée de
références d'Overleaf, l'éditeur propose les entrées des fichiers `.bib` du
projet d'après n'importe quels mots de leur clé, de leurs auteurs, de leur
titre, de leur année ou de leur revue, dans n'importe quel ordre et sans
égard aux accents : `\cite{einstein 1905`, ou `\cite{schrodinger` pour
`Schr{\"o}dinger`. **Entrée** remplace les mots par la clé choisie; après
une virgule, on cherche la référence suivante.

Depuis les [fiches](#les-fiches-bibtex) d'un `.bib`, **Citer** écrit la
citation de l'entrée choisie dans le dernier document affiché, là où était
son curseur, et y revient : `~\cite{clé}` après un mot, avec la commande que
le document emploie le plus (`\citep`, `\parencite`…); dans une citation ou
juste après, la clé s'y ajoute (`\cite{a,b}`). En Typst, c'est `@clé`; en
Markdown, `[@clé]`. Avec le suivi des modifications, c'est une suggestion.

[![Une référence citée depuis \cite{…} par des mots de sa fiche, puis une autre depuis les fiches du .bib, avec Citer](media/citer.jpg)](media/citer.mp4)

## Les fiches BibTeX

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
collaborateurs le voient aussitôt, et **Texte** le montre; **Citer** la cite
dans le dernier document affiché ([Citer](#citer)); **Dans le texte**
mène à l'entrée dans le texte et, en sens inverse, les fiches s'ouvrent sur
celle où était le curseur. Une entrée à laquelle manque un champ obligatoire,
dont la clé est celle d'une autre, ou qui ne se lit pas jusqu'au bout est
marquée dans la liste; lecteurs et relecteurs ne font que lire.

### Une entrée depuis un DOI, un numéro arXiv ou un ISBN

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

### Les citations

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

### Les doublons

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

### Nettoyer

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

## Paquets, commandes et options proposés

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

## Se repérer dans le texte

Le curseur sur un `\begin{…}` ou sur son `\end{…}`, les deux sont
encadrés, comme des parenthèses qui se répondent; en rouge si leurs noms
diffèrent.

Au-dessus de l'éditeur, après le chemin du fichier, les titres sous
lesquels se trouve le curseur suivent : `/main.tex › Méthodes › Données`
(parties, chapitres, sections… en LaTeX, titres en Typst). Un clic sur l'un
d'eux y place le curseur.

## L'orthographe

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

## La grammaire et le style

Comme le fait Writefull sur Overleaf, la grammaire et le style sont aussi
vérifiés, avec LanguageTool sur le serveur de Feuillet, dans les mêmes
langues : les fautes sont soulignées en bleu (l'orthographe reste en rouge).
Le survol d'une faute montre l'explication et les corrections, à choisir d'un
clic; **Ignorer** l'écarte, **Désactiver cette règle** coupe la règle partout
(les règles désactivées se réactivent dans **Paramètres**). Les commandes,
les formules et les citations ne comptent pas, ni les espaces avant « : ; ! ? »
que babel ajoute. La vérification demande d'être connecté au serveur, et se
coupe dans **Paramètres**, **Vérification grammaticale et stylistique**.

## Écrire à plusieurs endroits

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

## Raccourcis clavier

Les autres raccourcis d'Overleaf y sont aussi : **Ctrl+/** commente ou
décommente les lignes, **Ctrl+U** et **Ctrl+Maj+U** mettent la sélection
(ou le mot sous le curseur) en majuscules ou en minuscules, **Ctrl+Maj+L**
va à une ligne, **Ctrl+J** affiche ou masque le panneau de relecture et
**Ctrl+Maj+A** active ou désactive le suivi des modifications. La liste
complète s'ouvre par le lien **Mappage du clavier**, en bas de la page (au
besoin derrière le bouton **⋯**).

## Le menu du clic droit

Un clic droit dans le texte ouvre le menu de l'éditeur, comme sur Overleaf :
**Couper**, **Copier**, **Coller**, **Tout sélectionner**; **Aller à cet
endroit dans le PDF** une fois le projet compilé; **Ajouter un
commentaire** sur la sélection; pour qui peut décider, accepter ou rejeter
les modifications suivies de la sélection, et activer ou désactiver le
suivi des modifications. Un clic droit hors de la sélection y place d'abord
le curseur; sur un mot mal orthographié, il donne les suggestions
d'orthographe, et Maj+clic droit le menu du navigateur.

## Le mode concentration

**Ctrl+Maj+M** (**Cmd+Maj+M**), ou le bouton aux quatre coins à côté du
bouton de compilation, active le mode concentration, comme sur Overleaf :
l'éditeur et le PDF seuls, sans la barre de menus, le panneau latéral, la
barre d'outils de l'éditeur ni le bas de la page. Le nom du projet, la
compilation et le bouton restent; les mêmes touches, ou le bouton, le
désactivent, de même qu'ouvrir le panneau de recherche (**Ctrl+Maj+F**).

## La palette de commandes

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

## Les réglages de l'éditeur

Comme dans les réglages d'Overleaf, **Paramètres** règle l'**Interligne** de
l'éditeur (serré, normal ou large, dans **Apparence**), sa **Police**, dont
**OpenDyslexic Mono**, conçue pour les lecteurs dyslexiques, un **Curseur
clignotant** ou fixe, et la **Fermeture automatique des parenthèses** : quand elle est coupée, taper `{`, `[` ou
`$` n'écrit pas le caractère fermant. En LaTeX, comme sur Overleaf, `$`
s'écrit par paire (`$|$`), une `(` seule et les guillemets ne se ferment
pas, et rien ne se ferme après une barre oblique inverse (`\$`, `\{`).

Quand la fenêtre est étroite, les outils les moins utilisés de la barre de
l'éditeur passent dans le menu **…**.
