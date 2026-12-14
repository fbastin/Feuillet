# Exporter

*[English](../en/exporting.md)*

Le menu d'exportation, la flèche à côté du bouton de téléchargement du
PDF, prépare le projet pour arXiv, et le convertit en Word ou en Markdown.

## Soumettre à arXiv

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

## Word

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

## Markdown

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

### Compiler un document Markdown en PDF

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
