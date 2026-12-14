# Feuillet guide

*[Français](../fr/README.md)*

Feuillet is an online collaborative LaTeX and Typst editor, linked to
GitHub, that you install on your own server (see
[Running your own server](hosting.md)).

It comes from [TeXlyre](https://texlyre.org) and keeps its editor: LaTeX
and Typst, a visual editor, spell checking, formulas, diagrams. It adds a
server that keeps projects and accounts, with sharing, review, versions,
compiling with TeX Live, GitHub sync, Git and working with Claude.

The interface is in French or English, as chosen in the settings; this
guide names the buttons as they read in English. Its examples write the
server's address `feuillet.example.org`: replace it with yours.

Feuillet shows this guide too: the **?** at the top right of the project
list and of the editor opens it, and the **?** of a dialog or a panel
opens it at the section about it. It is at `/guide/` of your server, and
on GitHub in the `docs` folder.

## Contents

1. [Getting started](getting-started.md): account, project list, new
   project, from a folder, importing (archive, repository, Markdown, Word),
   "Open in Feuillet" links.
2. [The editor](editor.md): visual mode and tables, images, citations,
   BibTeX entries, packages and commands offered, spelling and grammar,
   shortcuts, command palette, settings.
3. [Compiling](compiling.md): engine, TeX Live version, bibliography and
   index, understanding an error, from text to PDF, presenting.
4. [Exporting](exporting.md): arXiv, Word, Markdown.
5. [Offline](offline.md): installing Feuillet in the browser, compiling
   without a connection, compiling with your computer's TeX Live.
6. [Collaborating](collaborating.md): sharing a project, inviting, roles,
   seeing who works where, chat.
7. [Review](review.md): comments, tracked changes, accepting or rejecting.
8. [Versions](versions.md): the project's history, labels, comparing,
   restoring.
9. [GitHub](github.md): linking a project to a repository, pushing, pulling,
   working on a branch and opening a pull request, compiling on GitHub at
   each push, publishing a release with its PDF, working on your computer,
   an "Open in Feuillet" badge for a README.
10. [Git](git.md): cloning a project with Git, pulling and pushing, without
    GitHub.
11. [Claude](claude.md): letting Claude read, compile, comment on and
    suggest changes to your projects.
12. [Account and privacy](account.md): devices, password, deleting, what
    the server keeps.
13. [Common problems](troubleshooting.md): what most often goes wrong, and
    what to do.
14. [Running your own server](hosting.md): what you need, installing,
    settings, updating.
15. [Administering your server](administering.md): the Administration
    page, accounts, backups, alerts, updates.

## What comes from TeXlyre

These features are described in
[TeXlyre's documentation](https://texlyre.org/docs/intro): Typst, language
servers (LSP), the bibliography with Zotero and OpenAlex, draw.io and TikZ
diagrams, the MathLive formula editor, themes and editing keybindings (Vim,
Emacs).

In Feuillet, collaboration goes through Feuillet's server rather than
peer to peer, so TeXlyre's pages on collaboration, file sharing and hosting
do not apply; to host Feuillet, see [Running your own server](hosting.md).

## A question, a problem?

Open an issue on [GitHub](https://github.com/fbastin/Feuillet/issues).
