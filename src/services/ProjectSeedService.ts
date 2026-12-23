// src/services/ProjectSeedService.ts
import type { FileNode } from '../types/files';
import type { ProjectType } from '../types/projects';
import {
	batchExtractArchive,
	normalizeProjectArchiveEntries,
} from '../utils/archiveUtils';
import { fileImportService } from './FileImportService';
import { fileStoreService } from './FileStoreService';

const ARCHIVE_EXTENSION = /\.(zip|tar\.gz|tgz|tar|7z|rar)$/i;

const textOf = (file: FileNode): string =>
	typeof file.content === 'string'
		? file.content
		: file.content
			? new TextDecoder().decode(file.content)
			: '';

class ProjectSeedService {
	/** Writes files into a project that is not open in the editor yet. */
	async storeFiles(projectId: string, files: FileNode[]): Promise<void> {
		if (files.length === 0) return;
		await fileStoreService.initialize(`yjs:${projectId}`);
		await fileStoreService.batchStoreFiles(files, {
			showConflictDialog: false,
			preserveTimestamp: false,
		});
	}

	async filesFromArchive(archive: File): Promise<FileNode[]> {
		const { files, directories } = await batchExtractArchive(archive, '/');
		return normalizeProjectArchiveEntries([...directories, ...files]);
	}

	/**
	 * The files of an archive at an address: the site's own templates
	 * directly; elsewhere through the collaboration server, which may
	 * download from any site, as « Add files from a URL » (most sites do not
	 * let pages download, CORS).
	 */
	async filesFromAddress(address: string): Promise<FileNode[]> {
		const url = new URL(address, window.location.href);
		let content: Blob;
		if (url.origin === window.location.origin) {
			const response = await fetch(url);
			if (!response.ok) {
				throw new Error(`${url.pathname}: ${response.status}`);
			}
			content = await response.blob();
		} else {
			content = new Blob([await fileImportService.fetchUrl(url.href)]);
		}
		return this.filesFromArchive(
			new File([content], 'project.zip', { type: 'application/zip' }),
		);
	}

	projectNameFromArchive(fileName: string): string {
		return fileName.replace(ARCHIVE_EXTENSION, '').trim() || fileName;
	}

	detectProjectType(files: FileNode[]): ProjectType {
		const names = files.filter((file) => file.type === 'file');
		if (names.some((file) => file.name.endsWith('.tex'))) return 'latex';
		if (names.some((file) => file.name.endsWith('.typ'))) return 'typst';
		return 'latex';
	}

	/** Best guess of the document to open first, like Overleaf's main file. */
	findMainFile(files: FileNode[], type: ProjectType): string | null {
		const extension = type === 'typst' ? '.typ' : '.tex';
		const candidates = files
			.filter((file) => file.type === 'file' && file.name.endsWith(extension))
			.sort(
				(a, b) =>
					a.path.split('/').length - b.path.split('/').length ||
					a.path.localeCompare(b.path),
			);
		const preferred = candidates.find(
			(file) => file.name === `main${extension}`,
		);
		if (preferred) return preferred.path;
		if (type === 'typst') return candidates[0]?.path ?? null;
		return (
			candidates.find((file) => textOf(file).includes('\\documentclass'))
				?.path ??
			candidates[0]?.path ??
			null
		);
	}
}

export const projectSeedService = new ProjectSeedService();
