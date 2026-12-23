#!/bin/sh
# server/texlive/feuillet-texlive.sh, served as /local-texlive/feuillet-texlive.sh
# Feuillet's TeX Live compile server on this computer, with the TeX Live
# installed on it: Feuillet compiles with it offline, or when its own server
# does not answer (Settings, Connectivity, Offline Mode).
#
#   curl -fsSL https://feuillet.example.org/local-texlive/feuillet-texlive.sh |
#     sh -s -- https://feuillet.example.org     installs it, or updates it
#   ... | sh -s -- --uninstall                  removes it
#
# (Settings, Connectivity, Offline Mode gives these commands.)
#
# It installs only the server, in ~/.local/share/feuillet-texlive, and the
# service that starts it with the session: systemd's user service on Linux,
# a launchd agent on macOS. It says so, and asks, first. Node.js 20 or newer
# and TeX Live, with latexmk, must be there already; Pandoc too, for Word,
# and Ghostscript for its figures.
# The server listens on 127.0.0.1 only, for that Feuillet only.
#
# FEUILLET_TEXLIVE_PORT chooses another port than 7045; --yes does not ask.
set -eu

NAME=feuillet-texlive
LABEL=org.feuillet.texlive
PORT=${FEUILLET_TEXLIVE_PORT:-7045}
DIR=${XDG_DATA_HOME:-$HOME/.local/share}/$NAME
UNIT=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$NAME.service
AGENT=$HOME/Library/LaunchAgents/$LABEL.plist

case "${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}" in
fr*) FR=1 ;;
*) FR= ;;
esac

# say "en français" "in English"
say() {
	if [ -n "$FR" ]; then printf '%s\n' "$1"; else printf '%s\n' "$2"; fi
}

fail() {
	say "$1" "$2" >&2
	exit 1
}

usage() {
	say "Usage : sh feuillet-texlive.sh https://adresse-de-feuillet   (installer ou mettre à jour)
        sh feuillet-texlive.sh --uninstall                (retirer)" \
		"Usage: sh feuillet-texlive.sh https://feuillet-address   (install or update)
       sh feuillet-texlive.sh --uninstall              (remove)"
}

MODE=install
SITE=
YES=
for arg in "$@"; do
	case $arg in
	--uninstall) MODE=uninstall ;;
	--yes | -y) YES=1 ;;
	-h | --help)
		usage
		exit 0
		;;
	http://* | https://*)
		# Feuillet's address, where the files are: with its path, if any.
		SITE=$(printf '%s' "$arg" | sed -e 's|[?#].*||' -e 's|/*$||')
		;;
	*)
		usage >&2
		exit 2
		;;
	esac
done

# The folder this script removes whole: never another.
case $DIR in
*/$NAME) ;;
*) fail "Dossier d'installation inattendu : $DIR" "Unexpected install folder: $DIR" ;;
esac

if [ "$(uname -s)" = Darwin ]; then
	SERVICE=launchd
elif command -v systemctl >/dev/null 2>&1 &&
	systemctl --user show-environment >/dev/null 2>&1; then
	SERVICE=systemd
else
	SERVICE=
fi

confirm() {
	[ -n "$YES" ] && return 0
	printf '%s ' "$(say 'Continuer ? [o/N]' 'Continue? [y/N]')"
	answer=
	{ read -r answer </dev/tty; } 2>/dev/null || answer=
	case $answer in
	[oOyY]*) ;;
	*)
		say "Rien n'a été fait." "Nothing was done."
		exit 1
		;;
	esac
}

fetch() {
	if command -v curl >/dev/null 2>&1; then
		curl -fsSL "$1" -o "$2"
	else
		wget -q "$1" -O "$2"
	fi
}

health() {
	if command -v curl >/dev/null 2>&1; then
		curl -fsS --max-time 2 "http://127.0.0.1:$PORT/health" 2>/dev/null
	else
		wget -qO- -T 2 "http://127.0.0.1:$PORT/health" 2>/dev/null
	fi
}

# For systemd, whose values take % as the start of a specifier.
unit_value() {
	printf '%s' "$1" | sed 's/%/%%/g'
}

xml() {
	printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'
}

uninstall() {
	if [ ! -e "$DIR" ] && [ ! -f "$UNIT" ] && [ ! -f "$AGENT" ]; then
		say "Rien à retirer : le serveur de compilation de Feuillet n'est pas installé sur cet ordinateur." \
			"Nothing to remove: Feuillet's compile server is not installed on this computer."
		exit 0
	fi
	say "Ce script va arrêter et retirer :" "This script will stop and remove:"
	[ -f "$UNIT" ] && say "  - le service $UNIT ;" "  - the service $UNIT;"
	[ -f "$AGENT" ] && say "  - le service $AGENT ;" "  - the service $AGENT;"
	[ -e "$DIR" ] && say "  - le dossier $DIR (le serveur et ses fichiers de travail)." \
		"  - the folder $DIR (the server and its working files)."
	say "Node.js et TeX Live, qu'il n'a pas installés, restent." \
		"Node.js and TeX Live, which it did not install, stay."
	confirm
	if [ -f "$UNIT" ]; then
		systemctl --user disable --now "$NAME.service" >/dev/null 2>&1 || true
		rm -f "$UNIT"
		systemctl --user daemon-reload >/dev/null 2>&1 || true
	fi
	if [ -f "$AGENT" ]; then
		launchctl bootout "gui/$(id -u)/$LABEL" >/dev/null 2>&1 || true
		rm -f "$AGENT"
	fi
	rm -rf "$DIR"
	say "Retiré. Dans Feuillet : Paramètres, Connectivité, Mode hors ligne, « Ne plus l'utiliser »." \
		"Removed. In Feuillet: Settings, Connectivity, Offline Mode, \"Stop using it\"."
}

install() {
	# Updating: the site and port it was installed for.
	if [ -f "$DIR/installed" ]; then
		[ -n "$SITE" ] || SITE=$(sed -n 's/^site=//p' "$DIR/installed")
		[ -n "${FEUILLET_TEXLIVE_PORT:-}" ] ||
			PORT=$(sed -n 's/^port=//p' "$DIR/installed")
	fi
	if [ -z "$SITE" ]; then
		usage >&2
		exit 2
	fi
	case $SITE in
	https://* | http://localhost* | http://127.0.0.1*) ;;
	*) fail "L'adresse de Feuillet commence par https:// : $SITE" "Feuillet's address starts with https://: $SITE" ;;
	esac
	case $PORT in
	'' | *[!0-9]*) fail "Port invalide : $PORT" "Invalid port: $PORT" ;;
	esac
	REMOVE="curl -fsSL $SITE/local-texlive/feuillet-texlive.sh | sh -s -- --uninstall"
	# The pages that may connect: the site's origin, its address without a path.
	ORIGIN=$(printf '%s' "$SITE" | sed 's#^\(https*://[^/]*\).*#\1#')

	[ -n "$SERVICE" ] || fail \
		"Ce script installe le serveur comme service sous Linux (systemd) et macOS seulement. Ailleurs, lancez-le vous-même : voir la documentation, « Compiler avec votre propre TeX Live »." \
		"This script installs the server as a service on Linux (systemd) and macOS only. Elsewhere, run it yourself: see the documentation, \"Compiling with your own TeX Live\"."
	command -v curl >/dev/null 2>&1 || command -v wget >/dev/null 2>&1 ||
		fail "curl ou wget est nécessaire." "curl or wget is needed."
	NODE=$(command -v node) || fail \
		"Node.js 20 ou plus récent est nécessaire : https://nodejs.org, ou nvm." \
		"Node.js 20 or newer is needed: https://nodejs.org, or nvm."
	major=$("$NODE" -p 'process.versions.node.split(".")[0]')
	[ "$major" -ge 20 ] || fail \
		"Node.js $major est trop ancien : il faut la version 20 ou plus récente." \
		"Node.js $major is too old: version 20 or newer is needed."
	NPM=$(command -v npm) || fail "npm, qui vient avec Node.js, est nécessaire." "npm, which comes with Node.js, is needed."
	LATEXMK=$(command -v latexmk) || fail \
		"TeX Live, avec latexmk, est nécessaire : sous Debian ou Ubuntu, sudo apt install texlive-full ; sous macOS, MacTeX (https://tug.org/mactex)." \
		"TeX Live, with latexmk, is needed: on Debian or Ubuntu, sudo apt install texlive-full; on macOS, MacTeX (https://tug.org/mactex)."
	command -v pdflatex >/dev/null 2>&1 || fail \
		"pdflatex manque : TeX Live est-il complet ?" "pdflatex is missing: is TeX Live complete?"
	TEXLIVE=$(tex --version 2>/dev/null | sed -n 's/.*TeX Live \([0-9][0-9]*\).*/\1/p' | head -n 1)

	# The port: free, or this server's already.
	if health >/dev/null && [ ! -f "$DIR/installed" ]; then
		fail "Le port $PORT sert déjà. Choisissez-en un autre : ... | FEUILLET_TEXLIVE_PORT=7046 sh -s -- $SITE" \
			"Port $PORT is in use. Choose another: ... | FEUILLET_TEXLIVE_PORT=7046 sh -s -- $SITE"
	fi

	if [ "$SERVICE" = systemd ]; then SERVICE_FILE=$UNIT; else SERVICE_FILE=$AGENT; fi
	say "Ce script va :" "This script will:"
	say "  - télécharger le serveur de compilation de Feuillet depuis $SITE," \
		"  - download Feuillet's compile server from $SITE,"
	say "    et la bibliothèque ws (npm), dans $DIR ;" \
		"    and the ws library (npm), into $DIR;"
	say "  - créer le service $SERVICE_FILE," \
		"  - create the service $SERVICE_FILE,"
	say "    qui le lance à l'ouverture de votre session, sur 127.0.0.1:$PORT, pour les pages de $ORIGIN seulement." \
		"    which starts it with your session, on 127.0.0.1:$PORT, for the pages of $ORIGIN only."
	say "Il compilera avec le TeX Live de cet ordinateur (TeX Live ${TEXLIVE:-?}, $(dirname "$LATEXMK"))." \
		"It will compile with the TeX Live of this computer (TeX Live ${TEXLIVE:-?}, $(dirname "$LATEXMK"))."
	command -v pandoc >/dev/null 2>&1 || say \
		"Pandoc manque : l'export et l'import Word ne marcheront pas avec ce serveur (sudo apt install pandoc, ou https://pandoc.org)." \
		"Pandoc is missing: Word export and import will not work with this server (sudo apt install pandoc, or https://pandoc.org)."
	command -v gs >/dev/null 2>&1 || say \
		"Ghostscript manque : les documents Word n'auront ni les figures PDF ou EPS, ni les dessins TikZ (sudo apt install ghostscript ; sous macOS, brew install ghostscript)." \
		"Ghostscript is missing: Word documents will have neither the PDF or EPS figures nor the TikZ drawings (sudo apt install ghostscript; on macOS, brew install ghostscript)."
	say "Il n'installe rien d'autre. Pour le retirer :" "It installs nothing else. To remove it:"
	say "  $REMOVE" "  $REMOVE"
	confirm

	mkdir -p "$DIR"
	new=$DIR/server.new
	rm -rf "$new"
	mkdir -p "$new"
	fetch "$SITE/local-texlive/server/files.txt" "$new/files.txt" || fail \
		"Le téléchargement depuis $SITE a échoué." "The download from $SITE failed."
	while IFS= read -r file; do
		case $file in
		'' | */* | .*) continue ;;
		esac
		fetch "$SITE/local-texlive/server/$file" "$new/$file" || fail \
			"Le téléchargement de $file a échoué." "Downloading $file failed."
	done <"$new/files.txt"
	(cd "$new" && "$NPM" ci --omit=dev --no-audit --no-fund --loglevel=error </dev/null >/dev/null) ||
		fail "npm n'a pas pu installer ws." "npm could not install ws."
	rm -rf "$DIR/server.old"
	if [ -d "$DIR/server" ]; then mv "$DIR/server" "$DIR/server.old"; fi
	mv "$new" "$DIR/server"
	rm -rf "$DIR/server.old"
	mkdir -p "$DIR/work"
	printf 'site=%s\nport=%s\nservice=%s\n' "$SITE" "$PORT" "$SERVICE_FILE" >"$DIR/installed"

	if [ "$SERVICE" = systemd ]; then
		mkdir -p "$(dirname "$UNIT")"
		cat >"$UNIT" <<EOF
# Installed by feuillet-texlive.sh; sh feuillet-texlive.sh --uninstall removes it.
[Unit]
Description=Feuillet's TeX Live compile server, for $(unit_value "$SITE")

[Service]
ExecStart="$(unit_value "$NODE")" "$(unit_value "$DIR/server/server.js")"
WorkingDirectory=$(unit_value "$DIR")
Environment="HOST=127.0.0.1" "PORT=$PORT" "NODE_ENV=production"
Environment="ALLOWED_ORIGINS=$(unit_value "$ORIGIN")"
Environment="WORK_DIR=$(unit_value "$DIR/work")"
Environment="FILE_CACHE_DIR=$(unit_value "$DIR/cache")"
Environment="PATH=$(unit_value "$PATH")"
Restart=on-failure

[Install]
WantedBy=default.target
EOF
		systemctl --user daemon-reload </dev/null
		systemctl --user enable "$NAME.service" </dev/null >/dev/null 2>&1
		systemctl --user restart "$NAME.service" </dev/null
		LOGS="journalctl --user -u $NAME"
	else
		mkdir -p "$(dirname "$AGENT")"
		cat >"$AGENT" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- Installed by feuillet-texlive.sh; sh feuillet-texlive.sh --uninstall removes it. -->
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>$LABEL</string>
	<key>ProgramArguments</key>
	<array>
		<string>$(xml "$NODE")</string>
		<string>$(xml "$DIR/server/server.js")</string>
	</array>
	<key>WorkingDirectory</key>
	<string>$(xml "$DIR")</string>
	<key>EnvironmentVariables</key>
	<dict>
		<key>HOST</key>
		<string>127.0.0.1</string>
		<key>PORT</key>
		<string>$PORT</string>
		<key>NODE_ENV</key>
		<string>production</string>
		<key>ALLOWED_ORIGINS</key>
		<string>$(xml "$ORIGIN")</string>
		<key>WORK_DIR</key>
		<string>$(xml "$DIR/work")</string>
		<key>FILE_CACHE_DIR</key>
		<string>$(xml "$DIR/cache")</string>
		<key>PATH</key>
		<string>$(xml "$PATH")</string>
	</dict>
	<key>RunAtLoad</key>
	<true/>
	<key>KeepAlive</key>
	<dict>
		<key>SuccessfulExit</key>
		<false/>
	</dict>
	<key>StandardOutPath</key>
	<string>$(xml "$DIR/server.log")</string>
	<key>StandardErrorPath</key>
	<string>$(xml "$DIR/server.log")</string>
</dict>
</plist>
EOF
		launchctl bootout "gui/$(id -u)/$LABEL" >/dev/null 2>&1 || true
		# Updating: the server before may take a few seconds to end, and
		# launchd refuses the new one until then.
		tries=0
		until error=$(launchctl bootstrap "gui/$(id -u)" "$AGENT" </dev/null 2>&1); do
			tries=$((tries + 1))
			[ "$tries" -lt 20 ] || fail \
				"macOS n'a pas lancé le service. $error" "macOS did not start the service. $error"
			sleep 1
		done
		LOGS="cat $DIR/server.log"
	fi

	tries=0
	answer=
	while [ "$tries" -lt 15 ]; do
		if answer=$(health); then break; fi
		answer=
		tries=$((tries + 1))
		sleep 1
	done
	[ -n "$answer" ] || fail \
		"Le service ne répond pas sur 127.0.0.1:$PORT. Son journal : $LOGS" \
		"The service does not answer on 127.0.0.1:$PORT. Its log: $LOGS"
	year=$(printf '%s' "$answer" | sed -n 's/.*"year":\([0-9]*\).*/\1/p')
	say "Le serveur de compilation de cet ordinateur répond sur ws://127.0.0.1:$PORT/ (TeX Live ${year:-?})." \
		"This computer's compile server answers on ws://127.0.0.1:$PORT/ (TeX Live ${year:-?})."
	if [ "$PORT" = 7045 ]; then
		say "Dans Feuillet : Paramètres, Connectivité, Mode hors ligne, « Utiliser le TeX Live de cet ordinateur »." \
			"In Feuillet: Settings, Connectivity, Offline Mode, \"Use the TeX Live of this computer\"."
	else
		say "Dans Feuillet : Paramètres, Compilation, LaTeX, « Serveur TeX Live de cet ordinateur » : ws://127.0.0.1:$PORT/" \
			"In Feuillet: Settings, Compilation, LaTeX, \"TeX Live server of this computer\": ws://127.0.0.1:$PORT/"
	fi
	say "Pour le retirer :" "To remove it:"
	say "  $REMOVE" "  $REMOVE"
}

if [ "$MODE" = uninstall ]; then uninstall; else install; fi
