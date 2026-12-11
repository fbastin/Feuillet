// src/utils/folderChanges.ts
// What changed in a project since its files last went to the folder it was
// copied from (FolderCopyService), by comparing, path by path, a
// fingerprint of each file as the folder holds it.

/** By path in the project, without its first slash: main.tex. */
export type Fingerprints = Record<string, string>;

export interface FolderChanges {
	/** In the folder, with other contents now. */
	changed: string[];
	/** Not in the folder yet: new, or renamed. */
	added: string[];
	/** In the folder, no longer in the project: deleted, or renamed. */
	removed: string[];
}

const byPath = (a: string, b: string) => a.localeCompare(b);

export function folderChanges(
	before: Fingerprints,
	now: Fingerprints,
): FolderChanges {
	const changed: string[] = [];
	const added: string[] = [];
	for (const [path, fingerprint] of Object.entries(now)) {
		if (!Object.hasOwn(before, path)) added.push(path);
		else if (before[path] !== fingerprint) changed.push(path);
	}
	const removed = Object.keys(before).filter(
		(path) => !Object.hasOwn(now, path),
	);
	return {
		changed: changed.sort(byPath),
		added: added.sort(byPath),
		removed: removed.sort(byPath),
	};
}

/** Whether something read back is a record of fingerprints. */
export const isFingerprints = (value: unknown): value is Fingerprints =>
	typeof value === 'object' &&
	value !== null &&
	!Array.isArray(value) &&
	Object.values(value).every((entry) => typeof entry === 'string');
