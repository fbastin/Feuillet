# Versions

*[Français](../fr/versions.md)*

The server saves a version of the project shortly after each change, with
the names of those who made it. The **Versions** tab of the left column
shows them, newest first, with the files that changed.

## Labelling

**Label this version** names a version, such as "Submitted". **Label the
project as it is now** does the same for the current state. Labelled
versions are kept for good; the others, the latest 1000.

## Comparing

**Compare** on a version, then checking another version, shows their
differences in the editor at once, side by side, for the first file that
differs. **Comparison** lists those files; a click on another shows its
own. **Stop comparing** goes back to the text.

[![Two versions checked in the Versions tab, and at once their differences in main.tex, side by side](media/versions.jpg)](media/versions.mp4)

## Restoring

- **Restore this file** brings a file back as it was in the version,
  including a file deleted since.
- **Restore** brings every file of the project back as it was in the
  version; files added since are kept.

A restore is a change too: it makes a new version, and nothing is lost.

## Undoing the changes of one version

**Undo these changes** (the round arrow of a version) takes back only what
that version changed, and keeps what was done since, as `git revert` does:
a collaborator's edits, an « Accept all » too quick, or a pass of Claude,
without losing the work that followed.

- The files it changed are put back as they were before it, except for the
  passages changed since. A file changed since at the same places is left
  as it is, and named.
- The files it deleted come back.
- The files it added are kept, and named: delete them if they should go.

The undo is a change too, with its own version, which can be undone in
turn. The oldest version kept cannot be undone: there is nothing before it.

## Downloading

**Download this version (.zip)** gives the files of the version, the text
without comments or tracked changes.

## And the Git history?

The **Git history** tab shows the commits of the repository linked to the
project; see [GitHub](github.md).
