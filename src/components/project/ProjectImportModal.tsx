// src/components/project/ProjectImportModal.tsx
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { t } from '@/i18n';
import { useAuth } from '../../hooks/useAuth';
import {
	type ImportOptions,
	type ImportableProject,
	projectImportService,
} from '../../services/ProjectImportService';
import { accountSyncService } from '../../services/AccountSyncService';
import { authService } from '../../services/AuthService';
import { folderProjectService } from '../../services/FolderProjectService';
import {
	MARKDOWN_IMPORT_ACCEPT,
	markdownImportService,
} from '../../services/MarkdownImportService';
import type { MarkdownProject } from '../../services/MarkdownImportService';
import { projectSeedService } from '../../services/ProjectSeedService';
import {
	WORD_IMPORT_ACCEPT,
	wordImportService,
} from '../../services/WordImportService';
import type { Project, TemplateProject } from '../../types/projects';
import { ARCHIVE_ACCEPT, isArchiveFile } from '../../utils/archiveUtils';
import { formatDate } from '../../utils/dateUtils';
import {
	UrlIcon,
	ShareIcon,
	ImportIcon,
	FileIcon,
	FileTextIcon,
	FolderOpenIcon,
	TemplatesIcon,
	ZipFileIcon,
} from '../common/Icons';
import Modal from '../common/Modal';
import { findGitHubPlugin } from '../history/GitHubSyncButton';
import GitHubImportModal from './GitHubImportModal';
import PdfImportModal from './PdfImportModal';
import TemplateImportModal from './TemplateImportModal';
import UrlImportModal from './UrlImportModal';
import YjsLinkImportModal from './YjsLinkImportModal';
import { markInAppProjectLink } from '../../utils/urlProjectLink';

interface ProjectImportModalProps {
	isOpen: boolean;
	onClose: () => void;
	onProjectsImported: () => void;
	onOpenProject?: (project: Project, filePath?: string) => void;
}

const ProjectImportModal: React.FC<ProjectImportModalProps> = ({
	isOpen,
	onClose,
	onProjectsImported,
	onOpenProject,
}) => {
	const { user, isGuestUser } = useAuth();
	const gitHubPlugin = useMemo(findGitHubPlugin, []);
	const canImportFromGitHub =
		Boolean(gitHubPlugin?.gitRemote) && !isGuestUser(user);
	const [importSource, setImportSource] = useState<'template' | 'zip' | null>(
		null,
	);
	const [availableProjects, setAvailableProjects] = useState<
		ImportableProject[]
	>([]);
	const [selectedProjects, setSelectedProjects] = useState<Set<string>>(
		new Set(),
	);
	const [isScanning, setIsScanning] = useState(false);
	// What is being converted: a Markdown file, a Word document.
	const [isConverting, setIsConverting] = useState<'markdown' | 'word' | false>(
		false,
	);
	// Converting needs the TeX Live server, which compiles for accounts.
	const canImportMarkdown = !isGuestUser(user);
	const [isImporting, setIsImporting] = useState(false);
	const [conflictResolution, setConflictResolution] = useState<
		'skip' | 'overwrite' | 'create-new'
	>('create-new');
	const [makeCollaborator, setMakeCollaborator] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [selectedZipFile, setSelectedZipFile] = useState<File | null>(null);
	const [showTemplateModal, setShowTemplateModal] = useState(false);
	const [showUrlModal, setShowUrlModal] = useState(false);
	const [showYjsLinkModal, setShowYjsLinkModal] = useState(false);
	const [showGitHubModal, setShowGitHubModal] = useState(false);
	const [showPdfModal, setShowPdfModal] = useState(false);
	// A PDF is read by the account's server, when it has what it takes.
	const [canImportPdf, setCanImportPdf] = useState(false);
	const userId = user && !isGuestUser(user) ? user.id : null;
	useEffect(() => {
		if (!isOpen || !userId) return;
		let current = true;
		void accountSyncService.pdfImportEnabled(userId).then((enabled) => {
			if (current) setCanImportPdf(enabled);
		});
		return () => {
			current = false;
		};
	}, [isOpen, userId]);

	// A folder of the computer (FolderProjectService): linked to the project
	// in Chrome and Edge, copied into it in Firefox and Safari.
	const canLinkFolder = folderProjectService.canLink();
	const handleFolderImport = async () => {
		setError(null);
		try {
			if (canLinkFolder) {
				await folderProjectService.createLinked();
				return;
			}
			const tree = await folderProjectService.chooseFolder();
			if (!tree) return;
			setIsImporting(true);
			const made = await folderProjectService.createCopy(tree);
			folderProjectService.reportLeftOut(made.leftOut);
			onProjectsImported();
			handleClose();
			onOpenProject?.(made.project, made.mainFile);
		} catch (error) {
			setError(
				error instanceof Error ? error.message : t('Failed to link folder'),
			);
		} finally {
			setIsImporting(false);
		}
	};

	const handleTemplateImport = () => {
		setShowTemplateModal(true);
	};

	const handleUrlImport = () => {
		setShowUrlModal(true);
	};

	const handleYjsLinkImport = () => {
		setShowYjsLinkModal(true);
	};

	const handleYjsLinkSelect = (yjsUrl: string) => {
		window.location.hash = yjsUrl;
		window.location.reload();
	};
	const handleUrlImportSelect = async (data: {
		name: string;
		description: string;
		type: 'latex' | 'typst';
		tags: string[];
		zipUrl: string;
	}) => {
		try {
			setIsImporting(true);
			setError(null);

			const templateUrl = `${window.location.origin}${window.location.pathname}#newProjectName:${encodeURIComponent(data.name)}&newProjectDescription:${encodeURIComponent(data.description)}&newProjectType:${encodeURIComponent(data.type)}&newProjectTags:${encodeURIComponent(data.tags.join(','))}&newProjectFiles:${encodeURIComponent(data.zipUrl)}`;

			markInAppProjectLink(new URL(templateUrl).hash);
			window.location.replace(templateUrl);
			window.location.reload();
		} catch (error) {
			setError(
				error instanceof Error ? error.message : t('Failed to import from URL'),
			);
		} finally {
			setIsImporting(false);
		}
	};

	const handleTemplateSelect = async (template: TemplateProject) => {
		try {
			setIsImporting(true);
			setError(null);

			const fileSuffix = template.file
				? `&file:${encodeURIComponent(template.file)}`
				: '';
			const compileSuffix = template.compile
				? `&compile:${encodeURIComponent(template.compile)}`
				: '';
			const typeSuffix = template.type
				? `&newProjectType:${encodeURIComponent(template.type)}`
				: '';
			const templateUrl = `${window.location.origin}${window.location.pathname}#newProjectName:${encodeURIComponent(template.name)}&newProjectDescription:${encodeURIComponent(template.description)}${typeSuffix}&newProjectTags:${encodeURIComponent(template.tags.join(','))}&newProjectFiles:${encodeURIComponent(template.downloadUrl)}${fileSuffix}${compileSuffix}`;

			markInAppProjectLink(new URL(templateUrl).hash);
			window.location.replace(templateUrl);
			window.location.reload();
		} catch (error) {
			setError(
				error instanceof Error ? error.message : t('Failed to import template'),
			);
		} finally {
			setIsImporting(false);
		}
	};

	const handleZipFileSelect = async (
		event: React.ChangeEvent<HTMLInputElement>,
	) => {
		const file = event.target.files?.[0];
		if (!file) return;
		if (!isArchiveFile(file.name)) {
			setError(t('Unsupported archive format'));
			return;
		}

		try {
			setIsScanning(true);
			setError(null);

			setSelectedZipFile(file);

			const projects = await projectImportService.scanZipFile(file);
			if (projects.length === 0) {
				await createProjectFromPlainArchive(file);
				return;
			}
			setAvailableProjects(projects);
			setImportSource('zip');
			setSelectedProjects(new Set());
		} catch (error) {
			setError(
				error instanceof Error
					? error.message
					: t('Error scanning archive file'),
			);
		} finally {
			setIsScanning(false);
		}
	};

	// Archives without a TeXlyre manifest (e.g. an Overleaf download) become
	// a new project, like Overleaf's "Upload Project".
	const createProjectFromPlainArchive = async (file: File) => {
		const files = await projectSeedService.filesFromArchive(file);
		if (!files.some((node) => node.type === 'file')) {
			throw new Error(t('The archive does not contain any files.'));
		}
		const type = projectSeedService.detectProjectType(files);
		const project = await authService.createProject({
			name: projectSeedService.projectNameFromArchive(file.name),
			description: '',
			type,
			tags: [],
			isFavorite: false,
		});
		await projectSeedService.storeFiles(project.id, files);
		onProjectsImported();
		handleClose();
		onOpenProject?.(
			project,
			projectSeedService.findMainFile(files, type) ?? undefined,
		);
	};

	const createConverted = async (made: MarkdownProject) => {
		const project = await authService.createProject({
			name: made.name,
			description: '',
			type: 'latex',
			tags: [],
			isFavorite: false,
		});
		await projectSeedService.storeFiles(project.id, made.files);
		onProjectsImported();
		handleClose();
		onOpenProject?.(project, made.mainFile);
	};

	// A Markdown file, or an archive with one, as Overleaf's « Import
	// Markdown », or a Word document, as its import of Word documents: a
	// new project with the LaTeX Pandoc makes of it.
	const handleConvertedSelect = async (
		event: React.ChangeEvent<HTMLInputElement>,
		kind: 'markdown' | 'word',
	) => {
		const file = event.target.files?.[0];
		event.target.value = '';
		if (!file) return;
		setIsConverting(kind);
		setError(null);
		try {
			const made =
				kind === 'word'
					? await wordImportService.projectFrom(file)
					: await markdownImportService.projectFrom(file);
			await createConverted(made);
		} catch (error) {
			setError(
				error instanceof Error
					? error.message
					: kind === 'word'
						? t('The document could not be converted.')
						: t('The Markdown file could not be converted.'),
			);
		} finally {
			setIsConverting(false);
		}
	};

	const handleGitHubImported = (project: Project) => {
		setShowGitHubModal(false);
		onProjectsImported();
		handleClose();
		onOpenProject?.(project);
	};

	const handleProjectToggle = (projectId: string) => {
		const newSelected = new Set(selectedProjects);
		if (newSelected.has(projectId)) {
			newSelected.delete(projectId);
		} else {
			newSelected.add(projectId);
		}
		setSelectedProjects(newSelected);
	};

	const handleSelectAll = () => {
		if (selectedProjects.size === availableProjects.length) {
			setSelectedProjects(new Set());
		} else {
			setSelectedProjects(new Set(availableProjects.map((p) => p.id)));
		}
	};

	const handleImport = async () => {
		if (selectedProjects.size === 0) return;

		try {
			setIsImporting(true);
			setError(null);

			const options: ImportOptions = {
				makeCollaborator,
				conflictResolution,
			};

			if (importSource !== 'zip') {
				throw new Error(t('Invalid import source'));
			}
			if (!selectedZipFile) {
				throw new Error(t('No archive file available for import'));
			}

			const result = await projectImportService.importFromZip(
				selectedZipFile,
				Array.from(selectedProjects),
				options,
			);

			if (result.errors.length > 0) {
				setError(
					t('Import completed with errors: {errors}', {
						errors: result.errors.map((e) => e.error).join(', '),
					}),
				);
			}

			if (result.imported.length > 0) {
				document.dispatchEvent(new CustomEvent('projects-imported'));
				onProjectsImported();
				onClose();
			}
		} catch (error) {
			setError(error instanceof Error ? error.message : t('Import failed'));
		} finally {
			setIsImporting(false);
		}
	};

	const handleClose = () => {
		setImportSource(null);
		setAvailableProjects([]);
		setSelectedProjects(new Set());
		setSelectedZipFile(null);
		setError(null);
		setIsScanning(false);
		setIsImporting(false);
		if (fileInputRef.current) {
			fileInputRef.current.value = '';
		}
		onClose();
	};

	const getOwnershipText = (project: ImportableProject) => {
		if (project.originalOwnerId === 'current-user-id') {
			return 'Owned by you';
		}
		return makeCollaborator
			? 'Will be imported as collaborator'
			: 'Will be imported as owner';
	};

	return (
		<>
			<Modal
				isOpen={isOpen}
				onClose={handleClose}
				title={t('Import Projects')}
				help='importProjects'
				icon={ImportIcon}
				size='large'
			>
				<div className='ui-stack' data-gap='md'>
					{error && (
						<div
							className='ui-message'
							data-tone='error'
							style={{ marginBottom: '1rem' }}
						>
							{error}
						</div>
					)}

					{!importSource && (
						<div className='import-source-selection'>
							<h3 className='ui-section-title'>{t('Choose Import Source')}</h3>

							<div className='import-options'>
								<label
									className='ui-choice-card'
									data-role='import-folder'
									onClick={handleFolderImport}
									style={{
										pointerEvents: isScanning || isImporting ? 'none' : 'auto',
										opacity: isScanning || isImporting ? 0.5 : 1,
									}}
								>
									<FolderOpenIcon />
									<div>
										<strong>{t('From a Folder on This Device')}</strong>
										<p>
											{canLinkFolder
												? t(
														'Mirror a folder both ways, so edits on either side stay in sync',
													)
												: t(
														'Copy a folder and its subfolders into a new project',
													)}
										</p>
									</div>
								</label>

								<label
									className='ui-choice-card'
									onClick={handleTemplateImport}
									style={{
										pointerEvents: isScanning || isImporting ? 'none' : 'auto',
										opacity: isScanning || isImporting ? 0.5 : 1,
									}}
								>
									<TemplatesIcon />
									<div>
										<strong>{t('From Template Gallery')}</strong>
										<p>
											{t(
												'Browse and import project templates from the community',
											)}
										</p>
									</div>
								</label>

								<label
									className='ui-choice-card'
									onClick={handleYjsLinkImport}
									style={{
										pointerEvents: isScanning || isImporting ? 'none' : 'auto',
										opacity: isScanning || isImporting ? 0.5 : 1,
									}}
								>
									<ShareIcon />
									<div>
										<strong>{t('From TeXlyre Link')}</strong>
										<p>{t('Open a shared project using its TeXlyre link')}</p>
									</div>
								</label>

								{canImportFromGitHub && gitHubPlugin?.gitRemote ? (
									<label
										className='ui-choice-card'
										onClick={() => setShowGitHubModal(true)}
										style={{
											pointerEvents:
												isScanning || isImporting ? 'none' : 'auto',
											opacity: isScanning || isImporting ? 0.5 : 1,
										}}
									>
										<gitHubPlugin.icon />
										<div>
											<strong>
												{t('From {provider}', {
													provider: gitHubPlugin.gitRemote.displayName,
												})}
											</strong>
											<p>
												{t(
													'Pick one of your repositories, including private ones. The project stays linked for push and pull.',
												)}
											</p>
										</div>
									</label>
								) : null}

								<label
									className='ui-choice-card'
									onClick={handleUrlImport}
									style={{
										pointerEvents: isScanning || isImporting ? 'none' : 'auto',
										opacity: isScanning || isImporting ? 0.5 : 1,
									}}
								>
									<UrlIcon />
									<div>
										<strong>{t('From URL')}</strong>
										<p>
											{t(
												'Import from URL: GitHub, GitLab, Codeberg repositories or archive link',
											)}
										</p>
									</div>
								</label>

								<label className='ui-choice-card'>
									<ZipFileIcon />
									<div>
										<strong>{t('From Archive File')}</strong>
										<p>
											{t(
												'Import a TeXlyre export, or create a project from any archive',
											)}
										</p>
									</div>
									<input
										ref={fileInputRef}
										type='file'
										accept={ARCHIVE_ACCEPT}
										onChange={handleZipFileSelect}
										style={{ display: 'none' }}
										disabled={isScanning || isImporting}
									/>
								</label>

								{canImportMarkdown && (
									<label className='ui-choice-card' data-role='import-markdown'>
										<FileTextIcon />
										<div>
											<strong>{t('From a Markdown File')}</strong>
											<p>
												{t(
													'A Markdown file (.md), or a .zip archive with one and its images, converted to LaTeX by Pandoc',
												)}
											</p>
										</div>
										<input
											type='file'
											accept={MARKDOWN_IMPORT_ACCEPT}
											onChange={(event) =>
												void handleConvertedSelect(event, 'markdown')
											}
											style={{ display: 'none' }}
											disabled={
												isScanning || isImporting || Boolean(isConverting)
											}
										/>
									</label>
								)}

								{canImportMarkdown && (
									<label className='ui-choice-card' data-role='import-word'>
										<FileIcon />
										<div>
											<strong>{t('From a Word Document')}</strong>
											<p>
												{t(
													'A Word document (.docx), converted to LaTeX by Pandoc: its pictures and captions, its Zotero citations, its comments and tracked changes',
												)}
											</p>
										</div>
										<input
											type='file'
											accept={WORD_IMPORT_ACCEPT}
											onChange={(event) =>
												void handleConvertedSelect(event, 'word')
											}
											style={{ display: 'none' }}
											disabled={
												isScanning || isImporting || Boolean(isConverting)
											}
										/>
									</label>
								)}

								{canImportPdf && userId && (
									<label
										className='ui-choice-card'
										data-role='import-pdf'
										onClick={() => setShowPdfModal(true)}
										style={{
											pointerEvents:
												isScanning || isImporting || isConverting
													? 'none'
													: 'auto',
											opacity:
												isScanning || isImporting || isConverting ? 0.5 : 1,
										}}
									>
										<FileTextIcon />
										<div>
											<strong>{t('From a PDF')}</strong>
											<p>
												{t(
													'Its text, formulas, tables and figures read by MinerU and written in LaTeX, to proofread',
												)}
											</p>
										</div>
									</label>
								)}
							</div>

							{isScanning && (
								<div className='ui-loading-state'>
									<div className='loading-spinner' />
									<p>{t('Scanning for projects...')}</p>
								</div>
							)}
							{isConverting && (
								<div
									className='ui-loading-state'
									data-role='markdown-converting'
								>
									<div className='loading-spinner' />
									<p>
										{isConverting === 'word'
											? t('Converting the document to LaTeX...')
											: t('Converting the Markdown to LaTeX...')}
									</p>
								</div>
							)}
						</div>
					)}

					{importSource && availableProjects.length > 0 && (
						<div className='ui-stack' data-gap='md'>
							<div className='ui-section-header'>
								<h3 className='ui-section-title'>
									{t('Available Projects (')}
									{availableProjects.length})
								</h3>
								<button
									type='button'
									className='button secondary'
									onClick={handleSelectAll}
									disabled={isImporting}
								>
									{selectedProjects.size === availableProjects.length
										? t('Deselect All')
										: t('Select All')}
								</button>
							</div>

							<div
								className='ui-card ui-stack'
								data-surface='accent'
								data-padding='md'
								data-gap='md'
							>
								<div className='ui-field'>
									<label>{t('Conflict resolution strategy:')}</label>
									<select
										value={conflictResolution}
										onChange={(e) =>
											setConflictResolution(
												e.target.value as 'skip' | 'overwrite' | 'create-new',
											)
										}
										disabled={isImporting}
									>
										<option value='skip'>{t('Skip existing projects')}</option>
										<option value='overwrite'>
											{t('Merge and overwrite existing projects')}
										</option>
										<option value='create-new'>
											{t('Create new projects (create new URLs on conflict)')}
										</option>
									</select>
								</div>

								<div className='ui-field'>
									<label className='checkbox-control'>
										<input
											type='checkbox'
											checked={makeCollaborator}
											onChange={(e) => setMakeCollaborator(e.target.checked)}
											disabled={isImporting}
										/>
										{t('Import as collaborator (preserve original ownership)')}
									</label>
								</div>
							</div>

							<div className='ui-list' data-scroll='medium'>
								{availableProjects.map((project) => (
									<div
										key={project.id}
										className='ui-list-item'
										data-appearance='flat'
										data-align='center'
										data-padding='md'
										data-interactive='true'
										data-selected={
											selectedProjects.has(project.id) ? 'true' : undefined
										}
										onClick={() =>
											!isImporting && handleProjectToggle(project.id)
										}
									>
										<input
											type='checkbox'
											checked={selectedProjects.has(project.id)}
											onChange={() => handleProjectToggle(project.id)}
											disabled={isImporting}
										/>

										<div
											className='ui-list-content'
											data-grow='true'
											data-gap='xs'
										>
											<strong>{project.name}</strong>
											<span className='ui-note'>
												{project.description || t('No description')}
											</span>
											<div className='ui-meta' data-layout='row'>
												<span>
													{t('Last Modified: {lastModified}', {
														lastModified: formatDate(project.lastModified),
													})}
												</span>
												<span>{getOwnershipText(project)}</span>
											</div>
										</div>
									</div>
								))}
							</div>

							<div
								className='ui-actions'
								data-variant='modal'
								data-align='end'
								data-cross='stretch'
							>
								<button
									type='button'
									className='button secondary'
									onClick={handleClose}
									disabled={isImporting}
								>
									{t('Cancel')}
								</button>
								<button
									type='button'
									className='button primary'
									onClick={handleImport}
									disabled={selectedProjects.size === 0 || isImporting}
								>
									{isImporting
										? 'Importing...'
										: `Import ${selectedProjects.size} Project${selectedProjects.size === 1 ? '' : 's'}`}
								</button>
							</div>
						</div>
					)}

					{importSource && availableProjects.length === 0 && !isScanning && (
						<div className='ui-empty-state'>
							<p>
								{t('No importable projects found in the selected archive.')}
							</p>
							<button
								type='button'
								className='button secondary'
								onClick={() => setImportSource(null)}
							>
								{t('Choose Different Source')}
							</button>
						</div>
					)}
				</div>
			</Modal>

			<TemplateImportModal
				isOpen={showTemplateModal}
				onClose={() => setShowTemplateModal(false)}
				onTemplateSelected={handleTemplateSelect}
			/>

			<UrlImportModal
				isOpen={showUrlModal}
				onClose={() => setShowUrlModal(false)}
				onUrlImport={handleUrlImportSelect}
			/>

			<YjsLinkImportModal
				isOpen={showYjsLinkModal}
				onClose={() => setShowYjsLinkModal(false)}
				onYjsLinkOpen={handleYjsLinkSelect}
			/>

			{showPdfModal && userId ? (
				<PdfImportModal
					isOpen={showPdfModal}
					userId={userId}
					onClose={() => setShowPdfModal(false)}
					onImported={async (made) => {
						await createConverted(made);
						setShowPdfModal(false);
					}}
				/>
			) : null}

			{showGitHubModal && gitHubPlugin?.gitRemote ? (
				<GitHubImportModal
					isOpen={showGitHubModal}
					onClose={() => setShowGitHubModal(false)}
					provider={gitHubPlugin.gitRemote}
					icon={gitHubPlugin.icon}
					onImported={handleGitHubImported}
				/>
			) : null}
		</>
	);
};

export default ProjectImportModal;
