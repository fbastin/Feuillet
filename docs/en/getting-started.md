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
invitation. Its own projects do not compile on the server,
but in the browser; a project opened by its owner's link does.

Depending on the server, creating an account may take an invitation: to a
project, or a link from its administrator; or an email address of a domain
it accepts, to which it mails a link.

## The project list

The left column sorts projects: **All Projects**, **Your Projects**,
**Shared with You**, **Archived Projects** and **Trash**.
Each card says when the project was last changed, and by whom ("by you" for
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

The tags given to projects (in **Edit Project**) filter the list.
Each tag can have a color: the palette button next to **All tags**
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
The `.bbl` and the index come with the sources, as does the PDF of a figure
compiled apart (`figures/schema.tex`) that your documents show.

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
  no longer has. This browser remembers it for that folder. If a download
  did not reach the folder, click again: when nothing changed since,
  **Download them all again** gives all the changes since the import once
  more. A single file also downloads from the file tree's ⋮ menu (**Download**); `git pull` in
  the project's clone (see [Git](git.md)) or the project's `.zip` archive
  give the whole project. In Firefox, "Always ask you where to save files"
  (Settings, General) lets you choose the folder at each download.

### Import

**Import** creates a project from:

- a folder of the computer (see above);
- a `.zip` archive, such as a project downloaded from another online editor;
- a GitHub, GitLab, Gitea or Forgejo repository (see also
  [GitHub](github.md));
- a web address (a repository or an archive);
- the template gallery (articles, presentations, letters, CVs…);
- a Markdown file (`.md`), or a `.zip` archive with one and its images:
  Pandoc, on Feuillet's server, makes a LaTeX
  document of it (`main.tex`, beside the Markdown), in its language, with its
  title, sections, emphasis, lists, links, tables, math and images. For
  accounts;
- a Word document (`.docx`): see below;
- a PDF: see further down.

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

### From a PDF

**From a PDF** makes a LaTeX project of a PDF whose source you no longer
have. [MinerU](https://github.com/opendatalab/MinerU), free software that
runs on Feuillet's server, reads its pages; the PDF goes to no other service,
and the server erases it once read. It stays in the project, beside the LaTeX
document, where a line of comment marks where each page starts. The LaTeX
document has:

- the title, authors, abstract, sections and lists;
- the formulas, in LaTeX, numbered as in the PDF;
- the tables, and the figures, as images in the `figures` folder, with their
  captions;
- the footnotes, at their marks;
- the bibliography, as `thebibliography`, and what the text refers to
  ("equation (2)", "Figure 1", "[3]") as `\eqref`, `\ref` and `\cite`.

It is a starting point, **to proofread beside the PDF**:

- a formula may be read wrong with nothing to tell it: the document compiles
  all the same. Check them all; those MinerU did not give whole stay as text,
  in a frame;
- a PDF holds neither the author's commands, nor their environments
  (theorems, algorithms), nor their `.bib` file: theorems and algorithms
  become text;
- the layout (columns, fonts, margins) is not kept;
- scanned pages are less sure, handwriting even less.

Reading takes 15 to 35 seconds a page, and PDFs go one at a time: leave the
window open, closing it stops the import. 40 pages at most at once, and
50 MB: for a book, choose the pages. For accounts, if the server offers it.

### Open in Feuillet

A link or a form on another page creates a project in Feuillet. The
address is the server's followed by `/docs`
(`https://feuillet.example.org/docs`), with these fields:

- `snip_uri`: the address of a file (`.tex`, `.bib`, image…) or of a `.zip`
  archive, or a `data:` address. Several files:
  `snip_uri[]=…&snip_uri[]=…`;
- `snip` or `encoded_snip`: LaTeX code, as is or encoded
  (`encodeURIComponent`). Without `\documentclass`, it goes into a simple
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
