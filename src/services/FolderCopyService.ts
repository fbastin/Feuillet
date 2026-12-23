// src/services/FolderCopyService.ts
// The folder a project was copied from (FolderProjectService, in Firefox and
// Safari, which let no page write into a folder). This browser remembers a
// fingerprint of each file as the folder got it, so that « Download the
// changes » gives only the files changed since, to save over the folder's:
// one file as itself, several in a .zip with their paths. It also says which
// files the project no longer has. Each download moves the mark, so that a
// file comes again only once changed again; but the page is not told of a
// download that failed or was cancelled, so all the changes since the import
// can be had again. Per browser: the folder is on that computer.
import type { FileNode } from '../types/files';
import {
	createArchiveBlob,
	downloadArchiveFile,
	downloadFile,
} from '../utils/archiveUtils';
import { saveOpenDocuments } from '../utils/autoCompile';
import { stripAnnotations } from '../utils/fileCommentUtils';
import { isTemporaryFile } from '../utils/fileUtils';
import {
	type Fingerprints,
	folderChanges,
	isFingerprints,
} from '../utils/folderChanges';
import { fileStoreService } from './FileStoreService';

const KEY_PREFIX = 'feuillet-folder-copy-';

export interface FolderCopy {
	/** The folder's name. */
	folder: string;
	/** Each file as the folder last got it. */
	files: Fingerprints;
	/** When: the import, or the last download. */
	at: number;
	/** Once there was a download, each file as the import found it. */
	imported?: Fingerprints;
}

/** Since when the changes are wanted. */
export type FolderChangesSince = 'last-download' | 'import';

export interface FolderDownload {
	/** The files downloaded, by path: main.tex, sections/intro.tex. */
	downloaded: string[];
	/** The folder's files the project no longer has. */
	removed: string[];
	/** The archive's name, when there were several files. */
	archive?: string;
}

interface FolderFile {
	path: string;
	bytes: Uint8Array<ArrayBuffer>;
	mimeType: string;
}

const encoder = new TextEncoder();

// A file as the folder would hold it: a text without Feuillet's comments
// and tracked changes, as « Download » gives it.
const bytesOf = (node: FileNode): Uint8Array<ArrayBuffer> => {
	const content = node.content ?? '';
	const text = node.isBinary ? content : stripAnnotations(content);
	return typeof text === 'string' ? encoder.encode(text) : new Uint8Array(text);
};

const hex = (buffer: ArrayBuffer): string =>
	Array.from(new Uint8Array(buffer), (byte) =>
		byte.toString(16).padStart(2, '0'),
	).join('');

class FolderCopyService {
	private listeners = new Set<() => void>();

	get(projectId: string): FolderCopy | null {
		try {
			const stored = JSON.parse(
				localStorage.getItem(`${KEY_PREFIX}${projectId}`) ?? 'null',
			);
			if (typeof stored?.folder !== 'string' || !isFingerprints(stored.files)) {
				return null;
			}
			return {
				folder: stored.folder,
				files: stored.files,
				at: Number(stored.at) || 0,
				...(isFingerprints(stored.imported)
					? { imported: stored.imported }
					: {}),
			};
		} catch {
			return null;
		}
	}

	forget(projectId: string): void {
		localStorage.removeItem(`${KEY_PREFIX}${projectId}`);
		this.notify();
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/**
	 * Remembers the folder a project was just made of, from the files the
	 * store holds for it (FolderProjectService stored them there).
	 */
	async remember(projectId: string, folder: string): Promise<void> {
		const files = await this.folderFiles(projectId);
		this.put(projectId, {
			folder,
			files: await this.fingerprints(files),
			at: Date.now(),
		});
	}

	/**
	 * Downloads the project's files changed since the folder last got them,
	 * or since the import; null when none changed and none was removed.
	 */
	async downloadChanges(
		projectId: string,
		since: FolderChangesSince = 'last-download',
	): Promise<FolderDownload | null> {
		const copy = this.get(projectId);
		if (!copy) return null;
		const imported = copy.imported ?? copy.files;

		await saveOpenDocuments();
		const files = await this.folderFiles(projectId);
		const now = await this.fingerprints(files);
		const { changed, added, removed } = folderChanges(
			since === 'import' ? imported : copy.files,
			now,
		);
		const wanted = new Set([...changed, ...added]);
		const given = files.filter((file) => wanted.has(file.path));
		if (given.length === 0 && removed.length === 0) return null;

		let archive: string | undefined;
		if (given.length === 1) {
			const [file] = given;
			downloadFile(
				file.bytes,
				file.path.split('/').pop() ?? file.path,
				file.mimeType,
			);
		} else if (given.length > 1) {
			archive = `${copy.folder}-modifications.zip`;
			downloadArchiveFile(
				await createArchiveBlob(
					given.map((file) => ({
						path: file.path,
						data: file.bytes,
						isDirectory: false,
					})),
				),
				archive,
			);
		}

		this.put(projectId, { ...copy, files: now, at: Date.now(), imported });
		return {
			downloaded: given.map((file) => file.path),
			removed,
			archive,
		};
	}

	/** A project's files, as the folder would hold them. */
	private async folderFiles(projectId: string): Promise<FolderFile[]> {
		// The project's store: already open, unless it was just made.
		await fileStoreService.initialize(`yjs:${projectId}`);
		const nodes = await fileStoreService.getAllFiles(false, false, true);
		return nodes
			.filter(
				(node) =>
					node.type === 'file' &&
					!node.isDeleted &&
					node.content !== undefined &&
					!isTemporaryFile(node.path),
			)
			.map((node) => ({
				path: node.path.replace(/^\/+/, ''),
				bytes: bytesOf(node),
				mimeType: node.mimeType || 'application/octet-stream',
			}))
			.sort((a, b) => a.path.localeCompare(b.path));
	}

	private async fingerprints(files: FolderFile[]): Promise<Fingerprints> {
		// No prototype: a path is only a path, even « __proto__ ».
		const fingerprints: Fingerprints = Object.create(null);
		for (const file of files) {
			fingerprints[file.path] = hex(
				await crypto.subtle.digest('SHA-256', file.bytes),
			);
		}
		return fingerprints;
	}

	private put(projectId: string, copy: FolderCopy): void {
		localStorage.setItem(`${KEY_PREFIX}${projectId}`, JSON.stringify(copy));
		this.notify();
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}

export const folderCopyService = new FolderCopyService();
