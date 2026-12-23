#!/usr/bin/env bash
# deploy/refresh-images.sh
# Rebuilds Feuillet's server images on fresh base images (Node.js, Debian,
# Java, TeX Live), for their security fixes, which Dependabot does not
# watch, and for TeX Live's package updates. Then:
#   - the servers whose image changed restart (docker compose up);
#   - all of them must be healthy within HEALTH_SECONDS, or the previous
#     images are put back and the servers restarted on them;
#   - the images nothing uses any more are removed (docker image prune).
# The data is not touched, and the servers stay on the version of Feuillet
# that install.sh last installed (/usr/local/lib/feuillet), whatever the
# repository holds that day. The year of TeX Live never changes here: when
# texlive/texlive:latest has moved to a new year, the main TeX Live server
# keeps its image, that name stays on this machine's image of the year in
# use, and the administrators are told (server/collab/alerts.js); moving to
# the new year is done by hand (deploy/README.md, Years of TeX Live).
# It tells how it went in BACKUP_STATUS_DIR/images.json, which the
# administration page shows and the alerts mail about.
#
# install.sh installs it as /usr/local/sbin/feuillet-refresh-images, which
# /etc/cron.d/feuillet-refresh-images runs on the 10th of each month. Run
# as root: sudo feuillet-refresh-images
set -euo pipefail

ENV_FILE=${FEUILLET_BACKUP_ENV:-/etc/feuillet/backup.env}
if [ -r "$ENV_FILE" ]; then
	# shellcheck disable=SC1090
	. "$ENV_FILE"
fi
BACKUP_STATUS_DIR=${BACKUP_STATUS_DIR:-/var/lib/feuillet/backup-status}
DOCKER=${FEUILLET_DOCKER:-docker}
COMPOSE=${FEUILLET_COMPOSE:-/usr/local/sbin/feuillet-compose}
# The main TeX Live server: its service, container and base image.
TEXLIVE_SERVICE=texlive
TEXLIVE_CONTAINER=feuillet-texlive
TEXLIVE_LATEST=texlive/texlive:latest
MIN_FREE_GB=${FEUILLET_IMAGES_MIN_FREE_GB:-20}
HEALTH_SECONDS=${FEUILLET_IMAGES_HEALTH_SECONDS:-300}

log() { echo "$(date -Is) $*"; }

# As deploy/backup.sh.
json_string() {
	local value=${1//\\/\\\\}
	value=${value//\"/\\\"}
	printf '"%s"' "$(printf '%s' "$value" | tr -d '\000-\037')"
}
write_status() {
	local name=$1 content=$2
	mkdir -p "$BACKUP_STATUS_DIR" && chmod 755 "$BACKUP_STATUS_DIR" || return 0
	local temp=$BACKUP_STATUS_DIR/.$name.$$
	if printf '%s\n' "$content" >"$temp" && chmod 644 "$temp"; then
		mv -f "$temp" "$BACKUP_STATUS_DIR/$name" || rm -f "$temp"
	else
		rm -f "$temp"
	fi
}

started=$(date +%s)
year=
newer=
rolled_back=false
told=false
fail() {
	told=true
	log "image refresh failed: $*"
	write_status images.json "{\"time\":$(json_string "$(date -Is)"),\"ok\":false,\"error\":$(json_string "$*"),\"rolledBack\":$rolled_back${year:+,\"texlive\":$year}${newer:+,\"newTexlive\":$newer}}" || true
	exit 1
}
# What stops it anywhere else is told too, rather than nothing.
trap '$told || fail "it stopped before its end (see /var/log/feuillet-refresh-images.log)"' EXIT

# The year of a TeX Live, as pdftex says: "pdfTeX 3.14… (TeX Live 2026)".
year_of() { grep -o 'TeX Live [0-9]\{4\}' | head -n 1 | grep -o '[0-9]\{4\}' || true; }

# Room to build: TeX Live's images take several GB.
root=$($DOCKER info --format '{{ .DockerRootDir }}' 2>/dev/null) || fail "docker does not answer"
free_kb=$(df -Pk "$root" | awk 'NR == 2 { print $4 }')
[ "$free_kb" -ge $((MIN_FREE_GB * 1024 * 1024)) ] ||
	fail "only $((free_kb / 1024 / 1024)) GB free for Docker in $root, $MIN_FREE_GB needed"

# What runs now, to put it back if need be: each container's image name
# and image.
declare -A BEFORE
mapfile -t containers < <($COMPOSE ps -q)
[ "${#containers[@]}" -gt 0 ] || fail "no Feuillet server is running"
for container in "${containers[@]}"; do
	name=$($DOCKER inspect --format '{{ .Config.Image }}' "$container") || fail "cannot read $container"
	BEFORE[$name]=$($DOCKER inspect --format '{{ .Image }}' "$container")
done
running=${#containers[@]}

# Puts the previous images back under their names.
retag() {
	local name
	for name in "${!BEFORE[@]}"; do
		$DOCKER tag "${BEFORE[$name]}" "$name" || log "could not put $name back"
	done
}

# Whether every server is up and healthy, within HEALTH_SECONDS.
healthy() {
	local deadline=$(($(date +%s) + HEALTH_SECONDS)) state bad
	while :; do
		mapfile -t now < <($COMPOSE ps -q)
		bad=
		[ "${#now[@]}" -ge "$running" ] || bad="${#now[@]} of $running servers running"
		for container in "${now[@]}"; do
			state=$($DOCKER inspect --format '{{ if .State.Health }}{{ .State.Health.Status }}{{ else }}{{ .State.Status }}{{ end }}' "$container" 2>/dev/null || echo gone)
			case $state in
			healthy | running) ;;
			starting) bad=${bad:-"$container is starting"} ;;
			*)
				UNHEALTHY="$($DOCKER inspect --format '{{ .Name }}' "$container" 2>/dev/null | tr -d /) is $state"
				return 1
				;;
			esac
		done
		[ -z "$bad" ] && return 0
		if [ "$(date +%s)" -ge "$deadline" ]; then
			UNHEALTHY=$bad
			return 1
		fi
		sleep 5
	done
}

# The year of TeX Live now, and of the latest image.
year=$($DOCKER exec "$TEXLIVE_CONTAINER" pdftex --version 2>/dev/null | year_of) || true
[ -n "$year" ] || fail "cannot read the year of $TEXLIVE_CONTAINER"
base=$($DOCKER image inspect --format '{{ .Id }}' "$TEXLIVE_LATEST" 2>/dev/null) || base=
$DOCKER pull -q "$TEXLIVE_LATEST" >/dev/null || fail "cannot pull $TEXLIVE_LATEST"
latest=$($DOCKER run --rm --network none --entrypoint pdftex "$TEXLIVE_LATEST" --version 2>/dev/null | year_of) || true
# install.sh builds the main TeX Live server on what this name is here: it
# stays on the year in use, or an update of Feuillet would change it.
if [ "$latest" != "$year" ]; then
	if [ -n "$base" ]; then
		$DOCKER tag "$base" "$TEXLIVE_LATEST" || log "could not put $TEXLIVE_LATEST back"
	else
		$DOCKER image rm "$TEXLIVE_LATEST" >/dev/null || log "could not remove $TEXLIVE_LATEST"
	fi
fi
[ -n "$latest" ] || fail "cannot read the year of $TEXLIVE_LATEST"

mapfile -t services < <($COMPOSE config --services)
[ "${#services[@]}" -gt 0 ] || fail "cannot read the list of Feuillet's servers"
build=()
for service in "${services[@]}"; do
	if [ "$service" = "$TEXLIVE_SERVICE" ] && [ "$latest" != "$year" ]; then
		continue
	fi
	build+=("$service")
done
if [ "$latest" != "$year" ]; then
	newer=$latest
	log "TeX Live $latest is out: $TEXLIVE_SERVICE stays on $year until moved by hand"
fi

log "building ${build[*]} on fresh base images"
if ! $COMPOSE build --pull "${build[@]}"; then
	retag
	fail "the build failed (see /var/log/feuillet-refresh-images.log); the images are as they were"
fi

log "restarting the servers whose image changed"
if ! $COMPOSE up -d --no-build || ! healthy; then
	why=${UNHEALTHY:-docker compose up failed}
	log "not healthy: $why; putting the previous images back"
	retag
	if $COMPOSE up -d --no-build && healthy; then
		rolled_back=true
		fail "$why with the new images; the previous ones run again"
	fi
	fail "$why with the new images, and ${UNHEALTHY:-docker compose up failed} with the previous ones"
fi

# Images nothing uses any more (the previous ones and their bases).
$DOCKER image prune -f >/dev/null || log "could not remove the unused images"

changed=()
for name in "${!BEFORE[@]}"; do
	now=$($DOCKER image inspect --format '{{ .Id }}' "$name" 2>/dev/null || true)
	[ "$now" = "${BEFORE[$name]}" ] || changed+=("$(json_string "$name")")
done
seconds=$(($(date +%s) - started))
write_status images.json "{\"time\":$(json_string "$(date -Is)"),\"ok\":true,\"texlive\":$year${newer:+,\"newTexlive\":$newer},\"changed\":[$(
	IFS=,
	echo "${changed[*]}"
)],\"seconds\":$seconds}" || true
told=true
log "images refreshed in ${seconds} s; changed: ${#changed[@]}; TeX Live $year${newer:+ (TeX Live $newer is out)}"
