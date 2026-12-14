# Common problems

*[Français](../fr/problemes.md)*

What most often goes wrong, and what to do. The search, at the top of the
guide, finds the other topics too.

## Compiling

### The project does not compile

The **Log** lists the errors with their file and line; a click goes to the
line, and under each common error an explanation says what TeX did not
understand and how to fix it (see [Understanding an
error](compiling.md#understanding-an-error)). If the error comes from a
package pdfLaTeX does not compile (`fontspec`, `unicode-math`…), the Log
offers **Compile with XeLaTeX**. If nothing changes after a fix, **Clear
cache and compile**, in the compile menu, starts from scratch.

### Citations show as "?"

The bibliography is made by itself, BibTeX or Biber included, in as many
passes as needed: a citation that stays a "?" most often comes from a key
that no `.bib` of the project gives. Open the `.bib`: those keys are listed
above its entries, with **Add its entry**, and a key that differs from an
entry only by case is fixed there (see [Citations](editor.md#citations)).

### The compile stops after three minutes

The Log then says "Compilation stopped after 180 seconds". On a Feuillet
server, each compile is limited in time (three minutes by default, set by
its administrator). The fast (draft) **compile mode**, in the compile menu,
draws images as frames and goes faster.

## Offline

### Feuillet does not open without a connection

It must have been installed in the browser, while connected: **Settings**,
**Connectivity**, **Offline Mode**, **Install** (see [Installing Feuillet
in the browser](offline.md#installing-feuillet-in-the-browser)).

### Offline, the project does not compile

**Prepare offline compiling**, in the compile menu, before leaving: it
downloads the browser compiler and the packages this project needs. Do it
again for each project, and after adding a package (see [Compiling
offline](offline.md#compiling-offline)). With TeX Live installed on your
computer, Feuillet can also use it (see [Compiling with your own TeX
Live](offline.md#compiling-with-your-own-tex-live)).

### The computer's compile server does not answer

When it does not answer after installing, the script says so, with the
command that shows its log. Running the install command again reinstalls
and restarts it (see [Installing it](offline.md#installing-it)).

## Collaborating

### My changes do not reach my collaborators

The indicator at the top of the editor shows **Collab** when live
collaboration works, **Offline** otherwise. Offline, your changes stay in
the browser and go out when the connection is back; nothing is lost. If it
stays offline once the connection is back, reload the page.

### The invitation did not arrive

Feuillet sends the invitation itself if your account's email is confirmed
and the server sends emails; otherwise it opens your email program with the
invitation, for you to send. **Resend**, in **Share**, sends it again;
inviting by the account's name, if it has one, puts the project in its list
without any email (see [Inviting people](collaborating.md#inviting-people)).

### I cannot invite, or the project does not compile on the server

A guest session has no account on the server: it can neither invite nor be
invited, and its own projects compile in the browser. Create an account
(see [Creating an account](getting-started.md#creating-an-account)).

### A tab offers to reload the page

A new version of Feuillet was published: **Reload** saves the open
documents, then opens the new version.

## Account

### I cannot find my projects on another device

Sign in with the same name and password: your project list, the projects
themselves and your preferences follow the account (see [Several
devices](account.md#several-devices)). A guest session's projects stay in
the browser where they were made.

### I forgot my password

**Forgot your password?**, on the sign-in page, sends a link to the
account's confirmed address, or takes a recovery code. Both are prepared
beforehand, in the profile (see [Forgotten
password](account.md#forgotten-password)). Afterwards, your other devices
will have to sign in again, and Claude will have to be connected again.

## Files, GitHub and Claude

### The project linked to a folder does not save there

Only Chrome and Edge let a page write to a folder. In Firefox and Safari,
the project gets a copy of the folder, and **Changes for**, at the bottom
of the editor, downloads the changed files to put back in the folder (see
[From a folder of the
computer](getting-started.md#from-a-folder-of-the-computer)).

### GitHub refuses the token, or the compile file

An expired or revoked token is replaced with **Change token**. To compile
on GitHub at each push, the token needs the **workflow** scope as well as
**repo** (see [Compiling on GitHub at each
push](github.md#compiling-on-github-at-each-push)).

### Claude no longer sees my projects

After a password change, forgotten or not, assistants lose their access:
connect Claude again (see [Connecting Claude](claude.md#connecting-claude)).
It needs an account on the server; a guest session has none.

### A correct word is underlined as a mistake

Right-click, **Add to dictionary**. If the language is wrong, **Settings**,
**Spell checking** sets one (see [Spelling](editor.md#spelling)).
