# The editor

*[Français](../fr/editeur.md)*

A project's page has three parts:

- On the left, the **Files** tree, with the **Collaborators** (see
  [Collaborating](collaborating.md)), **Search** across the project, the
  **Review overview**, the **Versions** and the **Git history**. **New File**
  creates a LaTeX, BibTeX or other file; images can be dropped there too.
  A right click on a file or folder opens its menu (rename, move,
  duplicate, delete…).
- In the middle, the text, in **Code** or **Visual** mode. Visual mode shows
  headings, lists, formulas, figures and tables as in the document; a
  toolbar helps with formatting, and **Ctrl+B** and **Ctrl+I** (**Cmd** on
  a Mac) make the selection bold or italic. Renaming an environment, in
  `\begin{…}` or in `\end{…}`, renames the other too (except while changes
  are tracked, where each change is proposed on its own).
- On the right, the output: the compile **Log** and the PDF. The editor and
  the PDF share the width half and half; the divider can be moved, and the
  proportion chosen follows the window.

## Visual mode and tables

In visual mode, as in Overleaf's table editor, a click in a table selects a
cell and shows its toolbar: rows, columns, alignment, borders, merging and
caption. A double click edits the cell. **Shift** with a click or the arrows
selects several cells of a row; **Merge cells** joins them (`\multicolumn`),
and **Unmerge cells** splits them again. The **Caption** menu puts the
caption above or below the table, or takes it away with its label; a table
without a `table` environment gets one, centred.

## Images and figures

An image pasted in the text, or dropped from the computer, joins the project
in the `images` folder (under its own name, when dropped) and becomes a
figure there. A file dragged from the files tree puts what refers to it: a
figure for an image, `\input` for a `.tex` file, `\bibliography` (or
`\addbibresource` with biblatex) for a `.bib`, `#include` or
`#bibliography` in Typst, else its path.

The **Figure** button of the editor's toolbar takes the image from the
project's files, the computer, another project or a URL, as on Overleaf;
the last two keep their source, to be refreshed as other imported files.
With the cursor at the start of a line (on `\end{document}`, say), the
figure goes before it.

## Citing

In `\cite{…}` (and `\citep`, `\parencite`…), as Overleaf's advanced
reference search, the editor offers the entries of the project's `.bib` files
from any words of their key, authors, title, year or journal, in any order
and whatever the accents: `\cite{einstein 1905`, or `\cite{schrodinger` for
`Schr{\"o}dinger`. **Enter** replaces the words with the chosen key; after a
comma, you search for the next reference.

From a `.bib`'s [entries](#bibtex-entries), **Cite** writes the chosen
entry's citation in the document shown last, where its cursor was, and goes
back to it: `~\cite{key}` after a word, with the command the document uses
most (`\citep`, `\parencite`…); in a citation or just after one, the key
joins it (`\cite{a,b}`). In Typst it is `@key`; in Markdown, `[@key]`. With
track changes on, it is a suggestion.

[![A reference cited from \cite{…} by words of its entry, then another from the entries of the .bib, with Cite](media/cite.jpg)](media/cite.mp4)

## BibTeX entries

A `.bib` file opens on its **Entries**, as JabRef shows them: the list of
entries, to search (any words of any field, whatever the accents) and to sort
by type, key, authors, title, year or where published, then the chosen
entry's fields as a form, with its preview as a reference list prints it.
The form shows the fields the entry's type requires (one of `author` or
`editor` will do for `@book`…), then its optional ones, in BibTeX's or
biblatex's sense: **Fields of** follows the LaTeX files (`biblatex` loaded
or `\addbibresource`), else the way the entries are written, and can be set
for the file. In biblatex, `journal` stands for `journaltitle`, `address` for
`location`, `school` for `institution`, as biber reads them. Each change
(a value, a field added or removed, the key, the type, a new or deleted
entry) is made in the text where it belongs, as if typed: the rest of the
file stays as it was written, collaborators see it at once, and **Text**
shows it; **Cite** cites it in the document shown last ([Citing](#citing));
**In the text** goes to the entry there, and the other way, the
entries open on the one the cursor was in. An entry missing a required
field, with a key another one has, or that cannot be read to its end is
marked in the list; viewers and reviewers only read.

### An entry from a DOI, an arXiv number or an ISBN

**New entry** also takes a DOI, an arXiv number or an ISBN, bare or as a link
(`10.1103/PhysRev.47.777`, `https://arxiv.org/abs/1706.03762`,
`978-0-262-03561-3`), as JabRef's "New entry from ID": the browser asks
Crossref, doi.org (DataCite for arXiv) or Open Library for its data, sending
only the identifier, then shows the entry it makes, with its preview, in the
file's dialect (`journal` or `journaltitle`, `year` or `date`, `eprint` and
its category for arXiv, the book and its series for a chapter) and written
as the file's other entries are (indentation, aligned `=`). The key offered
(`einstein1935`, or `einstein1935a` when taken) can be changed before adding
it, and a reference the file already has is said so. An identifier typed in
the search box that no entry holds is added in one click.

### Citations

The entries also read the project's documents, up to date with what
collaborators type there. The **Citations** column tells how many times each
entry is cited, and in which files: in LaTeX, `\cite`, `\citep`,
`\parencite`, `\textcite`, `\nocite` and the other commands of natbib,
biblatex or apacite, outside comments and verbatim text; in Typst, `@key`
and `#cite(<key>)` (a reference `@name` to a label `<name>` is none); in
Markdown, Pandoc's citations (`[@key, p. 3]`, `@key`, the front matter's
`nocite`), in a file that names a bibliography or cites in brackets,
Quarto's `@fig-…` cross-references aside; the filter next to the search shows the
entries cited, or the others. Keys cited that no `.bib` of the project gives
are listed above: **Add its entry** opens the new entry with that key, from
a DOI or empty, and a key that differs from an entry's only in case
(`Knuth84` for `knuth84`, which biber does not find) is corrected in the
citations. Renaming a key renames its citations in every document too,
unless **Rename them with the key** is unchecked.

### Duplicates

Probable duplicates are told, as JabRef's "Find duplicates" does: two
entries with the same key, DOI or arXiv number (in `eprint`, an arxiv.org
link or Google Scholar's "arXiv preprint arXiv:…"), two books with the same
ISBN, or the same title (a typo apart), first author and year. The
**Probable duplicates** filter shows them one after the other. **Compare and
merge** puts them side by side, field by field, as JabRef's "Merge entries":
you choose the key kept (the cited entry's first), the type and, for each
field that differs, the value; fields only one has are kept, written as the
kept entry writes its own, and the other entry is deleted. The citations of
the key that goes can take the one that stays. **Not the same** dismisses a
pair told wrongly.

### Cleaning up

**Clean up**, as JabRef's "Cleanup entries", offers for all the entries,
those shown or the one chosen: characters encoded twice ("TrÃ©panier",
UTF-8 read as Latin-1, back to "Trépanier"), page ranges (`12-34` as
`12--34`), a DOI without its link, `& % # _` escaped outside math and URLs
(LaTeX stops at them), accents and typography in LaTeX (`é` as `{\'e}`,
which BibTeX needs; biber reads Unicode) and the capitals a style must not
lower, protected in titles (acronyms, and the proper nouns of a title in
sentence case, written `{Monte}` or `{M}onte` as the file does). The proper
nouns the file already protects in a title in sentence case, and never
writes in lower case, are protected in its other titles too, Title Case ones
included: protecting a word by hand once (`{Markov}`) protects it
everywhere. Each change
is shown before it is made and can be unchecked; they are made at once, and
one undo in **Text** takes them back.

## Packages, commands and options offered

In `\usepackage{…}`, `\documentclass{…}`, `\bibliographystyle{…}` and
Beamer's themes (`\usetheme{…}`…), the editor offers, as Overleaf does, every
package, class, BibTeX style and theme of TeX Live, the project's own first
(its `.sty`, `.cls` and `.bst` files). Next to the name stands the TeX Live
package that provides it, when it is called otherwise (`tikz` comes from
`pgf`), and the engine it needs, when it is only for LuaLaTeX or XeLaTeX; the
description of that package shows beside the list, or under it.

The commands and environments of the packages and of the class the project
loads are offered too, with their arguments as fields to fill (**Tab** goes
to the next): `\usepackage{siunitx}` brings `\qty{number}{unit}`,
`\documentclass{beamer}` brings `\frametitle`, and `\begin{` offers `align`
once amsmath is loaded. A package loaded in another file of the project
counts too.

In options, the keys the command takes are offered: `\includegraphics[`
offers `width`, `angle` or `keepaspectratio`, `\usepackage[…]{geometry}`
offers `margin` or `paper`, `\documentclass[` the class's options,
`\begin{tcolorbox}[` tcolorbox's. A key that takes a length or a text comes
with that field selected; after a key that has values, as `labelfont=` of
`\captionsetup`, its values are offered. These lists come from
[TeXstudio](https://github.com/texstudio-org/texstudio)'s.

## Finding your way in the text

With the cursor on a `\begin{…}` or on its `\end{…}`, both are outlined,
as matching brackets are; in red when their names differ.

Above the editor, after the file's path, come the headings the cursor is
under: `/main.tex › Methods › Data` (parts, chapters, sections… in LaTeX,
headings in Typst). A click on one puts the cursor there.

## Spelling

The spell checker underlines mistakes in LaTeX and Typst text; a right click
offers corrections. It knows 15 languages: French, English (United States
and United Kingdom), German, Spanish, Italian, Portuguese (Brazil and
Portugal), Dutch, Catalan, Polish, Russian, Swedish, Danish and Romanian.
Its language follows the document's: babel's or polyglossia's in LaTeX,
`#set text(lang: "en")`'s in Typst, otherwise the one the text is written
in; **Settings**, **Spell checking** sets one. The words added
to the dictionary are seen, removed or added in **Settings**, **Words added
to the dictionary**; your account takes them to your other devices.

## Grammar and style

As Writefull does on Overleaf, grammar and style are checked too, with
LanguageTool on Feuillet's server, in the same languages: mistakes are
underlined in blue (spelling stays red). Hovering a mistake shows the
explanation and the corrections, one click away; **Ignore** puts it aside,
**Turn this rule off** turns the rule off everywhere (rules turned off are
turned on again in **Settings**). Commands, formulas and citations do not
count, nor the spaces before « : ; ! ? » that babel adds. Checking needs an
account signed in to the server, and is turned off in **Settings**,
**Grammar and style checking**.

## Writing in several places

As on Overleaf, you can write in several places at once. **Ctrl+Alt+→**
(**Cmd+Alt+→** on a Mac) selects the word under the cursor, then, at each
press, its next occurrence, and **Ctrl+Alt+←** the previous one;
**Ctrl+Alt+↑** and **Ctrl+Alt+↓** add a cursor on the line above or below; **Ctrl+click** (**Cmd+click**) adds one where
you click (on a link, it follows it, as before); **Alt** while dragging
selects a rectangle, the same columns on several lines. What you type goes
to every cursor, the toolbar buttons (bold, italic…) act on each selection,
one undo takes it all back, and track changes suggests one change per
place. **Escape** goes back to the main cursor alone. **Ctrl+D**
(**Cmd+D**) deletes the line, as on Overleaf.

## Keyboard shortcuts

Overleaf's other shortcuts are there too: **Ctrl+/** comments or
uncomments the lines, **Ctrl+U** and **Ctrl+Shift+U** put the selection (or
the word under the cursor) in upper or lower case, **Ctrl+Shift+L** goes to
a line, **Ctrl+J** shows or hides the review panel and **Ctrl+Shift+A**
turns track changes on or off. The full list opens from the **Keyboard Map** link at the bottom of the
page (behind the **⋯** button when needed).

## The right-click menu

A right-click in the text opens the editor's menu, as on Overleaf: **Cut**,
**Copy**, **Paste**, **Select all**; **Jump to location in PDF** once the
project is compiled; **Add comment** on the selection; for those who may
decide, accepting or rejecting the tracked changes of the selection, and
turning track changes on or off. A right-click outside the selection first
puts the cursor there; on a misspelt word it gives the spelling suggestions,
and Shift+right-click the browser's own menu.

## Focus mode

**Ctrl+Shift+M** (**Cmd+Shift+M**), or the button with four corners next
to the compile button, turns on focus mode, as on Overleaf: the editor and
the PDF alone, without the menu bar, the side panel, the editor's toolbar
and the bottom of the page. The project's name, compiling and the button
stay; the same keys, or the button, turn it off, and so does opening the
search panel (**Ctrl+Shift+F**).

## The command palette

**Ctrl+P** (**Cmd+P**) opens the command palette, as on Overleaf, in focus
mode too: type a few letters of a command or of a file's name, in any order
(`meth chap` finds `chapitres/methode.tex`), then **Enter**. It offers
compiling, going to a line, finding, changing case, formatting, what the
editor's toolbar inserts (bold, figure, table, citation…), commenting the
selection, the review panel and track changes, focus mode, the code or
visual editor, going to the PDF, the side panels (files, search, versions,
Git history, collaborators), sharing, the settings and the keyboard
shortcuts, and every file of the project to open. Each command shows its
keys. **Escape** closes it. With Vim or Emacs keybindings, whose Ctrl+P
moves up a line, **Ctrl+Shift+P** opens it from the editor.

## Editor settings

As in Overleaf's settings, **Settings** sets the editor's **Line height**
(compact, normal or wide, under **Appearance**), its font, among which
**OpenDyslexic Mono**, a font made for dyslexic readers, a **Blinking
cursor** or a still one, and **Auto-close brackets**:
when it is off, typing `{`, `[` or `$` does not write the closing one. In
LaTeX, as on Overleaf, `$` comes in pairs (`$|$`), a lone `(` and quotes are
not closed, and nothing is closed after a backslash (`\$`, `\{`).

When the window is narrow, the least used tools of the editor's toolbar go
into the **…** menu.
