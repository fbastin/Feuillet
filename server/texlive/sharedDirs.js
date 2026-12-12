// server/texlive/sharedDirs.js
// What a connection's uid leaves in the directories every uid may write to
// (/tmp, /dev/shm…), which server.js removes when the connection closes:
// its uid then goes to another connection, perhaps of another account, which
// would own those files. The connection's own working tree goes apart.

const fs = require('node:fs/promises');
const path = require('node:path');

// The directories every uid may write to, in the Docker image and on a
// Debian machine; those missing are skipped. In Docker the image's own files
// are read-only (deploy/docker-compose.yml), and only the in-memory ones
// remain: /tmp, /dev/shm and /dev/mqueue.
const SHARED_DIRS = ['/tmp', '/var/tmp', '/dev/shm', '/dev/mqueue', '/run/lock'];

// How deep to look into the directories of others, where a program may have
// put files of its own.
const MAX_DEPTH = 16;

// Removes, below each directory, the entries `isLeftover(stats)` designates,
// whole, without following links and without leaving the directory's file
// system, even if a directory is replaced by a link while this runs.
const removeLeftovers = async (dirs, isLeftover) => {
	const visit = async (dir, dev, depth) => {
		const entries = await fs.readdir(dir).catch(() => []);
		for (const entry of entries) {
			const target = path.join(dir, entry);
			const stats = await fs.lstat(target).catch(() => null);
			if (!stats || stats.dev !== dev) continue;
			if (isLeftover(stats)) {
				await fs.rm(target, { recursive: true, force: true }).catch(() => {});
			} else if (stats.isDirectory() && depth < MAX_DEPTH) {
				await visit(target, dev, depth + 1);
			}
		}
	};
	for (const dir of dirs) {
		const stats = await fs.lstat(dir).catch(() => null);
		if (stats?.isDirectory()) await visit(dir, stats.dev, 1);
	}
};

module.exports = { SHARED_DIRS, removeLeftovers };
