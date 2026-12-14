# Administering your server

*[Français](../fr/administrer.md)*

This page is for whoever runs a Feuillet server, once installed (see
[Running your own server](hosting.md)): what to watch and what to do
afterwards. Commands run on the server, with `sudo`;
[`deploy/README.md`](../../deploy/README.md) describes each setting in
detail.

## Becoming an administrator

Administrator accounts are named in `/etc/feuillet/collab.env`,
comma-separated:

```
ADMIN_ACCOUNTS=yourname
```

then `sudo deploy/install.sh`. Those accounts find **Administration** in
their account menu, at the top right. The names are taken as they are:
before deleting an account named there, take its name out, or someone could
make an account with that name and administer the server.

## The Administration page

As Overleaf Server's admin panel, it shows:

- **Server**: since when it runs, open documents and connections, projects
  (and those **Without an owner**), when the servers' images were last
  refreshed (**Images refreshed**), and the space taken by documents,
  files, versions, accounts and Git repositories, with what is left on the
  disk;
- **Emails**: those sent in the last 24 hours, against the daily limit
  (`MAIL_DAILY_LIMIT`);
- **Backups**: the last one, whether it failed, is more than a day old or
  stays on this machine, and the last restore check;
- **Email alerts**: how many administrators they reach;
- **Compiling**: each TeX Live server's compiles running and waiting, and
  since it started those with errors, stopped at the time limit or refused
  for lack of room, how long they took and waited; and whether LanguageTool
  answers;
- **Creating accounts**, when sign-up is kept to invitations: the links to
  create an account (see below);
- **Accounts**: every account, when it was made and last used, its
  signed-in devices, how many projects it owns and is a member of, the
  space they take, whether its email address is confirmed and whether it
  has two-factor authentication. Neither the address nor the projects'
  names or contents are shown, as the privacy page says;
- **Orphan projects**: those no one can find any more (on no list and owned
  by none, as a guest session's project; missing from their owner's list;
  left by a deleted account; or deleted but with contents left on the
  disk), with why, when they last changed, their members and their space.

An account may be deleted there, once its name is typed, as its owner would
from the profile: with the projects it owns, for their collaborators too.
Neither your own account nor another administrator's is deleted there.
Checked orphan projects are deleted at once (**Delete selected**): their
documents, files and versions are erased, and none of their links opens
them again. One claimed or listed meanwhile stays.

## Who may create an account

By default, anyone may create an account, as on overleaf.com. For a lab, a
course or a team, keep that to invitations, in `/etc/feuillet/collab.env`:

```
SIGN_UP=invitation
SIGN_UP_DOMAINS=example.org
```

then `sudo deploy/install.sh`. An account is then created only with:

- a personal invitation to a project, by email or by its link (the
  **Share** dialog);
- a link from the Administration page (**Creating accounts**, **New link
  to create an account**): it makes one account within 7 days, shows only
  when made, and may be taken back;
- with `SIGN_UP_DOMAINS` and email turned on, an address of those domains
  or their subdomains: the sign-up form asks for it and mails a link, valid
  24 hours.

Accounts that exist stay. Create your own account before
`SIGN_UP=invitation`, and name it in `ADMIN_ACCOUNTS`.

## Backups

`install.sh` sets up a backup of the data each night at 4:30, and makes
one before each update: documents, files, accounts, project links,
versions, assistant connections and Git repositories, in
`/var/backups/feuillet/<date>/`, readable by root only. The latest 14 are
kept; `/var/log/feuillet-backup.log` tells how each went. The
collaboration server is paused a few seconds while they are read; open
connections wait.

These backups are on the server's own disk: if it fails, they go with it.
`BACKUP_COPY_TO`, in `/etc/feuillet/backup.env`, also copies them
elsewhere each night, to another disk of the machine or to another machine
(with rsync over SSH):

```
BACKUP_COPY_TO=/media/usb/feuillet-backups
```

Only `/etc/feuillet/collab.env` is not backed up: it holds the server's
secrets (keys, the email password). Keep a copy of it elsewhere, in a
password manager for instance.

To put a backup back (what changed since is lost, but the current data is
backed up first, so a restore can be undone the same way):

```
sudo ls /var/backups/feuillet
sudo feuillet-restore /var/backups/feuillet/2026-11-03T043000
```

### Checking that a backup restores

A backup is only worth what its restore is. On the 3rd of each month, the
latest backup is restored apart, without touching the server or its data:
each archive is checked, and its copy in `BACKUP_COPY_TO` compared; every
document, account and file is read again, then a copy of the server, cut
off from the network, must start on them. The Administration page shows
the last check, and `/var/log/feuillet-restore-check.log` tells how each
went. To run one now:

```
sudo feuillet-restore-check
```

## Email alerts

The collaboration server mails the administrators (at their confirmed
address, in their language) when it needs them, rather than waiting for
them to open the Administration page:

- the last backup failed, none was made for 30 hours, or its copy
  elsewhere failed;
- the last restore check failed, or is more than 40 days old;
- the last refresh of the images failed, or is more than 40 days old; a new
  year of TeX Live came out;
- the projects' disk has less than 2 GB or 5 % free;
- the TeX Live server, or LanguageTool, did not answer twice in a row.

It checks every 15 minutes. A problem is told when it starts, again each
day it lasts (each week for a new year of TeX Live), and when it ends. It
needs emails (`SMTP_URL` and `MAIL_FROM`) and an administrator with a
confirmed address: the **Email alerts** card says how many they reach.

A server that is down cannot tell anyone. The GitHub workflow
`.github/workflows/uptime.yml` checks the site from outside each hour (the
page, the servers, and that the TLS certificate has more than 14 days
left), and GitHub sends an email when it fails. In your copy of the
repository, set the repository variable `FEUILLET_SITE` to your server's
address, and turn on workflow notifications in your GitHub settings.

## Updates

- **Feuillet**: `git pull`, `sudo deploy/install.sh` then
  `deploy/publish.sh` (see [Updating](hosting.md#updating)). Open tabs then
  offer to reload the page.
- **The servers' images** (Node.js, Debian, Java, TeX Live): on the 10th of
  each month, they are rebuilt on fresh base images, for their security
  fixes and TeX Live's package updates. The servers whose image changed
  restart, a few seconds each; if they are not healthy again within five
  minutes, the previous images are put back. The data is not touched. The
  Administration page shows the last refresh, and
  `/var/log/feuillet-refresh-images.log` tells how each went. To run one
  now: `sudo feuillet-refresh-images`.
- **A new year of TeX Live** (around April): the monthly refresh never
  changes the year; the alerts remind you each week. The move is made by
  hand, as `deploy/README.md` says in "Years of TeX Live", keeping the
  previous year for the projects that ask for it.

## Logs

| What | Where |
| --- | --- |
| Backups | `/var/log/feuillet-backup.log` |
| Restore checks | `/var/log/feuillet-restore-check.log` |
| Image refreshes | `/var/log/feuillet-refresh-images.log` |
| Servers | `sudo feuillet-compose logs collab` (or `texlive`) |
| State of the servers | `sudo feuillet-compose ps` |

`feuillet-compose` is `docker compose` with `install.sh`'s files;
`sudo feuillet-compose restart collab` restarts the collaboration server.
