# Compiling

*[Français](../fr/compiler.md)*

**Ctrl+Enter** (or **Cmd+Enter**) compiles the project with TeX Live, on
Feuillet's server; so does **Ctrl+S** (**Cmd+S**). The menu next to the compile button offers:

- the project's **main document** and **engine** (pdfLaTeX, LaTeX, XeLaTeX
  or LuaLaTeX), the same for every collaborator. As on arXiv,
  **LaTeX** goes through DVI and PostScript (`latex`, `dvips`, then
  `ps2pdf`): it is the engine for PSTricks, and images are then EPS. A
  project whose engine nobody has chosen yet takes, at its first compile,
  XeLaTeX or LuaLaTeX if its preamble loads a package pdfLaTeX cannot
  compile (`fontspec`, `unicode-math`, `xeCJK`, `luacode`…) or asks for it
  with `% !TEX program = xelatex`; a notice says so. A chosen engine stays:
  if pdfLaTeX stops at such a package, the **Log** offers **Compile with
  XeLaTeX** (or LuaLaTeX);
- the **TeX Live version**, also the project's: **Latest**, the default,
  follows Feuillet's updates; a year stays the same for the project, as
  TeX Live 2025, the one arXiv compiles with. Choosing the latest's year
  keeps the project on it when TeX Live moves to a new year;
- the **compile mode**: normal, or fast (draft), which draws images as
  boxes;
- **error handling**: compile despite errors, or stop at the first one;
- **Auto compile**: the project compiles two seconds after
  you stop typing, with what you just wrote. A collaborator's changes
  compile on their side, if they turned it on. Each project has its own
  setting;
- compiling with the cache cleared.

To compile without a connection, or with your computer's TeX Live, see
[Offline](offline.md); for arXiv, Word and Markdown, see
[Exporting](exporting.md).

## Bibliography, index and glossaries

The bibliography (BibTeX or Biber), the index, the glossaries
of the `glossaries` package (glossary, acronyms, symbols, numbers) and the
nomenclature of `nomencl` are made by themselves, in as many runs as needed.
For the server's safety, Feuillet runs `makeindex` itself rather than
`makeglossaries`; xindy and bib2gls are not run.

## Programs the document runs

A document may run programs while compiling (`\write18`,
shell escape): Inkscape for the `svg` package, TikZ's externalization,
PythonTeX, minted, gnuplot… The compile server has no network access: a
document can neither download nor reach anything.

## When a project opens

A project compiles when it opens; its last PDF shows first,
while it compiles. The **Auto-compile on project open** setting (Settings,
Compilation) turns this off.

## The browser compiler

Projects made before Feuillet had TeX Live compiled in the browser: they
move to TeX Live, with their engine, the next time an editor opens them. The
browser compiler is still offered: choose **LaTeX** as the compiler in the
project's details (the pencil next to its name), and the project keeps it.

The browser compiler compiles with BusyTeX (TeX Live 2026), whose files come
from Feuillet's own site; the first load takes half a minute. SwiftLaTeX's
engines are still in the compile options: they compile with TeX Live 2020
and download their files from TeXlyre's server, which does not always
answer; when they cannot load their format, the log says so.

## Understanding an error

The **Log** lists errors and warnings with their file and line; a click goes
to the line. Under each common error, an explanation says what TeX did not
understand and how to fix it, such as an unknown command or an environment
that needs a package. The lines involved are also marked in the editor, and
their tooltip gives the same explanation. These explanations are in the
interface's language.

## The compile's other files

Under the Log, the **Other logs and files** menu lists the
files the last compile wrote on the server: the whole log (`.log`), the
formatted bibliography (`.bbl`), the BibTeX or Biber log (`.blg`), the
`.aux`, and so on. A click downloads the file. The server keeps them while
the editor stays open: after a long pause, compile again to get them.

## From text to PDF, and back

A double click in the PDF goes to the matching line of the text. The sync
button of the editor's toolbar does the reverse: it shows in the PDF where
the cursor is.

[![A double click on a word of the PDF goes to its line in the text, then the sync button highlights in the PDF the sentence of the cursor](media/pdf-text.jpg)](media/pdf-text.mp4)

## Presenting slides

The **Presentation mode** button of the PDF toolbar (the screen on its stand)
shows the PDF alone, full screen on black, one page at a time as large as the
screen allows; it is made for Beamer slides. The arrows, the
space bar, Page Up/Page Down (those of a presentation remote), a click or the
wheel turn the pages; Shift+click goes back, Home and End go to the first and
the last. Links in the PDF still work, and the pointer hides when the mouse
stays still. Escape ends the presentation, at the page reached. To present on
a projector while keeping the editor in view, first open the PDF in a
separate window (**Open output in new window**, beside the compile button),
drag it to the projector, then start presentation mode there.

## The PDF in a dark theme

With a dark theme, the PDF is shown in dark colours: its
pages' colours are inverted on screen, while the PDF itself, downloaded or
presented, keeps its own. The sun button of the PDF toolbar shows it in its
own colours, the moon button in dark colours again; the choice is kept, and
is also in **Settings**, *PDF Output*: **Dark PDF with a dark theme**.
