# Running your own server

*[Français](../fr/heberger.md)*

Feuillet installs on your own machine, at your address, with your accounts
and your projects: for a lab, a course or a team.

This page gives the steps. Each setting is detailed in
[`deploy/README.md`](../../deploy/README.md). Once the server runs,
[Administering your server](administering.md) says what to watch: the
Administration page, backups, alerts, updates.

## What you need

- **A Linux machine** reachable from the Internet, running Ubuntu 24.04 or
  Debian: the install scripts use Docker, systemd and a web server, Apache
  or nginx (another one too, see below). An account that may use `sudo`.
- **An address**, such as `feuillet.example.org`, whose DNS record (`A`,
  `AAAA` or `CNAME`) leads to that machine, with ports 80 and 443 open: the
  Let's Encrypt HTTPS certificate needs them. Feuillet takes the whole
  address, at its root (not `example.org/feuillet/`).
- **Room to compile**, which takes the most. Each year of TeX Live is an
  image of about 3 GB to download, more once unpacked: allow at least 30 GB
  of free disk, plus your projects. The TeX Live server is bounded to 4 GB
  of memory and 4 CPUs, two compiles at a time; the TeX Live 2025 one, to
  3 GB and 3 CPUs; grammar checking (LanguageTool), to 3 GB; the import of
  PDFs (MinerU, about 3 GB to download), to 6 GB and 3 CPUs, which it takes
  only while it reads a PDF. A machine with
  4 CPUs and 8 GB of memory is enough to start with; these bounds are in
  [`deploy/docker-compose.yml`](../../deploy/docker-compose.yml), and
  change in `/etc/feuillet/docker-compose.override.yml` (see below).

## Installing

1. **The software.** On Ubuntu 24.04, with Apache:

   ```
   sudo apt install git curl rsync openssl docker.io docker-compose-v2 apache2 certbot python3-certbot-apache
   ```

   or with nginx:

   ```
   sudo apt install git curl rsync openssl docker.io docker-compose-v2 nginx certbot python3-certbot-nginx
   ```

   Docker Compose must be version 2.24 or newer (`docker compose version`);
   otherwise, take Docker
   [from its own repository](https://docs.docker.com/engine/install/).
   Node.js is not needed: the app comes built from GitHub (step 4). To
   build it yourself, as for a changed copy, take Node.js 24 or newer, for
   instance with [nvm](https://github.com/nvm-sh/nvm): `nvm install 24`.

2. **The code**, with your usual account (not `root`):

   ```
   git clone https://github.com/fbastin/Feuillet.git
   cd Feuillet
   ```

3. **The servers**, giving the address:

   ```
   sudo deploy/install.sh feuillet.example.org
   ```

   The script takes the web server installed, Apache or nginx; if both are,
   name yours: `sudo deploy/install.sh feuillet.example.org nginx`. It first
   checks the machine: if something is missing (Docker, a recent enough
   Docker Compose, certbot's plugin…), it stops and says what to install,
   before changing anything. It keeps
   the address and that choice in `/etc/feuillet/site.env`, creates the
   site's folder (`/var/www/feuillet.example.org`, owned by your account),
   installs the site in it, sets up nightly backups, builds and starts the
   servers with Docker (collaboration, TeX Live, LanguageTool, MinerU), then asks
   for the HTTPS certificate: certbot then asks for an email address and to
   accept its terms. The first time, it downloads a few gigabytes; allow a
   good many minutes.

4. **The app**, without `sudo`, with the same account:

   ```
   deploy/publish.sh
   ```

   It takes the app as GitHub built it for the commit you have (some ten
   minutes after each change of Feuillet, for the 15 latest ones), checks
   it, sets your address in it and copies it to the site's folder. The
   first time, it also downloads the compilers that run in the browser
   (600 MB), which it keeps in `~/.cache/feuillet` until they change. With
   Node.js 24 or newer on the machine, it builds the app instead;
   `deploy/publish.sh --download` or `--build` chooses.

5. **Your account.** Open `https://feuillet.example.org` and choose **Create
   account**. To administer the server, name that account in
   `/etc/feuillet/collab.env`:

   ```
   ADMIN_ACCOUNTS=yourname
   ```

   then `sudo feuillet-compose up -d collab`. Your account menu then offers
   **Administration**: the accounts, the space taken, orphan projects, the
   last backup, and links to create an account. Create your account before
   keeping sign-up to invitations (see below).

To check, `curl https://feuillet.example.org/collab/health` and
`curl https://feuillet.example.org/texlive/health` answer
`{"status":"ok",…}`.

### Another web server

With Caddy, Traefik or a proxy on another machine, run
`sudo deploy/install.sh feuillet.example.org none`: the script installs
everything else, without a web server or certificate. The addresses your
web server must serve and pass on (`/`, `/collab/`, `/texlive/`…) are in
[`deploy/README.md`](../../deploy/README.md), "Another web server";
[`deploy/nginx/routes.conf`](../../deploy/nginx/routes.conf) is a complete
example.

## What to set up next

Everything is in `/etc/feuillet/collab.env`, readable by `root` only;
after each change, `sudo feuillet-compose up -d collab` reads it again
(`sudo deploy/install.sh` too).
[`deploy/README.md`](../../deploy/README.md) describes each setting.

- **Who may create an account**: anyone, by default. With
  `SIGN_UP=invitation`, only whoever receives an invitation to a project or
  a link from the administration page; with also, for instance,
  `SIGN_UP_DOMAINS=example.org`, any address of that domain, confirmed by
  a link mailed to it.
- **Email** (`SMTP_URL`, `MAIL_FROM`): confirming an account's address,
  recovering a forgotten password, sending invitations. Without it,
  accounts recover with their recovery codes, and invitations open in the
  inviter's mail program.
- **Signing in with GitHub, Google or ORCID**: each service asks you to
  register your Feuillet, with its callback address, such as
  `https://feuillet.example.org/collab/github/callback`.
- **Backups**: each night in `/var/backups/feuillet`; a copy on another
  machine is set in `/etc/feuillet/backup.env`. A backup left on the same
  machine does not protect from its disk failing.
- **Years of TeX Live**: the latest, and 2025, arXiv's. On a modest
  machine, copy
  [`deploy/docker-compose.override.example.yml`](../../deploy/docker-compose.override.example.yml)
  to `/etc/feuillet/docker-compose.override.yml`, which removes TeX Live
  2025, then run `sudo deploy/install.sh` again. Your changes to the
  servers go in that file: out of the repository, they stay through every
  update.
- **The template gallery** (128 MB): `deploy/publish.sh --download` copies
  it to a site that has none. With Node.js, `npm run templates:copy` copies
  it into `public/templates/` (out of Git), which
  `deploy/publish.sh --build` then publishes. The site's stays from one
  publication to the next; without it, the gallery is empty.

Claude and Git need nothing set up: the connector is at
`https://feuillet.example.org/collab/mcp`, and projects clone from
`https://feuillet.example.org/collab/git/…`.

## Updating

```
cd Feuillet
git pull
sudo deploy/install.sh
deploy/publish.sh
```

`install.sh` first backs up the data, then rebuilds the servers; projects
and accounts stay. `publish.sh` publishes the new app, which browsers take
at their next visit; the tabs already open offer to reload the page. The
previous app's files stay a week, for those tabs.

## Before opening your server to others

- **Who compiles.** The TeX Live server compiles only for
  an account: the one signed in, or the one that owns a project opened by
  its link. The collaboration server signs a ticket for that, which TeX
  Live checks; `install.sh` makes its key. Knowing the server's address is
  then not enough to use it. If anyone may create an account, anyone may
  still compile: see `SIGN_UP` above.
- **The privacy page** (the **Privacy** link at the bottom of the page)
  says what differs from one server to another from your settings in
  `collab.env`: whom to ask (`PRIVACY_CONTACT`, an email address or a web
  page), the service that sends the emails (recognized from `SMTP_URL` for
  Gmail, otherwise `MAIL_PROVIDER`), how long the web server keeps its logs
  (`WEB_LOG_DAYS`) and how long the backups last. The rest describes
  Feuillet as this repository makes it: if you change what your server
  does, change the page with it, in
  [`src/components/common/PrivacyModal.tsx`](../../src/components/common/PrivacyModal.tsx).
  You answer for your users' data, under the laws that apply to you.
- **The license.** Feuillet is licensed under the AGPL 3.0: if you change
  its code and offer it to others on your server, give them access to the
  changed code. The link to the code, at the bottom of the page, leads to
  the repository named by `organizationName` and `projectName` in
  `texlyre.config.ts`: point it to your copy.

## Uninstalling

`sudo feuillet-compose down -v --rmi local` removes the servers, with their
data (accounts, projects, versions): make a last backup first if anything
should stay. The rest of what `install.sh` set up, the web server's site
and the certificate go as [`deploy/README.md`](../../deploy/README.md) says,
in "Uninstalling". The backups stay until you remove them.
