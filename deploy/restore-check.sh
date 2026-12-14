#!/usr/bin/env bash
# deploy/restore-check.sh
# Checks that the last backup made by deploy/backup.sh can be restored,
# without touching the server or its data:
#   - each archive is whole, and its copy off the machine (BACKUP_COPY_TO,
#     when it is a folder) is the same, byte for byte;
#   - its volumes are put back in a folder apart, in BACKUP_DIR;
#   - the collaboration server's own image, cut off from the network, opens
#     the documents' database there and reads every document, reads every
#     JSON file (accounts, shares, versions, assistant connections) and
#     checks each stored file against the hash that names it;
#   - then a copy of the server starts on them, still cut off, and must
#     answer within a minute.
# The folder and the copy are removed after. It tells how it went in
# BACKUP_STATUS_DIR/restore-check.json, which the administration page shows
# and the alerts mail about when it failed or is late (server/collab/
# admin.js, alerts.js).
#
# install.sh installs it as /usr/local/sbin/feuillet-restore-check, which
# /etc/cron.d/feuillet-restore-check runs on the 3rd of each month. Run as
# root, with the settings of deploy/backup.sh (/etc/feuillet/backup.env):
#   sudo feuillet-restore-check [BACKUP_FOLDER]
# Without a folder, the latest backup.
set -euo pipefail

ENV_FILE=${FEUILLET_BACKUP_ENV:-/etc/feuillet/backup.env}
if [ -r "$ENV_FILE" ]; then
	# shellcheck disable=SC1090
	. "$ENV_FILE"
fi
BACKUP_DIR=${BACKUP_DIR:-/var/backups/feuillet}
BACKUP_COPY_TO=${BACKUP_COPY_TO:-}
BACKUP_STATUS_DIR=${BACKUP_STATUS_DIR:-/var/lib/feuillet/backup-status}
DOCKER=${FEUILLET_DOCKER:-docker}
CONTAINER=feuillet-collab
CHECKER=feuillet-restore-check
VOLUMES=(data files accounts shares history mcp)
OPTIONAL_VOLUMES=(git)
STAMP_PATTERN='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}$'
# Where each volume goes in the server's container (server/collab/Dockerfile).
declare -A MOUNT_POINT=([data]=/data [files]=/files [accounts]=/accounts
	[shares]=/shares [history]=/history [mcp]=/mcp [git]=/git)

log() { echo "$(date -Is) $*"; }
# The last lines of a log, on one line.
last_lines() { tail -n 3 | tr '\n' ' ' | sed 's/ *$//'; }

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

stamp=
fail() {
	log "restore check failed: $*"
	write_status restore-check.json "{\"time\":$(json_string "$(date -Is)"),\"ok\":false,\"backup\":$(json_string "$stamp"),\"error\":$(json_string "$*")}" || true
	exit 1
}

# Which backup.
if [ -n "${1:-}" ]; then
	[ -d "$1" ] || fail "$1 is not a folder"
	source=$(cd "$1" && pwd)
else
	latest=$(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' 2>/dev/null |
		grep -E "$STAMP_PATTERN" | sort | tail -n 1 || true)
	[ -n "$latest" ] || fail "no backup in $BACKUP_DIR"
	source=$BACKUP_DIR/$latest
fi
stamp=$(basename "$source")
log "checking $source"
started=$(date +%s)

# Whole archives.
RESTORED=()
for volume in "${VOLUMES[@]}" "${OPTIONAL_VOLUMES[@]}"; do
	archive=$source/$volume.tar.gz
	if [ ! -f "$archive" ]; then
		[[ " ${OPTIONAL_VOLUMES[*]} " == *" $volume "* ]] && continue
		fail "$volume.tar.gz is missing"
	fi
	gzip -t "$archive" 2>/dev/null || fail "$volume.tar.gz is damaged"
	tar -tzf "$archive" >/dev/null 2>&1 || fail "$volume.tar.gz cannot be read by tar"
	RESTORED+=("$volume")
done

# The copy off the machine, when it is a folder: the same files. Another
# host's copy is not checked here.
copy=none
if [ -n "$BACKUP_COPY_TO" ]; then
	if [[ $BACKUP_COPY_TO == /* ]]; then
		copied=${BACKUP_COPY_TO%/}/$stamp
		[ -d "$copied" ] || fail "no copy of $stamp in $BACKUP_COPY_TO"
		for file in "$source"/*; do
			cmp -s "$file" "$copied/$(basename "$file")" ||
				fail "the copy of $stamp in $BACKUP_COPY_TO differs: $(basename "$file")"
		done
		copy=same
	else
		copy=unchecked
	fi
fi

# Room to put it back.
archives=()
for volume in "${RESTORED[@]}"; do archives+=("$source/$volume.tar.gz"); done
needed=$(gzip -l "${archives[@]}" | awk 'END { print $2 }')
free=$(($(df -Pk "$BACKUP_DIR" | awk 'NR == 2 { print $4 }') * 1024))
if [ "$free" -lt $((needed + 100 * 1024 * 1024)) ]; then
	fail "$((needed / 1024 / 1024)) MB to restore, only $((free / 1024 / 1024)) MB free in $BACKUP_DIR"
fi

image=$($DOCKER inspect --format '{{ .Image }}' "$CONTAINER" 2>/dev/null) ||
	fail "no container $CONTAINER to take the server's image from"

umask 077
work=$(mktemp -d "$BACKUP_DIR/.restore-check.XXXXXX")
# With its anonymous volumes (those of the image not given here).
cleanup() {
	$DOCKER rm -f -v "$CHECKER" >/dev/null 2>&1 || true
	rm -rf "$work"
}
trap cleanup EXIT
$DOCKER rm -f -v "$CHECKER" >/dev/null 2>&1 || true

# As root, tar gives the files back their owners: the server's account.
mounts=()
for volume in "${RESTORED[@]}"; do
	mkdir "$work/$volume"
	tar -C "$work/$volume" -xzf "$source/$volume.tar.gz" || fail "could not restore $volume"
	mounts+=(-v "$work/$volume:${MOUNT_POINT[$volume]}")
done

# Read with the server's own code and packages.
read -r -d '' CHECK_JS <<'JS' || true
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { LeveldbPersistence } = require('y-leveldb');

const walk = (dir, visit) => {
	if (!fs.existsSync(dir)) return;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const file = path.join(dir, entry.name);
		if (entry.isDirectory()) walk(file, visit);
		else if (entry.isFile()) visit(file, entry.name);
	}
};

(async () => {
	const db = new LeveldbPersistence(process.env.YPERSISTENCE);
	const names = await db.getAllDocNames();
	for (const name of names) {
		const doc = await db.getYDoc(name);
		doc.destroy();
	}
	await db.destroy();

	const accounts = fs
		.readdirSync(process.env.ACCOUNTS_DIR)
		.filter((name) => /^[0-9a-f]{64}\.json$/.test(name)).length;
	let json = 0;
	for (const dir of ['ACCOUNTS_DIR', 'SHARES_DIR', 'HISTORY_DIR', 'MCP_DIR']) {
		walk(process.env[dir], (file, name) => {
			if (!name.endsWith('.json')) return;
			try {
				JSON.parse(fs.readFileSync(file, 'utf8'));
			} catch (error) {
				throw new Error(`${path.relative(process.env[dir], file)} is not JSON`);
			}
			json += 1;
		});
	}

	let files = 0;
	walk(process.env.FILES_DIR, (file, name) => {
		if (!/^[0-9a-f]{64}$/.test(name)) return;
		const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
		if (hash !== name) throw new Error(`the file ${path.relative(process.env.FILES_DIR, file)} does not match its hash`);
		files += 1;
	});
	console.log(JSON.stringify({ documents: names.length, accounts, json, files }));
})().catch((error) => {
	console.error(error?.message ?? String(error));
	process.exit(1);
});
JS
CHECK_OUT=$work/check.out
if ! timeout 3600 $DOCKER run --rm --name "$CHECKER" --network none --memory 2g \
	--cap-drop ALL --security-opt no-new-privileges "${mounts[@]}" "$image" \
	node -e "$CHECK_JS" >"$CHECK_OUT" 2>&1; then
	fail "reading the data: $(last_lines <"$CHECK_OUT")"
fi
counts=$(tail -n 1 "$CHECK_OUT")
[[ $counts == '{"documents":'* ]] || fail "reading the data: $(last_lines <"$CHECK_OUT")"
log "read: $counts"

# The server itself, on them: without its settings (no email, no
# connection to anything), cut off from the network.
$DOCKER run -d --name "$CHECKER" --network none --memory 2g \
	--cap-drop ALL --security-opt no-new-privileges "${mounts[@]}" "$image" >/dev/null ||
	fail "could not start the server on the backup"
HEALTH="require('http').get('http://127.0.0.1:1234/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"
answered=
for _ in $(seq 60); do
	if [ "$($DOCKER inspect --format '{{ .State.Running }}' "$CHECKER" 2>/dev/null)" != true ]; then
		fail "the server stopped on the backup: $($DOCKER logs --tail 3 "$CHECKER" 2>&1 | last_lines)"
	fi
	if $DOCKER exec "$CHECKER" node -e "$HEALTH" >/dev/null 2>&1; then
		answered=1
		break
	fi
	sleep 1
done
[ -n "$answered" ] || fail "the server did not answer on the backup within a minute: $($DOCKER logs --tail 3 "$CHECKER" 2>&1 | last_lines)"

seconds=$(($(date +%s) - started))
write_status restore-check.json "{\"time\":$(json_string "$(date -Is)"),\"ok\":true,\"backup\":$(json_string "$stamp"),\"copy\":\"$copy\",\"seconds\":$seconds,\"counts\":$counts}" || true
log "restore check of $stamp passed in ${seconds} s: $counts; copy: $copy"
