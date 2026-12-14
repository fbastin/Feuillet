// src/components/app/ProjectApp.tsx
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';

import { APP_NAME, APP_SOURCE_URL } from '@/branding';
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { typesetterRegistryService } from '../../services/TypesetterRegistryService';
import {
	FileImportError,
	fileImportService,
} from '../../services/FileImportService';
import { folderProjectService } from '../../services/FolderProjectService';
import { notificationService } from '../../services/NotificationService';
import { downloadFile } from '../../utils/archiveUtils';
import { outputFileName } from '../../utils/fileImportUtils';
import feuilletLogo from '../../assets/images/feuillet.svg';
import { useAuth } from '../../hooks/useAuth';
import { useWheelScroll } from '../../hooks/useWheelScroll';
import { useDiskBackup } from '../../hooks/useDiskBackup';
import { useTheme } from '../../hooks/useTheme';
import {
	ACCOUNT_PROJECTS_CHANGED,
	AccountServerError,
	accountSyncService,
} from '../../services/AccountSyncService';
import { projectSeedService } from '../../services/ProjectSeedService';
import { projectTemplateService } from '../../services/ProjectTemplateService';
import type { FileNode } from '../../types/files';
import type { Project, ProjectType, ProjectGroup } from '../../types/projects';
import {
	type ProjectTemplateChoice,
	createStarterFile,
} from '../../utils/projectStarterUtils';
import { type ProjectView, inProjectView } from '../../utils/projectViewUtils';
import {
	type UploadTree,
	droppedEntries,
	readDroppedTree,
} from '../../utils/folderUpload';
import { listedBeforeTexlive } from '../../utils/browserCompilerMigration';
import { TEXLIVE_TYPESETTER_ID } from '../../utils/texliveTypesetter';
import {
	isValidYjsUrl,
	buildUrlWithFragments,
	parseUrlFragments,
	pushHash,
} from '../../utils/urlUtils';
import BackupDiscoveryModal from '../backup/BackupDiscoveryModal';
import BackupStatusIndicator from '../backup/BackupStatusIndicator';
import Modal from '../common/Modal';
import ResizablePanel from '../common/ResizablePanel';
import ExportAccountModal from '../profile/ExportAccountModal';
import ProfileSettingsModal, {
	type ProfileSettingsTab,
} from '../profile/ProfileSettingsModal';
import UserDropdown from '../profile/UserDropdown';
import CopyProjectModal from '../project/CopyProjectModal';
import ProjectExportModal from '../project/ProjectExportModal';
import ProjectDeleteModal from '../project/ProjectDeleteModal';
import ProjectForm from '../project/ProjectForm';
import ProjectImportModal from '../project/ProjectImportModal';
import ProjectList from '../project/ProjectList';
import ProjectPanel from '../project/ProjectPanel';
import SettingsButton from '../settings/SettingsButton';
import PrivacyModal from '../common/PrivacyModal';
import DeleteAccountModal from '../profile/DeleteAccountModal';
import GuestUpgradeBanner from '../auth/GuestUpgradeBanner';
import GuestUpgradeModal from '../auth/GuestUpgradeModal';
import { FolderOpenIcon, NewProjectIcon } from '../common/Icons';
import FooterLinks from '../common/FooterLinks';
import GuideButton from '../common/GuideButton';
import ServiceStatusBanner from '../common/ServiceStatusBanner';
import QuotaBanner from '../common/QuotaBanner';
import UpdateBanner from '../common/UpdateBanner';

const moduleLog = createNamedLogger('ProjectApp');

const withFileFragment = (docUrl: string, filePath?: string | null) =>
	filePath ? `${docUrl}&file:${encodeURIComponent(filePath)}` : docUrl;

interface ProjectManagerProps {
	onOpenProject: (
		docUrl: string,
		projectName?: string,
		projectDescription?: string,
		projectType?: ProjectType,
		projectGroup?: ProjectGroup,
		projectId?: string,
	) => void;
	onLogout: () => void;
}

// Projects this page has tried to move to TeX Live in the list.
const triedTexliveMove = new Set<string>();

const ProjectApp: React.FC<ProjectManagerProps> = ({
	onOpenProject,
	onLogout,
}) => {
	const {
		user,
		getProjects,
		createProject,
		updateProject,
		deleteProject,
		toggleFavorite,
		isGuestUser,
	} = useAuth();
	const { currentThemePlugin, currentLayout } = useTheme();
	const {
		discoveredProjects,
		showDiscoveryModal,
		dismissDiscovery,
		getRootHandle,
	} = useDiskBackup();
	const backupRootHandle = getRootHandle();

	const [projects, setProjects] = useState<Project[]>([]);
	const [filteredProjects, setFilteredProjects] = useState<Project[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
	const [availableTags, setAvailableTags] = useState<string[]>([]);
	const [availableTypes, setAvailableTypes] = useState<string[]>([]);
	const [availableGroups, setAvailableGroups] = useState<string[]>([]);
	const [searchQuery, setSearchQuery] = useState('');
	const [selectedTag, setSelectedTag] = useState('');
	const [selectedType, setSelectedType] = useState('');
	const [selectedGroup, setSelectedGroup] = useState('');
	const [projectView, setProjectView] = useState<ProjectView>('all');
	const [copySource, setCopySource] = useState<Project | null>(null);
	const [sidebarWidth, setSidebarWidth] = useState(
		currentLayout?.defaultFileExplorerWidth || 250,
	);

	const headerRightRef = useWheelScroll<HTMLDivElement>();
	const [showProfileModal, setShowProfileModal] = useState(false);
	const [profileTab, setProfileTab] = useState<ProfileSettingsTab>('account');
	const [showAccountExportModal, setShowAccountExportModal] = useState(false);
	const [showCreateModal, setShowCreateModal] = useState(false);
	const [showEditModal, setShowEditModal] = useState(false);
	const [showDeleteModal, setShowDeleteModal] = useState(false);
	const [showGuestUpgradeModal, setShowGuestUpgradeModal] = useState(false);
	const [currentProject, setCurrentProject] = useState<Project | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [showImportModal, setShowImportModal] = useState(false);
	const [showExportModal, setShowExportModal] = useState(false);
	const [showMultiDeleteModal, setShowMultiDeleteModal] = useState(false);
	const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] =
		useState(false);
	const [selectedProjectsForExport, setSelectedProjectsForExport] = useState<
		Project[]
	>([]);
	const [selectedProjectsForDelete, setSelectedProjectsForDelete] = useState<
		Project[]
	>([]);
	const [showPrivacy, setShowPrivacy] = useState(false);
	// A folder dragged over the list, and one becoming a project.
	const [folderDropActive, setFolderDropActive] = useState(false);
	const [isMakingFolderProject, setIsMakingFolderProject] = useState(false);

	const loadProjects = useCallback(async () => {
		try {
			setIsLoading(true);
			const userProjects = await getProjects();
			setProjects(userProjects);
			setFilteredProjects(userProjects);

			const tags = new Set<string>();
			userProjects.forEach((project) => {
				project.tags?.forEach((tag) => {
					tags.add(tag);
				});
			});

			setAvailableTags(Array.from(tags));
			setAvailableTypes(
				Array.from(new Set(userProjects.map((project) => project.type))),
			);
			setAvailableGroups(
				Array.from(
					new Set(
						userProjects.map(
							(project) =>
								project.group ??
								typesetterRegistryService.get(project.compilerId ?? '')
									?.projectGroup ??
								project.type,
						),
					),
				),
			);
		} catch (error) {
			moduleLog.error('Failed to load projects:', error);
		} finally {
			setIsLoading(false);
		}
	}, [getProjects]);

	useEffect(() => {
		loadProjects();
	}, [loadProjects]);

	// Projects listed with the browser compiler since before TeX Live show
	// TeX Live, which they move to once opened (useBrowserCompilerMigration).
	// Each is tried once, so that one that cannot change does not loop.
	const [texliveOffered, setTexliveOffered] = useState(
		() => typesetterRegistryService.get(TEXLIVE_TYPESETTER_ID) !== undefined,
	);
	useEffect(
		() =>
			typesetterRegistryService.onChange(() =>
				setTexliveOffered(
					typesetterRegistryService.get(TEXLIVE_TYPESETTER_ID) !== undefined,
				),
			),
		[],
	);
	useEffect(() => {
		if (!texliveOffered) return;
		const stale = projects.filter(
			(project) =>
				listedBeforeTexlive(project) && !triedTexliveMove.has(project.id),
		);
		if (stale.length === 0) return;
		for (const project of stale) triedTexliveMove.add(project.id);
		void (async () => {
			let moved = 0;
			for (const project of stale) {
				try {
					await updateProject({
						...project,
						compilerId: TEXLIVE_TYPESETTER_ID,
					});
					moved++;
				} catch (error) {
					moduleLog.warn('Failed to move a project to TeX Live:', error);
				}
			}
			if (moved > 0) await loadProjects();
		})();
	}, [texliveOffered, projects, updateProject, loadProjects]);

	// Projects created, renamed or deleted on another device.
	useEffect(() => {
		const reload = () => void loadProjects();
		window.addEventListener(ACCOUNT_PROJECTS_CHANGED, reload);
		return () => window.removeEventListener(ACCOUNT_PROJECTS_CHANGED, reload);
	}, [loadProjects]);

	const handleAccountDeleted = async () => {
		setIsDeleteAccountModalOpen(false);
		await onLogout();
	};

	const handleGuestUpgradeSuccess = () => {
		setShowGuestUpgradeModal(false);
	};

	// Leaving a project shared with one, as Overleaf's "Leave": the server
	// first, so that the project does not come back with the next sync.
	const leaveProject = async (project: Project) => {
		if (project.docUrl.startsWith('yjs:')) {
			try {
				await accountSyncService.leaveProject(project.docUrl.slice(4));
			} catch (error) {
				throw new Error(
					error instanceof AccountServerError && error.code === 'unreachable'
						? t('Could not reach the collaboration server.')
						: t('Could not leave the project.'),
					{ cause: error },
				);
			}
		}
		await deleteProject(project.id);
	};
	const sharedWithMe = (project: Project) => project.owner === 'other';

	// Deleting one's project for good erases it from the server too, for
	// its collaborators as well, as on Overleaf: the server first, so that
	// nothing stays there unlisted. A project nobody owns, which this
	// account may not delete there, only leaves this device.
	const deleteForGood = async (project: Project) => {
		if (project.docUrl.startsWith('yjs:')) {
			try {
				await accountSyncService.deleteProjectForGood(project.docUrl.slice(4));
			} catch (error) {
				const ownerless =
					project.owner !== 'you' &&
					error instanceof AccountServerError &&
					error.status === 403;
				if (!ownerless) {
					throw new Error(
						error instanceof AccountServerError && error.code === 'unreachable'
							? t('Could not reach the collaboration server.')
							: t('Could not delete the project on the server.'),
						{ cause: error },
					);
				}
			}
		}
		await deleteProject(project.id);
	};

	const handleMultiDeleteProjects = async (projectIds: string[]) => {
		try {
			setIsSubmitting(true);
			for (const projectId of projectIds) {
				const project = projects.find((entry) => entry.id === projectId);
				if (!project) await deleteProject(projectId);
				else if (sharedWithMe(project)) await leaveProject(project);
				else await deleteForGood(project);
			}
			await loadProjects();
		} catch (error) {
			moduleLog.error('Failed to delete projects:', error);
			setError(
				error instanceof Error ? error.message : t('Failed to delete projects'),
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	useEffect(() => {
		const query = searchQuery.trim().toLowerCase();
		setFilteredProjects(
			projects.filter(
				(project) =>
					(!query ||
						project.name.toLowerCase().includes(query) ||
						project.description.toLowerCase().includes(query) ||
						project.tags.some((tag) => tag.toLowerCase().includes(query))) &&
					(!selectedTag || project.tags.includes(selectedTag)) &&
					(!selectedType || project.type === selectedType) &&
					(!selectedGroup ||
						(project.group ?? project.type) === selectedGroup) &&
					inProjectView(project, projectView),
			),
		);
	}, [
		projects,
		searchQuery,
		selectedTag,
		selectedType,
		selectedGroup,
		projectView,
	]);

	const handleSearch = (query: string) => setSearchQuery(query);
	const handleFilterByTag = (tag: string) => setSelectedTag(tag);
	const handleFilterByType = (type: string) => setSelectedType(type);
	const handleFilterByGroup = (group: string) => setSelectedGroup(group);

	const handleCreateProject = async (projectData: {
		name: string;
		description: string;
		type: ProjectType;
		group?: ProjectGroup;
		compilerId?: string;
		tags: string[];
		docUrl?: string;
		isFavorite: boolean;
		template?: ProjectTemplateChoice;
	}) => {
		try {
			setIsSubmitting(true);
			setError(null);

			const { template, ...fields } = projectData;
			const author = user?.name?.trim() || user?.username || '';
			// The template's files first: a project is only made if they load.
			let files: FileNode[] = [];
			let mainFile: string | undefined;
			if (template && template.id !== 'blank' && fields.type === 'latex') {
				files = await projectTemplateService.createFiles(
					template.id,
					template.language,
					{ title: fields.name, author },
				);
				mainFile = '/main.tex';
			} else {
				const starter = createStarterFile(
					fields.type,
					fields.name,
					author,
					template?.language,
				);
				if (starter) {
					files = [starter];
					mainFile = starter.path;
				}
			}

			const newProject = await createProject(fields);
			await projectSeedService
				.storeFiles(newProject.id, files)
				.catch((seedError) => {
					moduleLog.warn('Failed to add the starter files:', seedError);
				});
			setShowCreateModal(false);
			await loadProjects();

			if (newProject.docUrl) {
				sessionStorage.setItem(
					'projectMetadata',
					JSON.stringify({
						name: projectData.name,
						description: projectData.description,
						type: projectData.type,
						group: projectData.group,
						compilerId: projectData.compilerId,
					}),
				);
				onOpenProject(
					withFileFragment(newProject.docUrl, mainFile),
					newProject.name,
					newProject.description,
					newProject.type,
					newProject.group,
					newProject.id,
				);
			}
		} catch (error) {
			moduleLog.error('Failed to create project:', error);
			setError(
				error instanceof Error ? error.message : t('Failed to create project'),
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleUpdateProject = async (projectData: {
		name: string;
		description: string;
		tags: string[];
		docUrl?: string;
		isFavorite: boolean;
	}) => {
		if (!currentProject) return;

		try {
			setIsSubmitting(true);
			setError(null);

			await updateProject({
				...currentProject,
				tags: projectData.tags,
				isFavorite: projectData.isFavorite,
			});
			setShowEditModal(false);
			await loadProjects();
		} catch (error) {
			moduleLog.error('Failed to update project:', error);
			setError(
				error instanceof Error ? error.message : t('Failed to update project'),
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleDeleteProject = async () => {
		if (!currentProject) return;

		try {
			setIsSubmitting(true);
			if (sharedWithMe(currentProject)) await leaveProject(currentProject);
			else await deleteForGood(currentProject);
			setShowDeleteModal(false);
			await loadProjects();
		} catch (error) {
			moduleLog.error('Failed to delete project:', error);
			setError(
				error instanceof Error ? error.message : t('Failed to delete project'),
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleToggleFavorite = async (projectId: string) => {
		try {
			await toggleFavorite(projectId);
			await loadProjects();
		} catch (error) {
			moduleLog.error('Failed to toggle favorite status:', error);
		}
	};

	// Archived or in the trash, here and on the account's other devices.
	const moveProjects = async (ids: string[], change: Partial<Project>) => {
		try {
			for (const project of projects.filter((p) => ids.includes(p.id))) {
				await updateProject({ ...project, ...change });
			}
		} catch (error) {
			moduleLog.error('Failed to move projects:', error);
			setError(
				error instanceof Error ? error.message : t('Failed to update project'),
			);
		}
		await loadProjects();
	};
	const handleArchiveProjects = (ids: string[], archived: boolean) =>
		void moveProjects(ids, { archived });
	const handleTrashProjects = (ids: string[], trashed: boolean) =>
		void moveProjects(ids, { trashedAt: trashed ? Date.now() : undefined });

	// As Overleaf's « Download PDF » in the project list: the project compiled
	// now with TeX Live, its main document, compiler and year.
	const handleDownloadPdf = async (project: Project) => {
		const operationId = `download-pdf-${project.id}`;
		const fileName = outputFileName(project.name);
		notificationService.showLoading(
			t('Compiling {name}...', { name: project.name }),
			operationId,
		);
		try {
			const pdf = await fileImportService.compileOutput(project);
			downloadFile(new Uint8Array(pdf), fileName, 'application/pdf');
			notificationService.showSuccess(
				t('{name} was downloaded.', { name: fileName }),
				{ operationId },
			);
		} catch (error) {
			notificationService.showError(
				error instanceof FileImportError
					? error.message
					: t('The PDF could not be made.'),
				{ operationId },
			);
		}
	};

	// The collaboration server copies the project; it then opens here.
	const handleCopyProject = async (source: Project, name: string) => {
		const sourceId = source.docUrl.startsWith('yjs:')
			? source.docUrl.slice(4)
			: source.id;
		let copyId: string | null;
		try {
			copyId = await accountSyncService.copyProject(sourceId, name);
		} catch (error) {
			throw new Error(
				error instanceof AccountServerError && error.code === 'unreachable'
					? t('Could not reach the collaboration server.')
					: t('Could not copy the project.'),
				{ cause: error },
			);
		}
		if (!copyId) throw new Error(t('Could not copy the project.'));
		const copy = await createProject({
			name,
			description: source.description,
			type: source.type,
			group: source.group,
			compilerId: source.compilerId,
			tags: source.tags ?? [],
			isFavorite: false,
			docUrl: `yjs:${copyId}`,
		});
		setCopySource(null);
		await loadProjects();
		onOpenProject(
			copy.docUrl,
			copy.name,
			copy.description,
			copy.type,
			copy.group,
			copy.id,
		);
	};
	const canCopy = !isGuestUser(user) && accountSyncService.isLinked();

	const handleToggleViewMode = () => {
		setViewMode((prev) => (prev === 'grid' ? 'list' : 'grid'));
	};

	const handleExportSelected = async (selectedIds: string[]) => {
		try {
			const selectedProjects = projects.filter((p) =>
				selectedIds.includes(p.id),
			);
			setSelectedProjectsForExport(selectedProjects);
			setShowExportModal(true);
		} catch (error) {
			moduleLog.error('Error preparing export:', error);
			setError(t('Failed to prepare projects for export'));
		}
	};

	const handleDeleteSelected = async (selectedIds: string[]) => {
		try {
			const selectedProjects = projects.filter((p) =>
				selectedIds.includes(p.id),
			);
			setSelectedProjectsForDelete(selectedProjects);
			setShowMultiDeleteModal(true);
		} catch (error) {
			moduleLog.error('Error preparing delete:', error);
			setError(t('Failed to prepare projects for deletion'));
		}
	};

	const openCreateModal = () => {
		setError(null);
		setShowCreateModal(true);
	};

	const openImportModal = () => {
		setError(null);
		setShowImportModal(true);
	};

	const handleProjectsImported = async () => {
		await loadProjects();
	};

	const handleDiscoveryImport = async () => {
		dismissDiscovery();
		await loadProjects();
	};

	const openEditModal = (project: Project) => {
		setError(null);
		setCurrentProject(project);
		setShowEditModal(true);
	};

	const leaving = !!currentProject && sharedWithMe(currentProject);
	const openDeleteModal = (project: Project) => {
		setError(null);
		setCurrentProject(project);
		setShowDeleteModal(true);
	};

	const handleOpenDefault = (project: Project) => {
		if (!project.docUrl) {
			moduleLog.error('Project has no document URL:', project);
			setError(
				t(
					'This project has no associated document. Please try creating a new project',
				),
			);
			return;
		}

		if (!isValidYjsUrl(project.docUrl)) {
			moduleLog.error('Invalid document URL format:', project.docUrl);
			setError(
				t('Invalid document URL format: {url}', { url: project.docUrl }),
			);
			return;
		}

		// This builds URL with last opened file/doc if available
		let finalUrl = project.docUrl;
		if (project.lastOpenedDocId || project.lastOpenedFilePath) {
			const currentFragment = parseUrlFragments(finalUrl);
			const newUrl = buildUrlWithFragments(
				currentFragment.yjsUrl,
				project.lastOpenedDocId,
				project.lastOpenedFilePath,
			);
			finalUrl = newUrl;
		}

		onOpenProject(
			finalUrl,
			project.name,
			project.description,
			project.type,
			project.group,
			project.id,
		);
	};

	const openProject = async (project: Project, filePath?: string) => {
		if (!project.docUrl) {
			moduleLog.error('Project has no document URL:', project);
			setError(
				t(
					'This project has no associated document. Please try creating a new project',
				),
			);
			return;
		}

		if (!isValidYjsUrl(project.docUrl)) {
			moduleLog.error('Invalid document URL format:', project.docUrl);
			setError(
				t('Invalid document URL format: {url}', { url: project.docUrl }),
			);
			return;
		}

		onOpenProject(
			withFileFragment(project.docUrl, filePath),
			project.name,
			project.description,
			project.type,
			project.group,
			project.id,
		);
	};

	const handleSidebarResize = (width: number) => {
		setSidebarWidth(width);
	};

	// « New Project from a Folder » (FolderProjectService): a copy of the
	// folder, chosen in Firefox and Safari or dropped on the list anywhere,
	// becomes a project, which opens.
	const openFolderCopy = async (tree: UploadTree) => {
		const operationId = 'new-project-from-folder';
		setIsMakingFolderProject(true);
		notificationService.showLoading(
			t('Making a project of the folder...'),
			operationId,
		);
		try {
			const made = await folderProjectService.createCopy(tree);
			notificationService.dismiss(operationId);
			setShowCreateModal(false);
			await loadProjects();
			folderProjectService.reportLeftOut(made.leftOut);
			await openProject(made.project, made.mainFile);
		} catch (error) {
			notificationService.dismiss(operationId);
			setError(
				error instanceof Error
					? error.message
					: t('The folder could not become a project.'),
			);
		} finally {
			setIsMakingFolderProject(false);
		}
	};

	// In Chrome and Edge the folder stays linked to the project instead.
	const handleCreateFromFolder = async () => {
		setError(null);
		try {
			if (folderProjectService.canLink()) {
				await folderProjectService.createLinked();
				return;
			}
			const tree = await folderProjectService.chooseFolder();
			if (tree) await openFolderCopy(tree);
		} catch (error) {
			setError(
				error instanceof Error
					? error.message
					: t('The folder could not become a project.'),
			);
		}
	};

	const isFileDrag = (event: React.DragEvent) =>
		!event.defaultPrevented &&
		Array.from(event.dataTransfer?.types ?? []).includes('Files');

	const handleFolderDragOver = (event: React.DragEvent<HTMLDivElement>) => {
		if (!isFileDrag(event) || isMakingFolderProject) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'copy';
		setFolderDropActive(true);
	};

	const handleFolderDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
		if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
			return;
		}
		setFolderDropActive(false);
	};

	const handleFolderDrop = async (event: React.DragEvent<HTMLDivElement>) => {
		if (!isFileDrag(event)) return;
		event.preventDefault();
		setFolderDropActive(false);
		if (isMakingFolderProject) return;
		// Taken while the drop lasts: the list empties after it.
		const entries = droppedEntries(event.dataTransfer);
		if (entries?.length !== 1 || !entries[0].isDirectory) {
			setError(t('Drop one folder here: it becomes a new project.'));
			return;
		}
		setError(null);
		try {
			await openFolderCopy(await readDroppedTree(entries));
		} catch (error) {
			setError(
				error instanceof Error
					? error.message
					: t('The folder could not become a project.'),
			);
		}
	};

	return (
		<div className={`app-container ${currentThemePlugin?.id || 'default'}`}>
			{isGuestUser(user) && (
				<GuestUpgradeBanner
					onOpenUpgradeModal={() => setShowGuestUpgradeModal(true)}
				/>
			)}
			<ServiceStatusBanner />
			<QuotaBanner />
			<UpdateBanner />
			<header data-role='projects'>
				<div className='header-left ui-actions'>
					<h1>{t('All Projects')}</h1>
				</div>

				<div className='header-center'>
					<a
						href={APP_SOURCE_URL}
						target='_blank'
						rel='noreferrer'
						title={APP_NAME}
					>
						<img src={feuilletLogo} className='logo' alt={APP_NAME} />
					</a>
				</div>

				<div className='header-right scroll-x ui-actions' ref={headerRightRef}>
					{!isGuestUser(user) && (
						<BackupStatusIndicator className='header-backup-indicator' />
					)}
					<GuideButton topic='home' variant='header' />
					<SettingsButton className='header-settings-button' />
					<UserDropdown
						username={user?.username || ''}
						onLogout={onLogout}
						onOpenProfile={(tab) => {
							setProfileTab(tab ?? 'account');
							setShowProfileModal(true);
						}}
						onOpenExport={() => setShowAccountExportModal(true)}
						onOpenDeleteAccount={() => setIsDeleteAccountModalOpen(true)}
						onOpenUpgrade={() => setShowGuestUpgradeModal(true)}
						isGuest={isGuestUser(user)}
					/>
				</div>
			</header>

			<div className='main-content'>
				<ResizablePanel
					direction='horizontal'
					width={sidebarWidth}
					minWidth={currentLayout?.minFileExplorerWidth || 200}
					maxWidth={currentLayout?.maxFileExplorerWidth || 500}
					onResize={handleSidebarResize}
					className='sidebar-container'
				>
					<ProjectPanel
						onCreateProject={openCreateModal}
						onCreateFromFolder={handleCreateFromFolder}
						onImportProject={openImportModal}
						onSearch={handleSearch}
						onFilterByTag={handleFilterByTag}
						onFilterByType={handleFilterByType}
						onFilterByGroup={handleFilterByGroup}
						onOpenProject={openProject}
						view={projectView}
						onChangeView={setProjectView}
						projects={projects}
						availableTags={availableTags}
						availableTypes={availableTypes}
						availableGroups={availableGroups}
					/>
				</ResizablePanel>

				<div
					className='editor-container'
					data-role='project-drop-zone'
					data-drop-active={folderDropActive ? 'true' : undefined}
					data-drop-label={t('Drop the folder: it becomes a new project')}
					onDragOver={handleFolderDragOver}
					onDragLeave={handleFolderDragLeave}
					onDrop={handleFolderDrop}
				>
					{error && (
						<div
							className='ui-message'
							data-tone='error'
							style={{
								padding: '1rem',
								margin: '1rem',
								borderRadius: '4px',
							}}
						>
							{error}
						</div>
					)}

					{isLoading ? (
						<div className='ui-loading-state' data-fill='true'>
							<div className='loading-spinner' />
							<p>{t('Loading projects...')}</p>
						</div>
					) : (
						<ProjectList
							// key={`${searchQuery}:${selectedTag}:${selectedType}:${selectedGroup}`}
							projects={filteredProjects}
							onOpenProject={openProject}
							onOpenProjectDefault={handleOpenDefault}
							onEditProject={openEditModal}
							onDeleteProject={openDeleteModal}
							onToggleFavorite={handleToggleFavorite}
							onToggleViewMode={handleToggleViewMode}
							onExportSelected={handleExportSelected}
							onDeleteSelected={
								projectView === 'trash' ? handleDeleteSelected : undefined
							}
							onCopyProject={canCopy ? setCopySource : undefined}
							onArchiveProjects={handleArchiveProjects}
							onDownloadPdf={handleDownloadPdf}
							onTrashProjects={handleTrashProjects}
							onLeaveProject={openDeleteModal}
							view={projectView}
							viewMode={viewMode}
						/>
					)}
				</div>
				<CopyProjectModal
					project={copySource}
					onClose={() => setCopySource(null)}
					onCopy={handleCopyProject}
				/>

				<ProjectExportModal
					isOpen={showExportModal}
					onClose={() => setShowExportModal(false)}
					selectedProjects={selectedProjectsForExport}
				/>

				<ProjectDeleteModal
					isOpen={showMultiDeleteModal}
					onClose={() => setShowMultiDeleteModal(false)}
					selectedProjects={selectedProjectsForDelete}
					onDeleteProjects={handleMultiDeleteProjects}
				/>
			</div>

			<footer>
				<FooterLinks
					onShowPrivacy={() => {
						pushHash('privacy-policy');
						setShowPrivacy(true);
					}}
				/>
			</footer>

			<PrivacyModal
				isOpen={showPrivacy}
				onClose={() => {
					setShowPrivacy(false);
					if (window.location.hash === '#privacy-policy') {
						history.back();
					}
				}}
			/>

			<Modal
				isOpen={showCreateModal}
				onClose={() => setShowCreateModal(false)}
				title={t('Create New Project')}
				help='newProject'
				icon={NewProjectIcon}
			>
				{error && (
					<div className='form-error' style={{ marginBottom: '1rem' }}>
						{error}
					</div>
				)}
				<div className='ui-note' data-role='folder-project-offer'>
					<span>
						{t('Are your files already in a folder on this computer?')}
					</span>
					<button
						type='button'
						className='button secondary'
						data-action='create-from-folder'
						onClick={handleCreateFromFolder}
						disabled={isSubmitting || isMakingFolderProject}
					>
						<FolderOpenIcon />
						<span>{t('Start from a folder')}</span>
					</button>
				</div>
				<ProjectForm
					onSubmit={handleCreateProject}
					onCancel={() => setShowCreateModal(false)}
					isSubmitting={isSubmitting}
				/>
			</Modal>

			<Modal
				isOpen={showEditModal}
				onClose={() => setShowEditModal(false)}
				title={t('Edit Project')}
			>
				{error && (
					<div className='form-error' style={{ marginBottom: '1rem' }}>
						{error}
					</div>
				)}
				{currentProject && (
					<ProjectForm
						project={currentProject}
						onSubmit={handleUpdateProject}
						onCancel={() => setShowEditModal(false)}
						isSubmitting={isSubmitting}
						disableNameAndDescription={true}
					/>
				)}
			</Modal>

			<Modal
				isOpen={showDeleteModal}
				onClose={() => setShowDeleteModal(false)}
				title={leaving ? t('Leave project') : t('Delete Project')}
				size='small'
			>
				<div
					className='delete-confirmation'
					data-role={leaving ? 'leave-confirmation' : 'delete-confirmation'}
				>
					{leaving ? (
						<>
							<p>
								{t('Leave the project "{projectName}"?', {
									projectName: currentProject?.name || '',
								})}
							</p>
							<p className='ui-message' data-tone='warning'>
								{t(
									'It leaves your list on all your devices, and you can no longer open it unless its owner invites you again. The project itself stays with its owner.',
								)}
							</p>
						</>
					) : (
						<>
							<p>
								{t(
									'Are you sure you want to delete the project "{projectName}"?',
									{
										projectName: currentProject?.name || '',
									},
								)}
							</p>
							<p className='ui-message' data-tone='warning'>
								{t(
									'It is erased from the server too, with its documents, files and versions, for its collaborators as well. This action cannot be undone.',
								)}
							</p>
						</>
					)}
					{error && showDeleteModal && (
						<p className='ui-message' data-tone='error'>
							{error}
						</p>
					)}

					<div
						className='ui-actions'
						data-variant='modal'
						data-align='end'
						data-cross='stretch'
					>
						<button
							type='button'
							className='button secondary'
							onClick={() => setShowDeleteModal(false)}
							disabled={isSubmitting}
						>
							{t('Cancel')}
						</button>
						<button
							type='button'
							className='button danger'
							data-action={leaving ? 'confirm-leave' : 'confirm-delete'}
							onClick={handleDeleteProject}
							disabled={isSubmitting}
						>
							{leaving
								? isSubmitting
									? t('Leaving...')
									: t('Leave project')
								: isSubmitting
									? t('Deleting...')
									: t('Delete Project')}
						</button>
					</div>
				</div>
			</Modal>

			{/* Guest users cannot access profile/account features */}
			{!isGuestUser(user) && (
				<>
					<ProfileSettingsModal
						isOpen={showProfileModal}
						onClose={() => setShowProfileModal(false)}
						initialTab={profileTab}
					/>

					<ExportAccountModal
						isOpen={showAccountExportModal}
						onClose={() => setShowAccountExportModal(false)}
						showProjectSelection={false}
					/>

					<DeleteAccountModal
						isOpen={isDeleteAccountModalOpen}
						onClose={() => setIsDeleteAccountModalOpen(false)}
						onAccountDeleted={handleAccountDeleted}
						onOpenExport={() => setShowAccountExportModal(true)}
					/>
				</>
			)}

			{isGuestUser(user) && (
				<GuestUpgradeModal
					isOpen={showGuestUpgradeModal}
					onClose={() => setShowGuestUpgradeModal(false)}
					onUpgradeSuccess={handleGuestUpgradeSuccess}
				/>
			)}

			<ProjectImportModal
				isOpen={showImportModal}
				onClose={() => setShowImportModal(false)}
				onProjectsImported={handleProjectsImported}
				onOpenProject={openProject}
			/>

			{/* Guest users cannot access backup features */}
			{!isGuestUser(user) && backupRootHandle && (
				<>
					<BackupDiscoveryModal
						isOpen={showDiscoveryModal}
						onClose={dismissDiscovery}
						rootHandle={backupRootHandle}
						discoveredProjects={discoveredProjects}
						onProjectsImported={handleDiscoveryImport}
					/>
				</>
			)}
		</div>
	);
};

export default ProjectApp;
