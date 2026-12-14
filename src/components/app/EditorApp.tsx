// src/components/app/EditorApp.tsx
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Awareness } from 'y-protocols/awareness';

import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { ChatProvider } from '../../contexts/ChatContext';
import { CollabProvider } from '../../contexts/CollabContext';
import { FileSyncProvider } from '../../contexts/FileSyncContext';
import { FileTreeProvider } from '../../contexts/FileTreeContext';
import { LaTeXProvider } from '../../contexts/LaTeXContext';
import { TypstProvider } from '../../contexts/TypstContext';
import { ExternalTypesetterProvider } from '../../contexts/ExternalTypesetterContext';
import { SourceMapProvider } from '../../contexts/SourceMapContext';
import { ContentFormatterProvider } from '../../contexts/ContentFormatterContext';
import { useAuth } from '../../hooks/useAuth';
import { useWheelScroll } from '../../hooks/useWheelScroll';
import { useLaTeX } from '../../hooks/useLaTeX';
import { useTypst } from '../../hooks/useTypst';
import { useCollab } from '../../hooks/useCollab';
import { useGlobalKeyboard } from '../../hooks/useGlobalKeyboard';
import { FOCUS_MODE_KEYS, useFocusMode } from '../../hooks/useFocusMode';
import { useDiskBackup } from '../../hooks/useDiskBackup';
import { useOffline } from '../../hooks/useOffline';
import { useSettings } from '../../hooks/useSettings';
import { useAccessRequests } from '../../hooks/useAccessRequests';
import { accountSyncService } from '../../services/AccountSyncService';
import { usePeerFileSync } from '../../hooks/usePeerFileSync';
import { useBrowserCompilerMigration } from '../../hooks/useBrowserCompilerMigration';
import { collaboratorJumpService } from '../../services/CollaboratorJumpService';
import { fileStoreService } from '../../services/FileStoreService';
import { typesetterRegistryService } from '../../services/TypesetterRegistryService';
import { popoutViewerService } from '../../services/PopoutViewerService';
import type { DocumentList } from '../../types/documents';
import type { YjsDocUrl } from '../../types/yjs';
import type { TypstOutputFormat } from '../../types/typst';
import type { LaTeXEngine } from '../../types/latex';
import type { ProjectType, ProjectGroup } from '../../types/projects';
import BackupModal from '../backup/BackupModal';
import BackupStatusIndicator from '../backup/BackupStatusIndicator';
import ChatPanel from '../chat/ChatPanel';
import CollabStatusIndicator from '../collab/CollabStatusIndicator';
import CollaboratorAvatars from '../common/CollaboratorAvatars';
import GitCloneButton from '../history/GitCloneButton';
import GitHubSyncButton from '../history/GitHubSyncButton';
import {
	EditIcon,
	ExpandIcon,
	MinimizeIcon,
	ProjectsIcon,
} from '../common/Icons';
import Modal from '../common/Modal';
import OfflineBanner from '../common/OfflineBanner';
import TypesetterInfo from '../common/TypesetterInfo';
import FolderCopyIndicator from '../workspace/FolderCopyIndicator';
import WorkspaceStatusIndicator from '../workspace/WorkspaceStatusIndicator';
import CommandPalette from '../editor/CommandPalette';
import { editorCommands, fileCommands } from '../editor/editorCommands';
import FileDocumentController from '../editor/FileDocumentController';
import LaTeXCompileButton from '../output/LaTeXCompileButton';
import LaTeXExportButton from '../output/LaTeXExportButton';
import TypstCompileButton from '../output/TypstCompileButton';
import TypstExportButton from '../output/TypstExportButton';
import ExternalCompileButton from '../output/ExternalCompileButton';
import ExternalExportButton from '../output/ExternalExportButton';
import ExportAccountModal from '../profile/ExportAccountModal';
import DeleteAccountModal from '../profile/DeleteAccountModal';
import ProfileSettingsModal, {
	OPEN_PROFILE_EVENT,
	type ProfileSettingsTab,
} from '../profile/ProfileSettingsModal';
import UserDropdown from '../profile/UserDropdown';
import ProjectForm from '../project/ProjectForm';
import ShareProjectButton from '../project/ShareProjectButton';
import ShareProjectModal from '../project/ShareProjectModal';
import SettingsButton from '../settings/SettingsButton';
import KeyboardShortcutsModal from '../common/KeyboardShortcutsModal';
import PrivacyModal from '../common/PrivacyModal';
import GuestUpgradeBanner from '../auth/GuestUpgradeBanner';
import GuestUpgradeModal from '../auth/GuestUpgradeModal';
import { isValidYjsUrl, pushHash } from '../../utils/urlUtils';
import { clickWhenReady } from '../../utils/editorNavigator';
import { choosesBrowserCompiler } from '../../utils/browserCompilerMigration';
import { TEXLIVE_TYPESETTER_ID } from '../../utils/texliveTypesetter';
import { compilerWhileOffline } from '../../utils/offlineCompiler';
import FooterLinks from '../common/FooterLinks';
import GuideButton from '../common/GuideButton';
import ServiceStatusBanner from '../common/ServiceStatusBanner';
import QuotaBanner from '../common/QuotaBanner';
import UpdateBanner from '../common/UpdateBanner';
import { OPEN_SHARE_DIALOG_EVENT } from '../collab/CollaboratorsPanel';

const moduleLog = createNamedLogger('EditorApp');

interface EditorAppProps {
	docUrl: YjsDocUrl;
	currentProjectId?: string | null;
	onBackToProjects: () => void;
	onLogout: () => void;
	targetDocId?: string | null;
	targetFilePath?: string | null;
}

// Whether Feuillet's TeX Live server is offered for LaTeX projects.
const texliveOffered = () =>
	typesetterRegistryService.get(TEXLIVE_TYPESETTER_ID) !== undefined;

// The document a collaborator has open, from the project's presence
// (PeerDocumentTrackingService publishes it as `openDocs`).
const openDocumentOf = (
	awareness: Awareness,
	clientId: number,
): string | undefined => {
	const openDocs = awareness.getStates().get(clientId)?.openDocs;
	return Array.isArray(openDocs) && typeof openDocs[0] === 'string'
		? openDocs[0]
		: undefined;
};

const EditorAppView: React.FC<EditorAppProps> = ({
	docUrl,
	currentProjectId,
	onBackToProjects,
	onLogout,
	targetDocId,
	targetFilePath,
}) => {
	const {
		collabService,
		data: doc,
		changeData: changeDoc,
		isConnected,
		provider,
		readOnly,
		reviewOnly,
	} = useCollab<DocumentList>();
	const hasDoc = !!doc;

	const { user, updateProject, getProjectById, isGuestUser } = useAuth();
	const {
		status,
		activities,
		requestAccess,
		synchronize,
		importChanges,
		disconnect,
		clearActivity,
		clearAllActivities,
		changeDirectory,
	} = useDiskBackup();
	const headerRightRef = useWheelScroll<HTMLDivElement>();
	const [showProfileModal, setShowProfileModal] = useState(false);
	const [profileTab, setProfileTab] = useState<ProfileSettingsTab>('account');

	// "Set up the connector", from Ask Claude.
	useEffect(() => {
		const onOpenProfile = (event: Event) => {
			const tab = (event as CustomEvent<{ tab?: ProfileSettingsTab }>).detail
				?.tab;
			setProfileTab(tab ?? 'account');
			setShowProfileModal(true);
		};
		document.addEventListener(OPEN_PROFILE_EVENT, onOpenProfile);
		return () =>
			document.removeEventListener(OPEN_PROFILE_EVENT, onOpenProfile);
	}, []);
	const [showAccountExportModal, setShowAccountExportModal] = useState(false);
	const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] =
		useState(false);
	const [showAutoBackupModal, setShowAutoBackupModal] = useState(false);
	const [showShareModal, setShowShareModal] = useState(false);
	// The collaborators' panel opens the same sharing dialog.
	useEffect(() => {
		const open = () => setShowShareModal(true);
		document.addEventListener(OPEN_SHARE_DIALOG_EVENT, open);
		return () => document.removeEventListener(OPEN_SHARE_DIALOG_EVENT, open);
	}, []);
	const [showGuestUpgradeModal, setShowGuestUpgradeModal] = useState(false);
	const [isEditingMetadata, setIsEditingMetadata] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [localDocId, setLocalDocId] = useState<string>('');
	const externalAutoCompiledRef = useRef<string | null>(null);
	const [linkedFileInfo, setLinkedFileInfo] = useState<{
		fileName?: string;
		filePath?: string;
		fileId?: string;
	} | null>(null);
	const lastSyncedMetadata = useRef({
		name: '',
		description: '',
		type: 'latex' as ProjectType,
		group: undefined as ProjectGroup | undefined,
		compilerId: undefined as string | undefined,
		mainFile: undefined as string | undefined,
		latexEngine: undefined as LaTeXEngine | undefined,
		typstEngine: undefined as string | undefined,
		typstOutputFormat: undefined as TypstOutputFormat | undefined,
	});
	const { isCompiling, triggerAutoCompile } = useLaTeX();
	const {
		isCompiling: isTypstCompiling,
		triggerAutoCompile: triggerTypstAutoCompile,
	} = useTypst();
	const { isOfflineMode, hideOfflineBanner } = useOffline();
	const { getSetting } = useSettings();

	useEffect(() => {
		if (!provider?.awareness || !user) return;
		const projectId = docUrl.startsWith('yjs:') ? docUrl.slice(4) : docUrl;
		collabService.setUserInfo(projectId, 'yjs_metadata', user);
	}, [collabService, docUrl, provider?.awareness, user]);

	const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState(false);
	const [showPrivacy, setShowPrivacy] = useState(false);

	const shareUrl = `${window.location.origin}${window.location.pathname}#${docUrl}`;
	// Access requests, as on Overleaf: counted on the Share button for the
	// owner; asked for, and their answer, for whoever reads or reviews.
	const accessRequests = useAccessRequests(
		docUrl.startsWith('yjs:') ? docUrl.slice(4) : '',
		docUrl.startsWith('yjs:') &&
			!!user &&
			!isGuestUser(user) &&
			getSetting('collab-provider-type')?.value === 'websocket',
	);
	const selectedDocument = doc?.documents?.find((d) => d.id === localDocId);
	const projectName = doc?.projectMetadata?.name || 'Untitled Project';
	const projectDescription = doc?.projectMetadata?.description || '';

	const projectType = doc?.projectMetadata?.type || 'latex';
	const projectTypeKnown = doc?.projectMetadata?.type !== undefined;
	const projectCompilerId = doc?.projectMetadata?.compilerId;
	const activeTypesetterProvider = typesetterRegistryService.resolve(
		projectType,
		projectCompilerId,
	);
	// Offline, a TeX Live project compiles in the browser (offlineCompiler.ts).
	const compileProvider = compilerWhileOffline(
		activeTypesetterProvider,
		isOfflineMode,
	);
	const compilesOffline = compileProvider !== activeTypesetterProvider;
	const externalAutoCompileOnOpen =
		(getSetting('external-typesetter-auto-compile-on-open')
			?.value as boolean) ?? true;
	const { filesReceived } = usePeerFileSync();

	useGlobalKeyboard();
	const [focusMode, setFocusMode] = useFocusMode();
	const [showCommandPalette, setShowCommandPalette] = useState(false);
	const keymapMode = getSetting('editor-keymap-mode')?.value;

	// Ctrl/Cmd+P opens the command palette, as on Overleaf, Ctrl/Cmd+Shift+P
	// too. In the editor, Vim's and Emacs's Ctrl+P (the line above) stays
	// theirs: Ctrl+Shift+P there.
	useEffect(() => {
		const open = (event: KeyboardEvent) => {
			if (event.code !== 'KeyP' || event.altKey) return;
			if (!event.ctrlKey && !event.metaKey) return;
			const inEditor = !!(
				document.activeElement as HTMLElement | null
			)?.closest('.cm-editor');
			if (
				!event.shiftKey &&
				event.ctrlKey &&
				!event.metaKey &&
				inEditor &&
				(keymapMode === 'vim' || keymapMode === 'emacs')
			) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			setShowCommandPalette((open) => !open);
		};
		window.addEventListener('keydown', open, true);
		return () => window.removeEventListener('keydown', open, true);
	}, [keymapMode]);

	const paletteCommands = () =>
		editorCommands({
			focusMode,
			setFocusMode,
			openShare: () => setShowShareModal(true),
			openShortcuts: () => setShowKeyboardShortcuts(true),
			backToProjects: onBackToProjects,
			readOnly: readOnly || reviewOnly,
			online: !isOfflineMode && docUrl.startsWith('yjs:'),
			isGuest: isGuestUser(user),
			markdownExport:
				activeTypesetterProvider?.id === TEXLIVE_TYPESETTER_ID &&
				!isGuestUser(user),
		});
	// Projects from before TeX Live move to it, as on Overleaf.
	useBrowserCompilerMigration();

	const updateContent = (docId: string, content: string) => {
		changeDoc((d) => {
			if (d.documents) {
				const docIndex = d.documents.findIndex((doc) => doc.id === docId);
				if (docIndex !== -1) {
					d.documents[docIndex].content = content;
				}
			}
		});
	};
	const handleAccountDeleted = async () => {
		setIsDeleteAccountModalOpen(false);
		await onLogout();
	};

	const handleGuestUpgradeSuccess = () => {
		setShowGuestUpgradeModal(false);
	};

	const handleCreateDocument = () => {
		changeDoc((d) => {
			if (!d.documents) {
				d.documents = [];
			}
			const newDocId = Math.random().toString(36).substring(2, 15);
			const newDocName = `Document ${d.documents.length + 1}`;
			d.documents.push({
				id: newDocId,
				name: newDocName,
				content: '',
				createdAt: Date.now(),
			});
			d.currentDocId = newDocId;
		});
		if (doc?.documents) {
			setLocalDocId(doc.documents[doc.documents.length - 1].id);
		}
	};

	const handleSelectDocument = useCallback((docId: string) => {
		setLocalDocId(docId);
	}, []);

	const handleUpdateContent = (content: string) => {
		updateContent(localDocId, content);
	};

	const handleRenameDocument = (docId: string, newName: string) => {
		changeDoc((d) => {
			if (d.documents) {
				const docIndex = d.documents.findIndex((doc) => doc.id === docId);
				if (docIndex !== -1) {
					d.documents[docIndex].name = newName;
				}
			}
		});
	};

	const persistProjectMetadata = useCallback(
		async (metadata: {
			name?: string;
			description?: string;
			type?: ProjectType;
			group?: ProjectGroup;
			compilerId?: string;
			mainFile?: string;
			latexEngine?: LaTeXEngine;
			typstEngine?: string;
			typstOutputFormat?: TypstOutputFormat;
		}) => {
			const projectId = sessionStorage.getItem('currentProjectId');
			const name = metadata.name;

			if (
				!name ||
				name === 'Untitled Project' ||
				name === 'Shared Project' ||
				!projectId
			) {
				return;
			}

			const next = {
				name,
				description: metadata.description || '',
				type: metadata.type || ('latex' as ProjectType),
				group: metadata.group,
				compilerId: metadata.compilerId,
				mainFile: metadata.mainFile,
				latexEngine: metadata.latexEngine,
				typstEngine: metadata.typstEngine,
				typstOutputFormat: metadata.typstOutputFormat,
			};
			const previous = lastSyncedMetadata.current;

			if (
				previous.name === next.name &&
				previous.description === next.description &&
				previous.type === next.type &&
				previous.group === next.group &&
				previous.compilerId === next.compilerId &&
				previous.mainFile === next.mainFile &&
				previous.latexEngine === next.latexEngine &&
				previous.typstEngine === next.typstEngine &&
				previous.typstOutputFormat === next.typstOutputFormat
			) {
				return;
			}

			try {
				const project = await getProjectById(projectId);
				if (project) {
					lastSyncedMetadata.current = next;
					await updateProject({
						...project,
						name: next.name,
						description: next.description,
						type: next.type,
						group: next.group ?? project.group,
						compilerId: next.compilerId,
					});
					document.dispatchEvent(new CustomEvent('project-metadata-updated'));
				}
			} catch (error) {
				moduleLog.error('Failed to sync project metadata:', error);
			}
		},
		[getProjectById, updateProject],
	);

	const handleUpdateProjectMetadata = async (projectData: {
		name: string;
		description: string;
		type?: ProjectType;
		group?: ProjectGroup;
		compilerId?: string;
	}) => {
		setIsSubmitting(true);
		const browserCompilerChosen = choosesBrowserCompiler(
			projectData.compilerId,
			texliveOffered(),
		);
		changeDoc((d) => {
			if (!d.projectMetadata) {
				d.projectMetadata = {
					name: projectData.name,
					description: projectData.description,
					type: projectData.type || 'latex',
					group: projectData.group,
					compilerId: projectData.compilerId,
					...(browserCompilerChosen ? { browserCompilerChosen } : {}),
				};
			} else {
				d.projectMetadata.name = projectData.name;
				d.projectMetadata.description = projectData.description;
				d.projectMetadata.type = projectData.type || 'latex';
				d.projectMetadata.group = projectData.group;
				d.projectMetadata.compilerId = projectData.compilerId;
				if (browserCompilerChosen) {
					d.projectMetadata.browserCompilerChosen = true;
				} else {
					delete d.projectMetadata.browserCompilerChosen;
				}
			}
		});
		await persistProjectMetadata({
			...doc?.projectMetadata,
			...projectData,
		});
		setIsSubmitting(false);
		setIsEditingMetadata(false);
	};

	const handleNavigateToLinkedFile = () => {
		if (linkedFileInfo?.filePath) {
			document.dispatchEvent(
				new CustomEvent('navigate-to-linked-file', {
					detail: {
						filePath: linkedFileInfo.filePath,
						fileId: linkedFileInfo.fileId,
					},
				}),
			);
		}
	};

	const handleExpandLatexOutput = () => {
		if (!popoutViewerService.isWindowOpen()) {
			document.dispatchEvent(new CustomEvent('expand-latex-output'));
		}
	};

	const handleExpandTypstOutput = () => {
		if (!popoutViewerService.isWindowOpen()) {
			document.dispatchEvent(new CustomEvent('expand-typst-output'));
		}
	};

	const handleExpandExternalOutput = () => {
		if (!popoutViewerService.isWindowOpen()) {
			document.dispatchEvent(new CustomEvent('expand-external-output'));
		}
	};

	useEffect(() => {
		const handleCompile = () => {
			if (isCompiling || isTypstCompiling) return;

			const buttonSelectors =
				projectType === 'typst'
					? [
							'.header-typst-compile-button .compile-button',
							'.header-compile-button .compile-button',
						]
					: [
							'.header-compile-button .compile-button',
							'.header-typst-compile-button .compile-button',
						];

			clickWhenReady(buttonSelectors);
		};

		const handleCompileClean = () => {
			if (isCompiling || isTypstCompiling) return;

			const containerSelectors =
				projectType === 'typst'
					? ['.header-typst-compile-button', '.header-compile-button']
					: ['.header-compile-button', '.header-typst-compile-button'];

			for (const selector of containerSelectors) {
				const container = document.querySelector(selector) as any;
				if (container && container.clearAndCompile) {
					container.clearAndCompile();
					return;
				}
			}
		};

		const handleStopCompilation = () => {
			if (isCompiling) {
				const latexCompileButton = document.querySelector(
					'.header-compile-button .compile-button',
				) as HTMLButtonElement;
				if (latexCompileButton) {
					latexCompileButton.click();
				}
			}

			if (isTypstCompiling) {
				const typstCompileButton = document.querySelector(
					'.header-typst-compile-button .compile-button',
				) as HTMLButtonElement;
				if (typstCompileButton) {
					typstCompileButton.click();
				}
			}
		};

		const handleTypstCompile = () => {
			if (isTypstCompiling) return;

			clickWhenReady(['.header-typst-compile-button .compile-button']);
		};

		document.addEventListener('trigger-compile', handleCompile);
		document.addEventListener('trigger-compile-clean', handleCompileClean);
		document.addEventListener(
			'trigger-stop-compilation',
			handleStopCompilation,
		);
		document.addEventListener('trigger-typst-compile', handleTypstCompile);

		return () => {
			document.removeEventListener('trigger-compile', handleCompile);
			document.removeEventListener('trigger-compile-clean', handleCompileClean);
			document.removeEventListener(
				'trigger-stop-compilation',
				handleStopCompilation,
			);
			document.removeEventListener('trigger-typst-compile', handleTypstCompile);
		};
	}, [isCompiling, isTypstCompiling, projectType]);

	useEffect(() => {
		// Once the project's files have come from the server, so that a new
		// device does not compile a project it does not have yet.
		if (!hasDoc || !compileProvider || !filesReceived) return;

		const timer = setTimeout(() => {
			if (compileProvider.id === 'internal:latex') {
				triggerAutoCompile();
				return;
			}

			if (compileProvider.id === 'internal:typst') {
				triggerTypstAutoCompile();
				return;
			}

			if (compileProvider.source === 'chelys' && externalAutoCompileOnOpen) {
				const key = `${fileStoreService.getCurrentProjectId() ?? ''}:${compileProvider.id}`;
				if (externalAutoCompiledRef.current === key) return;
				externalAutoCompiledRef.current = key;
				document.dispatchEvent(new CustomEvent('trigger-compile'));
			}
		}, 1000);

		return () => clearTimeout(timer);
	}, [
		hasDoc,
		compileProvider,
		filesReceived,
		externalAutoCompileOnOpen,
		triggerAutoCompile,
		triggerTypstAutoCompile,
	]);

	useEffect(() => {
		if (doc) {
			const projectMetadata = sessionStorage.getItem('projectMetadata');
			if (projectMetadata) {
				const parsedMetadata = JSON.parse(projectMetadata);
				// A new project: its compiler was just chosen.
				const browserCompilerChosen = choosesBrowserCompiler(
					parsedMetadata.compilerId,
					texliveOffered(),
				);
				changeDoc((d) => {
					d.projectMetadata = {
						name: parsedMetadata.name || 'Untitled Project',
						description: parsedMetadata.description || '',
						type: parsedMetadata.type || 'latex',
						compilerId: parsedMetadata.compilerId,
						...(browserCompilerChosen ? { browserCompilerChosen } : {}),
						mainFile: parsedMetadata.mainFile,
						latexEngine: parsedMetadata.latexEngine,
						typstEngine: parsedMetadata.typstEngine,
						typstOutputFormat: parsedMetadata.typstOutputFormat,
					};
					sessionStorage.removeItem('projectMetadata');
				});
			}
		}
	}, [doc, changeDoc]);

	/* biome-ignore lint/correctness/useExhaustiveDependencies: currentProjectId changes once the project of a link just opened exists; its metadata may have arrived before it, and only then can it be kept. */
	useEffect(() => {
		if (doc?.projectMetadata) {
			persistProjectMetadata(doc.projectMetadata);
		}
	}, [doc?.projectMetadata, persistProjectMetadata, currentProjectId]);

	useEffect(() => {
		if (targetDocId) return;
		if (targetFilePath) return;
		if (doc?.currentDocId === undefined) return;

		setLocalDocId(doc.currentDocId);
	}, [doc?.currentDocId, targetDocId, targetFilePath]);

	useEffect(() => {
		if (!doc?.documents) return;
		if (!targetDocId) return;

		const targetDoc = doc.documents.find((d) => d.id === targetDocId);
		if (targetDoc) {
			handleSelectDocument(targetDocId);
		}
	}, [doc, targetDocId, handleSelectDocument]);

	useEffect(() => {
		const checkLinkedFile = async () => {
			if (localDocId && doc?.documents) {
				try {
					const allFiles = await fileStoreService.getAllFiles(
						false,
						false,
						false,
					);
					const linkedFile = allFiles.find(
						(file) => file.documentId === localDocId,
					);

					if (linkedFile) {
						setLinkedFileInfo({
							fileName: linkedFile.name,
							filePath: linkedFile.path,
							fileId: linkedFile.id,
						});
					} else {
						setLinkedFileInfo(null);
					}
				} catch (error) {
					moduleLog.error('Error checking for linked file:', error);
					setLinkedFileInfo(null);
				}
			} else {
				setLinkedFileInfo(null);
			}
		};

		checkLinkedFile();
	}, [localDocId, doc?.documents]);

	// Called, not rendered as a component of its own: a component made anew
	// on each render would remount the buttons, closing their menus, at each
	// change to the project's data.
	const renderCompileButtons = () => {
		if (!projectTypeKnown) return null;

		const latexButtons = [
			<LaTeXCompileButton
				key='latex'
				dropdownKey={'latex-header-dropdown'}
				className='header-compile-button'
				selectedDocId={localDocId}
				documents={doc?.documents}
				onNavigateToLinkedFile={handleNavigateToLinkedFile}
				onExpandLatexOutput={handleExpandLatexOutput}
				linkedFileInfo={linkedFileInfo}
				shouldNavigateOnCompile={true}
				useSharedSettings={true}
			/>,

			<LaTeXExportButton
				key='latex-export'
				className='output-export-button'
				selectedDocId={localDocId}
				documents={doc?.documents}
				linkedFileInfo={linkedFileInfo}
				useSharedSettings={true}
			/>,
		];

		const typstButtons = [
			<TypstCompileButton
				key='typst'
				dropdownKey={'typst-header-dropdown'}
				className='header-typst-compile-button'
				selectedDocId={localDocId}
				documents={doc?.documents}
				onNavigateToLinkedFile={handleNavigateToLinkedFile}
				onExpandTypstOutput={handleExpandTypstOutput}
				linkedFileInfo={linkedFileInfo}
				shouldNavigateOnCompile={true}
				useSharedSettings={true}
			/>,

			<TypstExportButton
				key='typst-export'
				className='output-export-button'
				selectedDocId={localDocId}
				documents={doc?.documents}
				linkedFileInfo={linkedFileInfo}
				useSharedSettings={true}
			/>,
		];

		if (compileProvider?.source === 'chelys') {
			return (
				<>
					<ExternalCompileButton
						provider={compileProvider}
						className='header-compile-button'
						selectedDocId={localDocId}
						onNavigateToLinkedFile={handleNavigateToLinkedFile}
						onExpandExternalOutput={handleExpandExternalOutput}
						linkedFileInfo={linkedFileInfo}
						shouldNavigateOnCompile={true}
						useSharedSettings={true}
					/>
					<ExternalExportButton
						provider={compileProvider}
						className='output-export-button'
						linkedFileInfo={linkedFileInfo}
					/>
				</>
			);
		}

		if (projectType === 'typst') {
			return (
				<>
					{typstButtons[0]}
					{typstButtons[1]}
				</>
			);
		}

		if (projectType === 'latex') {
			return (
				<>
					{latexButtons[0]}
					{latexButtons[1]}
				</>
			);
		}

		return null;
	};

	if (!isConnected && !doc) {
		return (
			<div className='app-container'>
				<div className='ui-loading-state' data-fill='true'>
					<div className='loading-spinner' />
					<p>{t('Connecting to project...')}</p>
				</div>
			</div>
		);
	}

	return (
		<div
			className='app-container'
			data-focus-mode={focusMode ? 'true' : undefined}
		>
			{isOfflineMode && !hideOfflineBanner && <OfflineBanner />}
			<ServiceStatusBanner />
			<QuotaBanner />
			<UpdateBanner />
			{isGuestUser(user) && (
				<GuestUpgradeBanner
					onOpenUpgradeModal={() => setShowGuestUpgradeModal(true)}
				/>
			)}
			<header data-role='editor'>
				<div className='header-left ui-actions'>
					<button type='button' className='button' onClick={onBackToProjects}>
						<ProjectsIcon />
						{t('Projects')}
					</button>
				</div>
				<div className='header-center'>
					<div
						className='project-title-container'
						onClick={() => !readOnly && setIsEditingMetadata(true)}
					>
						<div className='project-title-header'>
							<h3 className='project-title'>{projectName}</h3>
							{reviewOnly ? (
								<span
									className='ui-badge'
									data-variant='label'
									title={t(
										'Opened through a review link: you can comment and suggest changes, which editors accept or reject.',
									)}
								>
									{t('Review')}
								</span>
							) : readOnly ? (
								<span
									className='ui-badge'
									data-variant='label'
									title={t(
										'Opened through a read-only link: you can read and compile this project, but not change it.',
									)}
								>
									{t('Read-only')}
								</span>
							) : (
								<button
									type='button'
									className='ui-icon-button'
									data-variant='subtle'
									data-size='sm'
									title={t('Edit Project Details')}
									onClick={(e) => {
										e.stopPropagation();
										setIsEditingMetadata(true);
									}}
								>
									<EditIcon />
								</button>
							)}
							{(readOnly || reviewOnly) &&
								(accessRequests.granted ? (
									accessRequests.granted.edit ? (
										<a
											className='button primary'
											data-size='sm'
											data-action='open-granted'
											href={`#yjs:${accessRequests.granted.edit}`}
											onClick={(event) => {
												event.preventDefault();
												event.stopPropagation();
												const edit = accessRequests.granted?.edit;
												if (edit) void accountSyncService.openGranted(edit);
											}}
										>
											{t('Open it for editing')}
										</a>
									) : (
										<span className='ui-meta' data-role='access-granted'>
											{t(
												'Your request was granted: open the project again from the project list.',
											)}
										</span>
									)
								) : accessRequests.requested ? (
									<span
										className='ui-badge'
										data-variant='label'
										data-role='access-requested'
										title={t('Waiting for the owner to decide')}
									>
										{t('Access asked')}
									</span>
								) : (
									!isGuestUser(user) && (
										<button
											type='button'
											className='button secondary'
											data-size='sm'
											data-action='request-access'
											onClick={(event) => {
												event.stopPropagation();
												setShowShareModal(true);
											}}
										>
											{t('Ask for access')}
										</button>
									)
								))}
							{provider?.awareness && (
								<div
									className='project-awareness'
									onClick={(event) => event.stopPropagation()}
								>
									<CollaboratorAvatars
										awareness={provider.awareness}
										excludeLocal
										maxVisible={2}
										canSelect={(collab) =>
											!!openDocumentOf(provider.awareness, collab.clientId)
										}
										onSelect={(collab) =>
											collaboratorJumpService.request({
												userId: collab.user.id,
												username: collab.user.username,
												documentId: openDocumentOf(
													provider.awareness,
													collab.clientId,
												),
											})
										}
									/>
								</div>
							)}
						</div>
					</div>
					{projectDescription && (
						<div className='project-description'>
							<p>{projectDescription}</p>
						</div>
					)}
				</div>
				<div className='header-right scroll-x ui-actions' ref={headerRightRef}>
					{renderCompileButtons()}

					<button
						type='button'
						className='button'
						data-action='focus-mode'
						aria-pressed={focusMode}
						title={
							focusMode
								? t('Leave focus mode ({keys})', { keys: FOCUS_MODE_KEYS })
								: t('Focus mode ({keys})', { keys: FOCUS_MODE_KEYS })
						}
						onClick={() => setFocusMode(!focusMode)}
					>
						{focusMode ? <MinimizeIcon /> : <ExpandIcon />}
					</button>

					<ShareProjectButton
						className='header-share-button'
						onOpenShareModal={() => setShowShareModal(true)}
						requests={readOnly ? 0 : accessRequests.count}
					/>

					{!isGuestUser(user) && !isOfflineMode && (
						<GitCloneButton
							className='header-git-clone'
							docUrl={docUrl}
							projectName={projectName}
						/>
					)}

					{!isGuestUser(user) && !readOnly && (
						<GitHubSyncButton
							className='header-github-sync'
							projectId={sessionStorage.getItem('currentProjectId')}
							projectName={projectName}
							projectDescription={projectDescription}
							offersGit={!isOfflineMode && docUrl.startsWith('yjs:')}
						/>
					)}

					{!isGuestUser(user) && (
						<BackupStatusIndicator
							className='header-backup-indicator'
							currentProjectId={sessionStorage.getItem('currentProjectId')}
							isInEditor={true}
						/>
					)}
					{!isOfflineMode && (
						<CollabStatusIndicator
							className='header-collab-status'
							docUrl={docUrl}
						/>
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

			{doc?.documents && (
				<FileDocumentController
					documents={doc?.documents || []}
					selectedDocId={localDocId}
					onSelectDocument={handleSelectDocument}
					onCreateDocument={handleCreateDocument}
					onRenameDocument={handleRenameDocument}
					onUpdateContent={handleUpdateContent}
					content={selectedDocument?.content || ''}
					docUrl={docUrl}
					targetDocId={targetDocId}
					targetFilePath={targetFilePath}
				/>
			)}

			<footer>
				<div className='footer-status ui-actions'>
					<div className='project-type-badge ui-badge' data-variant='label'>
						{t('Typesetter: ')}{' '}
						<TypesetterInfo type={projectType} provider={compileProvider} />
						{compilesOffline && (
							<span
								className='ui-status'
								data-tone='warning'
								title={t(
									'Offline, this project compiles in the browser; back online, on TeX Live again.',
								)}
							>
								{t('(offline, in the browser)')}
							</span>
						)}
					</div>

					<WorkspaceStatusIndicator />
					<FolderCopyIndicator
						projectId={docUrl.startsWith('yjs:') ? docUrl.slice(4) : docUrl}
					/>
				</div>

				<FooterLinks
					onShowPrivacy={() => {
						pushHash('privacy-policy');
						setShowPrivacy(true);
					}}
					onShowShortcuts={() => setShowKeyboardShortcuts(true)}
				/>

				<ChatPanel className='footer-chat' />
			</footer>

			<CommandPalette
				isOpen={showCommandPalette}
				onClose={() => setShowCommandPalette(false)}
				commands={paletteCommands}
				files={fileCommands}
			/>

			<KeyboardShortcutsModal
				isOpen={showKeyboardShortcuts}
				onClose={() => setShowKeyboardShortcuts(false)}
			/>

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
				isOpen={isEditingMetadata}
				onClose={() => setIsEditingMetadata(false)}
				title={t('Edit Project Details')}
			>
				<ProjectForm
					project={{
						id: docUrl,
						name: projectName,
						description: projectDescription,
						type: projectType || 'latex',
						compilerId: projectCompilerId,
						docUrl: docUrl,
						createdAt: 0,
						updatedAt: 0,
						ownerId: user?.id || '',
						tags: [],
						isFavorite: false,
					}}
					onSubmit={handleUpdateProjectMetadata}
					onCancel={() => setIsEditingMetadata(false)}
					isSubmitting={isSubmitting}
					simpleMode={true}
				/>
			</Modal>
			<ShareProjectModal
				isOpen={showShareModal}
				onClose={() => setShowShareModal(false)}
				projectName={projectName}
				shareUrl={shareUrl}
				docUrl={docUrl}
			/>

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
			{!isGuestUser(user) && (
				<BackupModal
					isOpen={showAutoBackupModal}
					onClose={() => setShowAutoBackupModal(false)}
					status={status}
					activities={activities}
					onRequestAccess={requestAccess}
					onSynchronize={synchronize}
					onExportToFileSystem={synchronize}
					onImportChanges={importChanges}
					onDisconnect={disconnect}
					onClearActivity={clearActivity}
					onClearAllActivities={clearAllActivities}
					onChangeDirectory={changeDirectory}
					currentProjectId={sessionStorage.getItem('currentProjectId')}
					isInEditor={true}
				/>
			)}
		</div>
	);
};

const EditorApp: React.FC<EditorAppProps> = (props) => {
	if (!isValidYjsUrl(props.docUrl)) {
		return (
			<div className='app-container'>
				<div className='ui-message' data-tone='error'>
					<p>{t('Invalid project URL.')}</p>
					<button
						type='button'
						className='button primary'
						onClick={props.onBackToProjects}
					>
						{t('Back to Projects')}
					</button>
				</div>
			</div>
		);
	}
	return (
		<CollabProvider docUrl={props.docUrl} collectionName='yjs_metadata'>
			<ChatProvider docUrl={props.docUrl}>
				<FileTreeProvider docUrl={props.docUrl}>
					<FileSyncProvider docUrl={props.docUrl}>
						<LaTeXProvider docUrl={props.docUrl}>
							<TypstProvider>
								<ExternalTypesetterProvider docUrl={props.docUrl}>
									<SourceMapProvider>
										<ContentFormatterProvider>
											<EditorAppView {...props} />
										</ContentFormatterProvider>
									</SourceMapProvider>
								</ExternalTypesetterProvider>
							</TypstProvider>
						</LaTeXProvider>
					</FileSyncProvider>
				</FileTreeProvider>
			</ChatProvider>
		</CollabProvider>
	);
};

export default EditorApp;
