// src/services/FolderProjectService.ts
// « Nouveau projet depuis un dossier »: a folder of the computer becomes a
// project in one step, as TeXstudio opens one. It is chosen from the project
// list (its folder button, the new project dialog, Import) or dropped on it.
//
// Chrome and Edge let a page write into a folder (WorkspaceService): there,
// a chosen folder stays linked to its project, both ways, in that browser.
// Firefox and Safari do not: the project gets a copy of the folder, its
// subfolders included (utils/folderProject), and Git (git pull) or the zip
// download bring the project back to the computer, or « Download the
// changes » (FolderCopyService), which gives only the files changed since.
// A dropped folder is copied in every browser: a drop gives no lasting
// access to it.
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import type { Project } from '../types/projects';
import { folderProjectFiles } from '../utils/folderProject';
import { type UploadTree, chosenFolderTree } from '../utils/folderUpload';
import { authService } from './AuthService';
import { folderCopyService } from './FolderCopyService';
import { notificationService } from './NotificationService';
import { projectSeedService } from './ProjectSeedService';
import { workspaceService } from './WorkspaceService';

const moduleLog = createNamedLogger('FolderProjectService');

export interface CopiedFolderProject {
	project: Project;
	/** The document to open first, as for an archive. */
	mainFile?: string;
	/** The files a compile wrote, left on the computer. */
	leftOut: string[];
}

class FolderProjectService {
	/** Whether a chosen folder stays linked to its project (Chrome, Edge). */
	canLink(): boolean {
		return workspaceService.isSupported();
	}

	/**
	 * Chrome, Edge: a project linked to the folder the person chooses, which
	 * opens at once (the page reloads into it, as Import did). False when no
	 * folder was chosen.
	 */
	async createLinked(): Promise<boolean> {
		let handle: FileSystemDirectoryHandle | null;
		try {
			handle = await workspaceService.pickFolder();
		} catch (error) {
			if ((error as Error)?.name === 'AbortError') return false;
			throw error;
		}
		if (!handle) return false;

		const project = await authService.createProject({
			name: handle.name,
			description: t('Mirrored from a folder on this device'),
			type: 'latex',
			docUrl: '',
			tags: [],
			isFavorite: false,
		});
		await workspaceService.link(project.id, handle);
		window.location.hash = project.docUrl;
		window.location.reload();
		return true;
	}

	/**
	 * The folder the person chooses, with its subfolders; null when they
	 * close the dialog. Every browser has this one, Firefox included.
	 */
	chooseFolder(): Promise<UploadTree | null> {
		return new Promise((resolve) => {
			const input = document.createElement('input');
			input.type = 'file';
			input.webkitdirectory = true;
			input.hidden = true;
			const done = (tree: UploadTree | null) => {
				input.remove();
				resolve(tree);
			};
			input.addEventListener('change', () =>
				done(
					input.files && input.files.length > 0
						? chosenFolderTree(input.files)
						: null,
				),
			);
			input.addEventListener('cancel', () => done(null));
			document.body.appendChild(input);
			input.click();
		});
	}

	/** A new project with a copy of the folder (Firefox, Safari, drops). */
	async createCopy(tree: UploadTree): Promise<CopiedFolderProject> {
		const made = await folderProjectFiles(tree);
		if (!made) {
			throw new Error(t('Choose or drop one folder: it becomes the project.'));
		}
		if (!made.files.some((node) => node.type === 'file')) {
			throw new Error(t('The folder does not contain any files.'));
		}
		const type = projectSeedService.detectProjectType(made.files);
		const project = await authService.createProject({
			name: made.name,
			description: '',
			type,
			tags: [],
			isFavorite: false,
		});
		await projectSeedService.storeFiles(project.id, made.files);
		try {
			await folderCopyService.remember(project.id, made.name);
		} catch (error) {
			// The project is there; only « Download the changes » is not.
			moduleLog.error('Could not remember the folder:', error);
		}
		return {
			project,
			mainFile: projectSeedService.findMainFile(made.files, type) ?? undefined,
			leftOut: made.leftOut,
		};
	}

	/** Says which files a compile wrote stayed on the computer, if any. */
	reportLeftOut(leftOut: string[]): void {
		if (leftOut.length === 0) return;
		notificationService.showInfo(
			t(
				'{count} files a compile wrote stayed on the computer ({files}): Feuillet compiles again.',
				{
					count: leftOut.length,
					files:
						leftOut.length > 3
							? `${leftOut.slice(0, 3).join(', ')}…`
							: leftOut.join(', '),
				},
			),
		);
	}
}

export const folderProjectService = new FolderProjectService();
