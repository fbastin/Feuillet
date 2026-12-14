# Exporting

*[Français](../fr/exporter.md)*

The export menu, the arrow next to the button that downloads the PDF,
prepares the project for arXiv, and converts it to Word or Markdown.

## Submitting to arXiv

**Package for arXiv (.zip)** compiles the project, then downloads an
archive ready to upload to arXiv:

- the project's sources, without what compiling writes (`.aux`, `.log`, the
  document's PDF…) or hidden files;
- the `.bbl` of that compile, named after the main document as arXiv asks,
  since arXiv runs neither BibTeX nor Biber (and the index and glossaries:
  `.ind`, `.gls`, `.acr`, `.sls` or `.nls`, when there are some);
- a `00README.json` file telling arXiv the main document, the compiler
  (pdfLaTeX, LaTeX or XeLaTeX) and the TeX Live year. If the project has its own
  `00README`, that one goes.

The menu then says what the archive holds and what arXiv may refuse:
LuaLaTeX, which arXiv does not offer; a main document outside the root,
since arXiv compiles from the root; a bibliography without a `.bbl`; a
biblatex `.bbl` in another format than arXiv's; compile errors. For the
`.bbl` to be the one arXiv expects, choose **TeX Live 2025 (arXiv)** as the
TeX Live version before exporting.

## Word

In the same menu, **Word (.docx)** compiles the project, then converts it
to a Word document with Pandoc, as ColTex's export does, and downloads it:

- the title, authors, date and abstract at the top, numbered sections,
  editable tables, footnotes, and math as Word equations;
- the title page of journal classes (Elsevier, IEEE, ACM, Springer Nature,
  LNCS, REVTeX, OUP, BMC, `amsart`, `authblk`): the authors with the marks
  of their affiliations, as the class writes them (a, b with Elsevier), the
  corresponding author, the emails, the notes on the authors, then the
  abstract and the keywords;
- the numbers LaTeX gave in the PDF: figures, tables, equations and
  references (`\ref`, `\eqref`, `\autoref`, `\cref`), in the document's
  language ("Figure 1", "Table 2: …");
- the bibliography as the document's BibTeX style writes it, or as the
  document writes it itself (`thebibliography`), and citations as in the
  PDF (`[1]`, or "Knuth (1984)" with natbib). With biblatex and a
  numeric or alphabetic style (`numeric`, `numeric-comp`, `alphabetic`…),
  citations have the PDF's numbers or labels, and the bibliography follows
  biblatex's standard style, in the document's language. With another
  biblatex style (author-year…), or when the project holds a `.csl` style,
  Pandoc writes the citations and references, in that style;
- the quotation marks of `\enquote` as csquotes gives them in the
  document's language (« … » in French, „…“ in German);
- figures as pictures, those in PDF, EPS or SVG too, which Word does not
  show, converted to PNG;
- drawings (TikZ, PGF, circuitikz), which Pandoc leaves out: LaTeX draws
  them again with the document's preamble, and drawings side by side
  (minipages, subfigures) stay so, each above its subcaption.

When the project holds a Word document (`.docx`), the only one or the one
whose name says it is a template (`journal-template.docx`), the document
takes its styles: this is how to follow a journal's Word template. What
Word cannot hold is left out (LaTeX commands of your own, for instance),
and a drawing LaTeX could not draw again says so in its place: the menu
says so, as it says when the compile had errors, which may leave numbers
out. The command palette (**Ctrl+P**)
has **Export to Word** too.

## Markdown

In the same menu, **Markdown (.md)** converts the project to GitHub
Markdown with Pandoc, as Overleaf's export, then downloads it: the
sections, emphasis, lists, links, tables, footnotes and math (`$…$`), the
files the main document includes, and the citations written out from the
project's bibliography, followed by the references, in the document's
language. When the document shows images, a `.zip` holds the Markdown and
those images. What Markdown cannot say (page layout, cross-reference
labels, commands of your own) is left out: the menu says so. The command
palette (**Ctrl+P**) has **Export to Markdown** too.

### Compiling a Markdown document to PDF

A Markdown document compiles to PDF too, on the TeX Live server: Pandoc
makes a LaTeX document of it, which then compiles with the project's
engine. A `.md` file open compiles itself, whatever the main document; to
compile that one, open a LaTeX file. Each keeps its PDF: going from one to
the other, the output shows the open document's, or none if it has not been
compiled in this browser yet. A `.md` can also be chosen as the main
file in the compile options, and one that begins with a YAML front matter
(`title:`, `author:`...) is by itself in a project without a LaTeX
document. Pandoc's citations (`[@key, p. 3]`, `@key`)
are written out from the bibliography the front matter names
(`bibliography: refs.bib`), in the style it may name (`csl: apa.csl`),
followed by the references at the end of the document. A citation not
found is told in the log. The LaTeX Pandoc makes (`<name>.pandoc.tex`) is
among the compile's other files; the double click from the PDF to the text
does not work for Markdown.
