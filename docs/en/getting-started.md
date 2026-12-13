# Getting started

*[Français](../fr/demarrer.md)*

## Creating an account

On Feuillet's home page, choose **Create account** and give a
username, a password and, if you wish, an email address: a link sent there
confirms it, and it will serve if you forget your password (see
[Account](account.md)). The account exists in your
browser and on Feuillet's server: signing in on another device with the same
name and password brings back your projects.

A **guest session** lets you try Feuillet without an account, but it has no
account on the server: nobody can invite it, and it cannot share by
invitation. As on Overleaf, its own projects do not compile on the server,
but in the browser; a project opened by its owner's link does.

Depending on the server, creating an account may take an invitation: to a
project, or a link from its administrator; or an email address of a domain
it accepts, to which it mails a link.

## The project list

The left column sorts projects: **All Projects**, **Your Projects**,
**Shared with You**, **Archived Projects** and **Trash**. As on Overleaf,
each card says when the project was last changed, and by whom ("by you" for
yourself), from its last version. It also offers:

- **Open**;
- **Make a copy**, which creates a project of your own with the same
  documents and files, without the chat or the versions;
- **Download PDF** of a LaTeX project: Feuillet compiles it at once with
  TeX Live, its main document, engine and TeX Live version, then downloads
  the PDF under its name;
- **Archive**, to put a project away without deleting it;
- **Move to trash**, from where it can be restored (**Restore**) or deleted
  (**Delete for good**). Deleting one of your projects for good also erases
  it from the server, for its collaborators as well;
- for a project shared with you, **Leave project**
  (see [Collaborating](collaborating.md)).

The tags given to projects (in **Edit Project**) filter the list. As on
Overleaf, each tag can have a color: the palette button next to **All tags**
offers nine, any other, or none. The colors follow your account to your
other devices.

### New project

**New Project** offers templates: blank, example, article, book, letter,
homework, poster, presentation, report, thesis, CV. The project compiles
with TeX Live from the start.

### From a folder of the computer

**New Project from a Folder** (the folder icon beside **New Project**, or
**Start from a folder** in the **New Project** window) makes a project of a
folder of your computer in one step, with its subfolders, as TeXstudio opens
a folder. The project takes the folder's name. You can also drop the folder
on the project list. What a compile wrote beside a `.tex` file (`main.aux`,
`main.log`, `main.pdf`...) stays on the computer: Feuillet compiles again.
The `.bbl` and the index come with the sources.

- In Chrome and Edge, the project stays linked to the folder, both ways:
  what you change in Feuillet is saved in the folder, and what you change in
  the folder with another editor comes back into Feuillet when you return to
  the tab. The link holds for that browser; the folder's name, at the bottom
  of the editor, shows it, and turns red when the browser asks for access
  again. **Open Folder from Disk**, at the top of a project's files, links an
  existing project to a folder the same way.
- Firefox and Safari do not let a page write into a folder: the project gets
  a copy of the folder, as when a folder is dropped in any browser. To save
  your changes in the folder, **Changes for** (followed by the folder's
  name), at the bottom of the editor, downloads only the files changed since
  the import or the last download: a single file as itself, to save in its
  place, or several in a `.zip` archive, with their paths, to unpack in the
  folder over its files (`unzip -o`). It also says which files the project
  no longer has. This browser remembers it for that folder. A single file
  also downloads from the file tree's ⋮ menu (**Download**); `git pull` in
  the project's clone (see [Git](git.md)) or the project's `.zip` archive
  give the whole project. In Firefox, "Always ask you where to save files"
  (Settings, General) lets you choose the folder at each download.

### Import

**Import** creates a project from:

- a folder of the computer (see above);
- a `.zip` archive, such as a project downloaded from Overleaf;
- a GitHub, GitLab, Gitea or Forgejo repository (see also
  [GitHub](github.md));
- a web address (a repository or an archive);
- TeXlyre's template gallery;
- a Markdown file (`.md`), or a `.zip` archive with one and its images, as
  Overleaf's "Import Markdown": Pandoc, on Feuillet's server, makes a LaTeX
  document of it (`main.tex`, beside the Markdown), in its language, with its
  title, sections, emphasis, lists, links, tables, math and images. For
  accounts;
- a Word document (`.docx`), as Overleaf's import of Word documents: see
  below.

### From a Word document

**From a Word Document** makes a LaTeX project of a Word document (`.docx`).
Pandoc, on Feuillet's server, converts it to `main.tex`, beside the
document, which stays in the project: the Word export takes its styles. A
LibreOffice text (`.odt`) is imported once saved in Word's format. The LaTeX
document keeps:

- the title, the sections (numbered if Word numbered them, by hand too:
  "1.2 Background" becomes `\subsection{Background}`), lists, footnotes,
  tables, Word's equations, in LaTeX, and the document's language;
- the pictures, in the `images` folder, at their width on the page; Word's
  drawings (EMF, WMF) become PDF. A picture followed or preceded by its
  caption ("Figure 1: …", or the Caption style) becomes a figure, and a table
  gets its caption, without the number, which LaTeX gives;
- the table of contents, as `\tableofcontents`, and that of figures or
  tables;
- Zotero's and Mendeley's citations, as biblatex citations (`\autocite`),
  their references in `references.bib`, in the biblatex style closest to the
  document's (APA, author-year, numeric, notes…); the bibliography goes
  where Word had it;
- comments, with their replies, and whether they were resolved, as
  Feuillet's comments; tracked changes as suggestions, to accept or reject
  like any other (see [Collaborating](collaborating.md)).

What LaTeX cannot take over (Word's charts and SmartArt graphics, a picture
in another format) is said in a comment at the top of `main.tex`. Word's
layout (fonts, margins, colours) is not kept: LaTeX's is used. For
accounts.

### Open in Feuillet

As "Open in Overleaf", a link or a form on another page creates a project in
Feuillet. The address is the server's followed by `/docs`
(`https://feuillet.example.org/docs`), with the same fields as Overleaf's
(`https://www.overleaf.com/docs`): replacing one with the other is enough.

- `snip_uri`: the address of a file (`.tex`, `.bib`, image…) or of a `.zip`
  archive, or a `data:` address. Several files:
  `snip_uri[]=…&snip_uri[]=…`;
- `snip` or `encoded_snip`: LaTeX code, as is or encoded
  (`encodeURIComponent`). Without `\documentclass`, it goes into Overleaf's
  preamble (12 pt article, `amsmath`, `tikz`);
- `snip_name` (or `snip_name[]`): each file's name, in order;
- `engine`: `pdflatex`, `latex_dvipdf` (the LaTeX engine), `xelatex` or
  `lualatex`;
- `main_document`: the main document;
- `visual_editor=true`: offers the visual editor.

A link is followed with GET; a form is sent with POST
(`application/x-www-form-urlencoded`, up to 10 MB). Feuillet shows the files
and where they come from, and creates the project only when you ask; without
an open account, it first asks you to sign in. The server downloads files
from other sites for your account, as adding a file **From external URL**
does. It keeps the request for 30 minutes, in memory only: after that, open
the link again.

For a public GitHub repository, this badge opens a copy of the repository
(replace `feuillet.example.org` with the server's address and `OWNER/REPO`
with the repository):

```markdown
[![Open in Feuillet](https://feuillet.example.org/badges/open-in-feuillet.svg)](https://feuillet.example.org/docs?snip_uri=https://github.com/OWNER/REPO/archive/HEAD.zip)
```

The French badge is `badges/ouvrir-dans-feuillet.svg`. To keep the project
linked to the repository and push your changes to it, import the repository
from GitHub instead (see [GitHub](github.md)).

## The editor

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

In visual mode, as in Overleaf's table editor, a click in a table selects a
cell and shows its toolbar: rows, columns, alignment, borders, merging and
caption. A double click edits the cell. **Shift** with a click or the arrows
selects several cells of a row; **Merge cells** joins them (`\multicolumn`),
and **Unmerge cells** splits them again. The **Caption** menu puts the
caption above or below the table, or takes it away with its label; a table
without a `table` environment gets one, centred.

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

In `\cite{…}` (and `\citep`, `\parencite`…), as Overleaf's advanced
reference search, the editor offers the entries of the project's `.bib` files
from any words of their key, authors, title, year or journal, in any order
and whatever the accents: `\cite{einstein 1905`, or `\cite{schrodinger` for
`Schr{\"o}dinger`. **Enter** replaces the words with the chosen key; after a
comma, you search for the next reference.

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
shows it; **In the text** goes to the entry there, and the other way, the
entries open on the one the cursor was in. An entry missing a required
field, with a key another one has, or that cannot be read to its end is
marked in the list; viewers and reviewers only read.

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

With the cursor on a `\begin{…}` or on its `\end{…}`, both are outlined,
as matching brackets are; in red when their names differ.

Above the editor, after the file's path, come the headings the cursor is
under: `/main.tex › Methods › Data` (parts, chapters, sections… in LaTeX,
headings in Typst). A click on one puts the cursor there.

The spell checker underlines mistakes in LaTeX and Typst text; a right click
offers corrections. It knows 15 languages: French, English (United States
and United Kingdom), German, Spanish, Italian, Portuguese (Brazil and
Portugal), Dutch, Catalan, Polish, Russian, Swedish, Danish and Romanian.
Its language follows the document's: babel's or polyglossia's in LaTeX,
`#set text(lang: "en")`'s in Typst, otherwise the one the text is written
in; **Settings**, **Spell checking** sets one. The words added
to the dictionary are seen, removed or added in **Settings**, **Words added
to the dictionary**; your account takes them to your other devices.

As Writefull does on Overleaf, grammar and style are checked too, with
LanguageTool on Feuillet's server, in the same languages: mistakes are
underlined in blue (spelling stays red). Hovering a mistake shows the
explanation and the corrections, one click away; **Ignore** puts it aside,
**Turn this rule off** turns the rule off everywhere (rules turned off are
turned on again in **Settings**). Commands, formulas and citations do not
count, nor the spaces before « : ; ! ? » that babel adds. Checking needs an
account signed in to the server, and is turned off in **Settings**,
**Grammar and style checking**.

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

Overleaf's other shortcuts are there too: **Ctrl+/** comments or
uncomments the lines, **Ctrl+U** and **Ctrl+Shift+U** put the selection (or
the word under the cursor) in upper or lower case, **Ctrl+Shift+L** goes to
a line, **Ctrl+J** shows or hides the review panel and **Ctrl+Shift+A**
turns track changes on or off. The full list opens from the **Keyboard Map** link at the bottom of the
page (behind the **⋯** button when needed).

A right-click in the text opens the editor's menu, as on Overleaf: **Cut**,
**Copy**, **Paste**, **Select all**; **Jump to location in PDF** once the
project is compiled; **Add comment** on the selection; for those who may
decide, accepting or rejecting the tracked changes of the selection, and
turning track changes on or off. A right-click outside the selection first
puts the cursor there; on a misspelt word it gives the spelling suggestions,
and Shift+right-click the browser's own menu.

**Ctrl+Shift+M** (**Cmd+Shift+M**), or the button with four corners next
to the compile button, turns on focus mode, as on Overleaf: the editor and
the PDF alone, without the menu bar, the side panel, the editor's toolbar
and the bottom of the page. The project's name, compiling and the button
stay; the same keys, or the button, turn it off, and so does opening the
search panel (**Ctrl+Shift+F**).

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

As in Overleaf's settings, **Settings** sets the editor's **Line height**
(compact, normal or wide, under **Appearance**), its font, among which
**OpenDyslexic Mono**, a font made for dyslexic readers, a **Blinking
cursor** or a still one, and **Auto-close brackets**:
when it is off, typing `{`, `[` or `$` does not write the closing one. In
LaTeX, as on Overleaf, `$` comes in pairs (`$|$`), a lone `(` and quotes are
not closed, and nothing is closed after a backslash (`\$`, `\{`).

When the window is narrow, the least used tools of the editor's toolbar go
into the **…** menu.

## Compiling

**Ctrl+Enter** (or **Cmd+Enter**) compiles the project with TeX Live, on
Feuillet's server; so does **Ctrl+S** (**Cmd+S**), as on Overleaf. The menu next to the compile button offers:

- the project's **main document** and **engine** (pdfLaTeX, LaTeX, XeLaTeX
  or LuaLaTeX), the same for every collaborator. As on Overleaf and arXiv,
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
- **Auto compile**, as Overleaf's: the project compiles two seconds after
  you stop typing, with what you just wrote. A collaborator's changes
  compile on their side, if they turned it on. Each project has its own
  setting;
- compiling with the cache cleared.

As on Overleaf, the bibliography (BibTeX or Biber), the index, the glossaries
of the `glossaries` package (glossary, acronyms, symbols, numbers) and the
nomenclature of `nomencl` are made by themselves, in as many runs as needed.
For the server's safety, Feuillet runs `makeindex` itself rather than
`makeglossaries`; xindy and bib2gls are not run.

As on Overleaf, a document may run programs while compiling (`\write18`,
shell escape): Inkscape for the `svg` package, TikZ's externalization,
PythonTeX, minted, gnuplot… The compile server has no network access: a
document can neither download nor reach anything.

As on Overleaf, a project compiles when it opens; its last PDF shows first,
while it compiles. The **Auto-compile on project open** setting (Settings,
Compilation) turns this off.

Projects made before Feuillet had TeX Live compiled in the browser: they
move to TeX Live, with their engine, the next time an editor opens them. The
browser compiler is still offered: choose **LaTeX** as the compiler in the
project's details (the pencil next to its name), and the project keeps it.

The browser compiler compiles with BusyTeX (TeX Live 2026), whose files come
from Feuillet's own site; the first load takes half a minute. SwiftLaTeX's
engines are still in the compile options: they compile with TeX Live 2020
and download their files from TeXlyre's server, which does not always
answer; when they cannot load their format, the log says so.

### Offline

Your projects are kept in the browser: you write in them without a
connection as usual, and your changes go to your collaborators once you are
connected again. Live collaboration, signing in with two-factor
authentication and what goes through the server (Word export, Git, GitHub)
wait for the connection.

For Feuillet itself to open without a connection, install it in the
browser, while connected: Feuillet keeps nothing without your consent.
**Settings**, **Connectivity**, **Offline Mode**, **Install** downloads its
files (about 24 MB); the browser may ask you to allow storing them
persistently, so that it does not clear them when space runs short. An
installed Feuillet updates with each new version.

Offline, a project that compiles on TeX Live compiles in the browser
(BusyTeX, TeX Live 2026), with the same engine; the footer then reads
**LaTeX (offline, in the browser)**. Back online, it compiles on TeX Live
again. Nothing changes for your collaborators.

**Prepare offline compiling**, in the compile menu (the arrow next to the
compile button), first says what it will download, and waits for your
consent:

- Feuillet itself, unless it is installed already;
- BusyTeX, the compiler that runs in the browser (about 45 MB), with its
  packages (about 200 MB with TeX Live Recommended, the default **BusyTeX
  preloaded bundle** of the compile settings);
- the packages this project needs besides (`babel`'s French, for instance),
  through a test compile in the browser.

The menu then shows **Ready to compile offline**. BusyTeX and its packages
serve all your projects; the test compile, this project only: do it again
for each project you will need offline, and after adding a package to it. A
project that was not prepared still tries to compile offline; when that
fails, the log says why.

If TeX Live is installed on your computer, Feuillet can use it instead of
BusyTeX, through its compile server installed on the computer (next
section). Offline, and when Feuillet's server does not answer, the projects
compile with it; preparing offline compiling then installs only Feuillet
itself.

Everything is removed in the same place: **Settings**, **Connectivity**,
**Offline Mode**, **Uninstall** for Feuillet, **Remove** for BusyTeX and its
packages. Your projects stay in the browser.

When a new version of Feuillet is published, the open tabs say so:
**Reload** saves the open documents, then opens the new version.

### Compiling with your own TeX Live

Feuillet's compile server can also run on your computer, with the TeX Live
installed on it: offline, and when Feuillet's server does not answer, the
projects compile with it. It takes TeX Live (or MiKTeX on Windows) with
`latexmk`, and Node.js 20 or newer; Pandoc too, for Word.

**Settings**, **Connectivity**, **Offline Mode**, **TeX Live of this
computer** gives the command that installs it, to copy into a terminal on
Linux and macOS:

```
curl -fsSL https://feuillet.example.org/local-texlive/feuillet-texlive.sh | sh -s -- https://feuillet.example.org
```

and into PowerShell on Windows:

```
& ([scriptblock]::Create((irm https://feuillet.example.org/local-texlive/feuillet-texlive.ps1))) https://feuillet.example.org
```

The script (**Read the script**) says what it will install and waits for
your consent. It asks for no administrator rights and installs only:

- the server and the `ws` library, in `~/.local/share/feuillet-texlive`
  (`%LOCALAPPDATA%\feuillet-texlive` on Windows);
- what starts it when your session opens: a systemd service on Linux
  (`~/.config/systemd/user/feuillet-texlive.service`), launchd on macOS
  (`~/Library/LaunchAgents/org.feuillet.texlive.plist`), on Windows a
  **Feuillet TeX Live** value of your account's `Run` key, which starts it
  without a window.

With MiKTeX, `latexmk` needs Perl (Strawberry Perl), and MiKTeX must
install missing packages without asking: the server, without a window,
cannot answer its question. The script checks it and says so.

The server listens on `127.0.0.1:7045`, for Feuillet's pages only. Running
the command again updates it. Then, in the same panel, **Use the TeX Live of
this computer** checks that it answers and uses it: the panel then says
which year of TeX Live it has. Your browser may ask you to let Feuillet
reach your computer.

**Stop using it** goes back to BusyTeX offline. The command the panel then
gives removes the server and its service, after saying what it removes:

```
curl -fsSL https://feuillet.example.org/local-texlive/feuillet-texlive.sh | sh -s -- --uninstall
```

(on Windows, the same PowerShell command, ending with `-Uninstall`).

Node.js and TeX Live stay. With port 7045 taken, `FEUILLET_TEXLIVE_PORT=7046`
before `sh` chooses another (on Windows, `$env:FEUILLET_TEXLIVE_PORT = 7046`
before the command): then give `ws://127.0.0.1:7046/` as the **TeX Live
server of this computer** (**Settings**, **Compilation**).

That server asks for no account: a guest session compiles with it too.
Feuillet sends it `feuillet.sty`, unless the project has its own copy.
You may also run it yourself:

```
git clone https://github.com/fbastin/Feuillet.git
cd Feuillet/server/texlive
npm ci --omit=dev
HOST=127.0.0.1 ALLOWED_ORIGINS=https://feuillet.example.org node server.js
```

then give `ws://127.0.0.1:7045/` as the **TeX Live server of this
computer**.

`ALLOWED_ORIGINS` lets only Feuillet connect to it. Documents read there
only their own files and TeX Live's (no absolute path, nothing above the
main document's folder), and run no programs there: `\write18` is
restricted, as in an ordinary TeX Live installation.

### Understanding an error

The **Log** lists errors and warnings with their file and line; a click goes
to the line. Under each common error, an explanation says what TeX did not
understand and how to fix it, such as an unknown command or an environment
that needs a package. The lines involved are also marked in the editor, and
their tooltip gives the same explanation. These explanations are in the
interface's language.

### The compile's other files

Under the Log, the **Other logs and files** menu lists, as on Overleaf, the
files the last compile wrote on the server: the whole log (`.log`), the
formatted bibliography (`.bbl`), the BibTeX or Biber log (`.blg`), the
`.aux`, and so on. A click downloads the file. The server keeps them while
the editor stays open: after a long pause, compile again to get them.

### Submitting to arXiv

In the export menu (the arrow next to the download button), **Package for
arXiv (.zip)** compiles the project, then downloads an archive ready to
upload to arXiv:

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

### Word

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

### Markdown

In the same menu, **Markdown (.md)** converts the project to GitHub
Markdown with Pandoc, as Overleaf's export, then downloads it: the
sections, emphasis, lists, links, tables, footnotes and math (`$…$`), the
files the main document includes, and the citations written out from the
project's bibliography, followed by the references, in the document's
language. When the document shows images, a `.zip` holds the Markdown and
those images. What Markdown cannot say (page layout, cross-reference
labels, commands of your own) is left out: the menu says so. The command
palette (**Ctrl+P**) has **Export to Markdown** too.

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

### From text to PDF, and back

A double click in the PDF goes to the matching line of the text. The sync
button of the editor's toolbar does the reverse: it shows in the PDF where
the cursor is.

### Presenting slides

The **Presentation mode** button of the PDF toolbar (the screen on its stand)
shows the PDF alone, full screen on black, one page at a time as large as the
screen allows, as on Overleaf; it is made for Beamer slides. The arrows, the
space bar, Page Up/Page Down (those of a presentation remote), a click or the
wheel turn the pages; Shift+click goes back, Home and End go to the first and
the last. Links in the PDF still work, and the pointer hides when the mouse
stays still. Escape ends the presentation, at the page reached. To present on
a projector while keeping the editor in view, first open the PDF in a
separate window (**Open output in new window**, beside the compile button),
drag it to the projector, then start presentation mode there.

### The PDF in a dark theme

With a dark theme, as on Overleaf, the PDF is shown in dark colours: its
pages' colours are inverted on screen, while the PDF itself, downloaded or
presented, keeps its own. The sun button of the PDF toolbar shows it in its
own colours, the moon button in dark colours again; the choice is kept, and
is also in **Settings**, *PDF Output*: **Dark PDF with a dark theme**.
