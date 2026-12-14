# Guide de Feuillet

*[English](../en/README.md)*

Feuillet est un éditeur LaTeX et Typst collaboratif en ligne, relié à
GitHub, qui s'installe sur votre propre serveur (voir
[Installer son serveur](heberger.md)).

Il est issu de [TeXlyre](https://texlyre.org) et en garde l'éditeur : LaTeX
et Typst, éditeur visuel, correcteur d'orthographe, formules, diagrammes. Il
y ajoute un serveur qui garde les projets, les comptes, le partage, la
relecture, les versions, la compilation avec TeX Live, la synchronisation
avec GitHub, Git et le travail avec Claude.

L'interface est en français ou en anglais, au choix dans les réglages; ce
guide nomme les boutons tels qu'ils s'affichent en français. Ses exemples
écrivent l'adresse du serveur `feuillet.exemple.org` : remplacez-la par
celle du vôtre.

Feuillet montre aussi ce guide : le **?** en haut à droite de la liste des
projets et de l'éditeur l'ouvre, et le **?** d'une fenêtre ou d'un panneau
l'ouvre à la section qui en parle. Il se trouve à l'adresse `/guide/` de
votre serveur, et sur GitHub dans le dossier `docs`.

## Sommaire

1. [Premiers pas](demarrer.md) : compte, liste des projets, nouveau
   projet, depuis un dossier, importer (archive, dépôt, Markdown, Word),
   liens « Ouvrir dans Feuillet ».
2. [L'éditeur](editeur.md) : mode visuel et tableaux, images, citations,
   fiches BibTeX, propositions de paquets et de commandes, orthographe et
   grammaire, raccourcis, palette de commandes, réglages.
3. [Compiler](compiler.md) : moteur, version de TeX Live, bibliographie et
   index, comprendre une erreur, du texte au PDF, présenter.
4. [Exporter](exporter.md) : arXiv, Word, Markdown.
5. [Hors ligne](hors-ligne.md) : installer Feuillet dans le navigateur,
   compiler sans connexion, compiler avec le TeX Live de votre ordinateur.
6. [Collaborer](collaborer.md) : partager un projet, inviter, rôles, voir
   qui travaille où, discussion.
7. [Relecture](relecture.md) : commentaires, suivi des modifications,
   accepter ou rejeter.
8. [Versions](versions.md) : historique du projet, étiquettes, comparer,
   restaurer.
9. [GitHub](github.md) : lier un projet à un dépôt, envoyer, récupérer,
   travailler sur une branche et ouvrir une demande de fusion, compiler sur
   GitHub à chaque envoi, publier une version avec son PDF, travailler sur
   son ordinateur, badge « Ouvrir dans Feuillet » pour un README.
10. [Git](git.md) : cloner un projet avec Git, tirer et pousser, sans
    GitHub.
11. [Claude](claude.md) : laisser Claude lire, compiler, commenter et
    proposer des modifications.
12. [Compte et confidentialité](compte.md) : appareils, mot de passe,
    suppression, ce que garde le serveur.
13. [Problèmes fréquents](problemes.md) : ce qui coince le plus souvent, et
    quoi faire.
14. [Installer son serveur](heberger.md) : ce qu'il faut, installer, régler,
    mettre à jour.
15. [Administrer son serveur](administrer.md) : la page Administration, les
    comptes, les sauvegardes, les alertes, les mises à jour.

## Ce qui vient de TeXlyre

Ces fonctions sont décrites dans la
[documentation de TeXlyre](https://texlyre.org/docs/intro), en anglais :
Typst, serveurs de langage (LSP), bibliographie avec Zotero et OpenAlex,
diagrammes draw.io et TikZ, éditeur de formules MathLive, thèmes et
raccourcis d'édition (Vim, Emacs).

Dans Feuillet, la collaboration passe par le serveur de Feuillet et non en
pair à pair; les pages de TeXlyre sur la collaboration, le partage de
fichiers et l'hébergement ne s'appliquent donc pas; pour héberger
Feuillet, voyez [Installer son serveur](heberger.md).

## Une question, un problème?

Ouvrez une demande sur
[GitHub](https://github.com/fbastin/Feuillet/issues).
