# Compiler

*[English](../en/compiling.md)*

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

Pour compiler sans connexion, ou avec le TeX Live de votre ordinateur,
voir [Hors ligne](hors-ligne.md); pour arXiv, Word et Markdown, voir
[Exporter](exporter.md).

## Bibliographie, index et glossaires

Comme sur Overleaf, la bibliographie (BibTeX ou Biber), l'index, les
glossaires du paquet `glossaries` (glossaire, acronymes, symboles, nombres)
et la nomenclature de `nomencl` se font d'eux-mêmes, en autant de passes
qu'il faut. Pour la sécurité du serveur, Feuillet lance lui-même
`makeindex` au lieu de `makeglossaries`; xindy et bib2gls ne sont pas
lancés.

## Les programmes lancés par le document

Comme sur Overleaf, un document peut lancer des programmes pendant la
compilation (`\write18`, l'échappement shell) : Inkscape pour le paquet `svg`,
l'externalisation TikZ, PythonTeX, minted, gnuplot… Le serveur de compilation
n'a aucun accès au réseau : un document ne peut rien télécharger ni rien
joindre.

## À l'ouverture d'un projet

Comme sur Overleaf, un projet se compile quand on l'ouvre; son dernier PDF
s'affiche d'abord, le temps de la compilation. Le réglage **Compiler
automatiquement à l'ouverture du projet** (Paramètres, Compilation) désactive
cette compilation.

## Le compilateur du navigateur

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

## Comprendre une erreur

Le **Journal** liste les erreurs et les avertissements avec leur fichier et
leur ligne; un clic mène à la ligne. Sous chaque erreur fréquente, une
explication dit ce que TeX n'a pas compris et comment corriger, par exemple
une commande inconnue ou un environnement qui demande un paquet. Les lignes
en cause sont aussi marquées dans l'éditeur, et leur info-bulle donne la
même explication. Ces explications sont dans la langue de l'interface.

## Les autres fichiers de la compilation

Sous le Journal, le menu **Autres journaux et fichiers** liste, comme sur
Overleaf, les fichiers que la dernière compilation a écrits sur le serveur :
le journal complet (`.log`), la bibliographie mise en forme (`.bbl`), le
journal de BibTeX ou de Biber (`.blg`), le `.aux`, etc. Un clic télécharge le
fichier. Le serveur les garde tant que l'éditeur reste ouvert : après une
longue pause, compilez de nouveau pour les obtenir.

## Du texte au PDF, et retour

Un double-clic dans le PDF mène à la ligne correspondante du texte. Le
bouton de synchronisation de la barre de l'éditeur fait l'inverse : il montre
dans le PDF l'endroit où se trouve le curseur.

## Présenter des transparents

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

## Le PDF avec un thème sombre

Avec un thème sombre, comme sur Overleaf, le PDF s'affiche en couleurs
sombres : les couleurs de ses pages sont inversées à l'écran, alors que le
PDF lui-même, téléchargé ou présenté, garde les siennes. Le bouton soleil de
la barre du PDF le montre dans ses couleurs, le bouton lune de nouveau en
couleurs sombres; le choix est gardé, et se trouve aussi dans
**Paramètres**, *Sortie PDF* : **PDF sombre avec un thème sombre**.
