# Offline

*[Français](../fr/hors-ligne.md)*

Your projects are kept in the browser: you write in them without a
connection as usual, and your changes go to your collaborators once you are
connected again. Live collaboration, signing in with two-factor
authentication and what goes through the server (Word export, Git, GitHub)
wait for the connection.

## Installing Feuillet in the browser

For Feuillet itself to open without a connection, install it in the
browser, while connected: Feuillet keeps nothing without your consent.
**Settings**, **Connectivity**, **Offline Mode**, **Install** downloads its
files (about 24 MB); the browser may ask you to allow storing them
persistently, so that it does not clear them when space runs short. An
installed Feuillet updates with each new version.

When a new version of Feuillet is published, the open tabs say so:
**Reload** saves the open documents, then opens the new version.

## Compiling offline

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
  from Feuillet's TeX Live server, through a test compile in the browser.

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

## Compiling with your own TeX Live

Feuillet's compile server can also run on your computer, with the TeX Live
installed on it: offline, and when Feuillet's server does not answer, the
projects compile with it. It takes TeX Live (or MiKTeX on Windows) with
`latexmk`, and Node.js 20 or newer; Pandoc too, for Word, and Ghostscript
for its figures.

### Installing it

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

### No longer using it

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

### Running it yourself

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

## Removing it all

Everything is removed in the same place: **Settings**, **Connectivity**,
**Offline Mode**, **Uninstall** for Feuillet, **Remove** for BusyTeX and its
packages. Your projects stay in the browser.
