// src/components/app/AppRouter.tsx
import type React from 'react';
import {
	lazy,
	useCallback,
	useEffect,
	useRef,
	useState,
	Suspense,
} from 'react';

import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { useAuth } from '../../hooks/useAuth';
import { useDiskFiles } from '../../hooks/useDiskFiles';
import {
	AccountServerError,
	accountSyncService,
} from '../../services/AccountSyncService';
import { collabService } from '../../services/CollabService';
import {
	FileImportError,
	fileImportService,
} from '../../services/FileImportService';
import { fileStoreService } from '../../services/FileStoreService';
import { notificationService } from '../../services/NotificationService';
import { projectLinkService } from '../../services/ProjectLinkService';
import {
	shareTargetService,
	type PendingShare,
} from '../../services/ShareTargetService';
import type { YjsDocUrl } from '../../types/yjs';
import {
	confirmEmailOf,
	inviteOf,
	isValidYjsUrl,
	parseUrlFragments,
	pushHash,
	replaceHash,
	resetPasswordOf,
} from '../../utils/urlUtils';
import {
	batchExtractArchive,
	normalizeProjectArchiveEntries,
} from '../../utils/archiveUtils';
import AuthApp from './AuthApp';
import EditorApp from './EditorApp';
import LoadingScreen from './LoadingScreen';
import ProjectApp from './ProjectApp';
import PrivacyModal from '../common/PrivacyModal';
import ShareTargetModal from '../project/ShareTargetModal';
import OpenLinkModal from '../project/OpenLinkModal';
import { openLinkIdOf } from '../../utils/openLink';
import {
	openLinkRequestOf,
	takeInAppProjectLink,
} from '../../utils/urlProjectLink';
import type { LocalOpenLink } from '../project/OpenLinkModal';
import ToastContainer from '../common/ToastContainer';

const moduleLog = createNamedLogger('AppRouter');

interface UrlProjectParams {
	newProjectName?: string;
	newProjectDescription?: string;
	newProjectType?: string;
	newProjectTags?: string;
	newProjectFiles?: string;
	newProjectGroup?: string;
	compile?: string;
	file?: string;
}

const parseUrlProjectParams = (hashUrl: string): UrlProjectParams | null => {
	try {
		const params: UrlProjectParams = {};
		const parts = hashUrl.split('&');

		for (const part of parts) {
			if (part.startsWith('newProjectName:')) {
				params.newProjectName = decodeURIComponent(part.slice(15));
			} else if (part.startsWith('newProjectDescription:')) {
				params.newProjectDescription = decodeURIComponent(part.slice(22));
			} else if (part.startsWith('newProjectType:')) {
				params.newProjectType = decodeURIComponent(part.slice(15));
			} else if (part.startsWith('newProjectGroup:')) {
				params.newProjectGroup = decodeURIComponent(part.slice(16));
			} else if (part.startsWith('newProjectTags:')) {
				params.newProjectTags = decodeURIComponent(part.slice(15));
			} else if (part.startsWith('newProjectFiles:')) {
				params.newProjectFiles = decodeURIComponent(part.slice(16));
			} else if (part.startsWith('compile:')) {
				params.compile = decodeURIComponent(part.slice(8));
			} else if (part.startsWith('file:')) {
				params.file = decodeURIComponent(part.slice(5));
			}
		}

		return params.newProjectName ? params : null;
	} catch (error) {
		moduleLog.error('Error parsing URL project params:', error);
		return null;
	}
};

const downloadAndExtractZip = async (
	zipUrl: string,
	projectId: string,
): Promise<void> => {
	try {
		// The site's own templates directly; an archive elsewhere through the
		// collaboration server, which may download from any site, as « Add
		// files from a URL » (most sites do not let pages download, CORS).
		const address = new URL(zipUrl, window.location.href);
		let zipBlob: Blob;
		if (address.origin === window.location.origin) {
			const response = await fetch(address);
			if (!response.ok) {
				throw new Error(`Failed to download zip: ${response.statusText}`);
			}
			zipBlob = await response.blob();
		} else {
			zipBlob = new Blob([await fileImportService.fetchUrl(address.href)]);
		}
		const zipFile = new File([zipBlob], 'template.zip', {
			type: 'application/zip',
		});

		await fileStoreService.initialize(`yjs:${projectId}`);

		const { files, directories } = await batchExtractArchive(zipFile, '/');
		const allFiles = normalizeProjectArchiveEntries([...directories, ...files]);

		await fileStoreService.batchStoreFiles(allFiles, {
			showConflictDialog: false,
			preserveTimestamp: false,
		});
	} catch (error) {
		moduleLog.error('Error downloading and extracting zip:', error);
		notificationService.showError(
			error instanceof FileImportError
				? error.message
				: t('The project files could not be imported.'),
		);
	}
};

const AppRouter: React.FC = () => {
	const {
		isAuthenticated,
		isInitializing,
		logout,
		createProject,
		getProjects,
	} = useAuth();

	const [currentView, setCurrentView] = useState<
		'auth' | 'projects' | 'editor'
	>('auth');
	const [docUrl, setDocUrl] = useState<YjsDocUrl | null>(null);
	const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
	const [targetDocId, setTargetDocId] = useState<string | null>(null);
	const [targetFilePath, setTargetFilePath] = useState<string | null>(null);
	const [isCreatingProject, setIsCreatingProject] = useState(false);
	const [showPrivacy, setShowPrivacy] = useState(false);
	const [pendingShare, setPendingShare] = useState<PendingShare | null>(null);
	// « Ouvrir dans Feuillet »: what a link to /docs holds, once signed in.
	const [openLinkId, setOpenLinkId] = useState<string | null>(() =>
		openLinkIdOf(window.location.hash),
	);
	// TeXlyre's project address coming from elsewhere: asked first too.
	const [localOpenLink, setLocalOpenLink] = useState<LocalOpenLink | null>(
		null,
	);
	const { launchedFiles, clearLaunchedFiles } = useDiskFiles(docUrl);

	const [isPdfViewerWindow, setIsPdfViewerWindow] = useState(false);
	const [pdfViewerProjectId, setPdfViewerProjectId] = useState<string | null>(
		null,
	);

	const processedProjectHashRef = useRef<string | null>(null);
	// The link whose project is being looked for or added to the list.
	const checkingDocUrlRef = useRef<string | null>(null);

	const createProjectForDocument = useCallback(
		async (
			docUrl: string,
			name: string,
			description: string,
			type: string,
			group?: string,
		) => {
			try {
				await new Promise((resolve) => setTimeout(resolve, 500));

				const project = await createProject({
					name,
					description,
					type,
					group,
					docUrl,
					tags: [],
					isFavorite: false,
				});

				setCurrentProjectId(project.id);
				sessionStorage.setItem('currentProjectId', project.id);

				return project;
			} catch (error) {
				moduleLog.error('Failed to create project for document:', error);
				throw error;
			}
		},
		[createProject],
	);

	const createProjectFromUrl = useCallback(
		async (params: UrlProjectParams): Promise<string | null> => {
			if (!isAuthenticated || !params.newProjectName) return null;

			setIsCreatingProject(true);

			try {
				const newProject = await createProject({
					name: params.newProjectName,
					description: params.newProjectDescription || '',
					type: params.newProjectType || 'latex',
					group: params.newProjectGroup || undefined,
					tags: params.newProjectTags?.split(',') || [],
					isFavorite: false,
				});

				const projectId = newProject.docUrl.startsWith('yjs:')
					? newProject.docUrl.slice(4)
					: newProject.docUrl;

				if (params.newProjectFiles) {
					await downloadAndExtractZip(params.newProjectFiles, projectId);
				}

				return newProject.docUrl;
			} catch (error) {
				moduleLog.error('Error creating project from URL:', error);
				return null;
			} finally {
				setIsCreatingProject(false);
			}
		},
		[isAuthenticated, createProject],
	);

	const resolveViewFromHash = useCallback(
		(hashUrl: string) => {
			if (hashUrl === 'privacy-policy') {
				setShowPrivacy(true);
				return;
			}
			setShowPrivacy(false);

			if (hashUrl.startsWith('popout-viewer:')) {
				const projectId = hashUrl.replace('popout-viewer:', '');
				setIsPdfViewerWindow(true);
				setPdfViewerProjectId(projectId);
				return;
			}

			if (hashUrl?.includes('yjs:')) {
				const fragments = parseUrlFragments(hashUrl);
				if (fragments.yjsUrl && isValidYjsUrl(fragments.yjsUrl)) {
					setDocUrl(projectLinkService.toLocalUrl(fragments.yjsUrl));
					setTargetDocId(fragments.docId || null);
					setTargetFilePath(fragments.filePath || null);
					if (isAuthenticated && !isInitializing) setCurrentView('editor');
					return;
				}
			}

			if (isValidYjsUrl(hashUrl)) {
				setDocUrl(projectLinkService.toLocalUrl(hashUrl));
				if (isAuthenticated && !isInitializing) setCurrentView('editor');
				return;
			}

			if (isAuthenticated && !isInitializing) {
				setDocUrl(null);
				setTargetDocId(null);
				setTargetFilePath(null);
				setCurrentProjectId(null);
				sessionStorage.removeItem('currentProjectId');
				sessionStorage.removeItem('lastCheckedDocUrl');
				setCurrentView('projects');
			}
		},
		[isAuthenticated, isInitializing],
	);

	useEffect(() => {
		const hashUrl = window.location.hash.substring(1);

		const urlProjectParams = parseUrlProjectParams(hashUrl);
		if (urlProjectParams && isAuthenticated && !isInitializing) {
			if (processedProjectHashRef.current === hashUrl) {
				return;
			}
			processedProjectHashRef.current = hashUrl;

			// Only this tab's own imports create the project at once.
			if (!takeInAppProjectLink(hashUrl)) {
				setLocalOpenLink({
					request: openLinkRequestOf(urlProjectParams),
					name: urlProjectParams.newProjectName,
					projectType:
						urlProjectParams.newProjectType === 'typst' ? 'typst' : 'latex',
				});
				replaceHash('');
				setCurrentView('projects');
				return;
			}

			createProjectFromUrl(urlProjectParams).then((createdDocUrl) => {
				if (createdDocUrl) {
					const hashSuffixes = [
						urlProjectParams.file
							? `file:${encodeURIComponent(urlProjectParams.file)}`
							: null,
						urlProjectParams.compile
							? `compile:${encodeURIComponent(urlProjectParams.compile)}`
							: null,
					].filter((part): part is string => part !== null);
					const finalHash =
						hashSuffixes.length > 0
							? `${createdDocUrl}&${hashSuffixes.join('&')}`
							: createdDocUrl;

					setDocUrl(createdDocUrl);
					setTargetFilePath(urlProjectParams.file || null);
					setCurrentView('editor');
					replaceHash(finalHash);
				} else {
					setCurrentView('projects');
					replaceHash('');
				}
			});
			return;
		}

		resolveViewFromHash(hashUrl);
	}, [
		isAuthenticated,
		isInitializing,
		resolveViewFromHash,
		createProjectFromUrl,
	]);

	// The links of recovery emails. One choosing a new password shows its
	// form, signed in or not; one confirming a recovery address is followed
	// at once, on any device.
	const [resetToken, setResetToken] = useState(() =>
		resetPasswordOf(window.location.hash),
	);
	const confirmedEmailRef = useRef<string | null>(null);
	useEffect(() => {
		const follow = () => {
			const reset = resetPasswordOf(window.location.hash);
			if (reset) setResetToken(reset);
			const token = confirmEmailOf(window.location.hash);
			if (!token || confirmedEmailRef.current === token) return;
			confirmedEmailRef.current = token;
			replaceHash('');
			const operationId = 'confirm-email';
			notificationService.showLoading(
				t('Confirming your email address...'),
				operationId,
			);
			accountSyncService
				.confirmRecoveryEmail(token)
				.then((address) =>
					notificationService.showSuccess(
						t(
							'{address} is confirmed: if you forget your password, Feuillet will send a link there.',
							{ address },
						),
						{ operationId },
					),
				)
				.catch((error) => {
					const code = error instanceof AccountServerError ? error.code : '';
					notificationService.showError(
						code === 'email_taken'
							? t(
									'This address is already the email address of another account.',
								)
							: code === 'expired_token' || code === 'invalid_token'
								? t(
										'This link has expired or was already used. Send a new one from your profile.',
									)
								: t('The email address could not be confirmed.'),
						{ operationId },
					);
				});
		};
		follow();
		window.addEventListener('hashchange', follow);
		return () => window.removeEventListener('hashchange', follow);
	}, []);

	// A personal invitation's link, once signed in: the account joins the
	// project, which opens, as when accepting Overleaf's invitation.
	const acceptedInviteRef = useRef<string | null>(null);
	useEffect(() => {
		const accept = () => {
			const invite = inviteOf(window.location.hash);
			if (!invite || !isAuthenticated || isInitializing) return;
			if (acceptedInviteRef.current === invite) return;
			acceptedInviteRef.current = invite;
			const operationId = 'accept-invite';
			const leave = (message: string) => {
				notificationService.showError(message, { operationId });
				replaceHash('');
				resolveViewFromHash('');
			};
			if (!accountSyncService.isLinked()) {
				leave(
					t(
						'To accept this invitation, sign in to an account on the server, or create one.',
					),
				);
				return;
			}
			notificationService.showLoading(t('Joining the project...'), operationId);
			accountSyncService
				.acceptInvite(invite)
				.then((joined) => {
					notificationService.showSuccess(
						joined.name
							? t('You joined {name}.', { name: joined.name })
							: t('You joined the project.'),
						{ operationId },
					);
					replaceHash(`yjs:${joined.project}`);
					resolveViewFromHash(`yjs:${joined.project}`);
				})
				.catch((error) => {
					const code = error instanceof AccountServerError ? error.code : '';
					leave(
						code === 'unknown_invite'
							? t('This invitation was already used or taken back.')
							: code === 'expired_invite'
								? t('This invitation has expired. Ask for a new one.')
								: code === 'already_owner'
									? t('You own this project.')
									: t('The invitation could not be accepted.'),
					);
				});
		};
		accept();
		// Also when the link is opened in a tab already showing Feuillet.
		window.addEventListener('hashchange', accept);
		return () => window.removeEventListener('hashchange', accept);
	}, [isAuthenticated, isInitializing, resolveViewFromHash]);

	useEffect(() => {
		const handlePopState = () => {
			resolveViewFromHash(window.location.hash.substring(1));
		};
		window.addEventListener('popstate', handlePopState);
		return () => window.removeEventListener('popstate', handlePopState);
	}, [resolveViewFromHash]);

	// The open project's editing link was replaced: the address bar shows the
	// new one, which others can open.
	useEffect(
		() =>
			projectLinkService.addListener((projectId, serverId) => {
				if (docUrl !== `yjs:${projectId}`) return;
				const hash = window.location.hash.substring(1);
				const rest = hash.includes('&') ? hash.slice(hash.indexOf('&')) : '';
				replaceHash(`yjs:${serverId}${rest}`);
			}),
		[docUrl],
	);

	useEffect(() => {
		// A project opened from its link joins the person's list (and their
		// account's). Marked done once it is there: a check cut short, as when
		// signing in opens the editor twice, is made again rather than
		// leaving the project out of the list.
		const checkAndCreateProject = async () => {
			if (isAuthenticated && !isInitializing && docUrl) {
				if (checkingDocUrlRef.current === docUrl) return;
				if (
					sessionStorage.getItem('lastCheckedDocUrl') === docUrl &&
					sessionStorage.getItem('currentProjectId')
				) {
					return;
				}
				checkingDocUrlRef.current = docUrl;

				try {
					const existingProjects = await getProjects();
					const existingProject = existingProjects.find(
						(p) => p.docUrl === docUrl,
					);

					if (existingProject) {
						setCurrentProjectId(existingProject.id);
						sessionStorage.setItem('currentProjectId', existingProject.id);
					} else {
						const metadata = await collabService.getDocumentMetadata(docUrl);

						await createProjectForDocument(
							docUrl,
							metadata
								? metadata.name || 'Untitled Project'
								: 'Shared Document',
							metadata ? metadata.description || '' : 'Shared via URL',
							metadata?.type || 'latex',
						);
					}
					sessionStorage.setItem('lastCheckedDocUrl', docUrl);
				} catch (error) {
					moduleLog.error(
						'Error checking/creating project for shared document:',
						error,
					);
				} finally {
					if (checkingDocUrlRef.current === docUrl) {
						checkingDocUrlRef.current = null;
					}
				}
			}
		};

		checkAndCreateProject();
	}, [
		isAuthenticated,
		isInitializing,
		docUrl,
		getProjects,
		createProjectForDocument,
	]);

	useEffect(() => {
		if (!isAuthenticated || isInitializing) return;

		const checkPendingShare = async () => {
			await shareTargetService.clearStaleShares();
			const share = await shareTargetService.getPendingShare();
			if (share) {
				setPendingShare(share);
			}
		};

		checkPendingShare();
	}, [isAuthenticated, isInitializing]);

	const handleAuthSuccess = () => {
		if (docUrl) {
			setCurrentView('editor');
		} else {
			setCurrentView('projects');
		}
	};

	const handleOpenProject = (
		projectDocUrl: string,
		_projectName?: string,
		_projectDescription?: string,
		projectId?: string,
	) => {
		setTargetDocId(null);
		setTargetFilePath(null);

		let finalUrl = projectDocUrl;
		if (projectDocUrl.includes('&')) {
			const fragments = parseUrlFragments(projectDocUrl);
			const baseDocUrl = fragments.yjsUrl;

			if (!isValidYjsUrl(baseDocUrl)) {
				moduleLog.error('Invalid document URL format:', baseDocUrl);
				return;
			}

			if (projectId) {
				setCurrentProjectId(projectId);
				sessionStorage.setItem('currentProjectId', projectId);
			}

			if (fragments.docId) setTargetDocId(fragments.docId);
			if (fragments.filePath) setTargetFilePath(fragments.filePath);

			setDocUrl(baseDocUrl);
			finalUrl = projectDocUrl;
		} else {
			if (!isValidYjsUrl(projectDocUrl)) {
				moduleLog.error('Invalid document URL format:', projectDocUrl);
				return;
			}

			if (projectId) {
				setCurrentProjectId(projectId);
				sessionStorage.setItem('currentProjectId', projectId);
			}

			setDocUrl(projectDocUrl);
			finalUrl = projectDocUrl;
		}

		// The address bar shows the link others can open the project with.
		pushHash(projectLinkService.toServerUrl(finalUrl));
		setCurrentView('editor');
	};

	const handleLogout = async () => {
		await logout();
		setDocUrl(null);
		setCurrentProjectId(null);
		setTargetDocId(null);
		setTargetFilePath(null);
		sessionStorage.removeItem('currentProjectId');
		sessionStorage.removeItem('lastCheckedDocUrl');
		replaceHash('');
		window.location.reload();
		setCurrentView('auth');
	};

	const handleBackToProjects = () => {
		setCurrentView('projects');
		setDocUrl(null);
		setCurrentProjectId(null);
		setTargetDocId(null);
		setTargetFilePath(null);
		sessionStorage.removeItem('currentProjectId');
		sessionStorage.removeItem('lastCheckedDocUrl');
		replaceHash('');
	};

	const handleClosePrivacy = () => {
		setShowPrivacy(false);
		replaceHash('');
	};

	const handleShareTargetOpen = (openDocUrl: string, projectId: string) => {
		if (pendingShare) {
			shareTargetService.clearPendingShare(pendingShare.id);
			setPendingShare(null);
		}
		clearLaunchedFiles();
		setDocUrl(openDocUrl as YjsDocUrl);
		setCurrentProjectId(projectId);
		sessionStorage.setItem('currentProjectId', projectId);
		pushHash(openDocUrl);
		setCurrentView('editor');
	};

	useEffect(() => {
		const follow = () => {
			const id = openLinkIdOf(window.location.hash);
			if (id) setOpenLinkId(id);
		};
		window.addEventListener('hashchange', follow);
		return () => window.removeEventListener('hashchange', follow);
	}, []);

	const handleOpenLinkClose = () => {
		setOpenLinkId(null);
		setLocalOpenLink(null);
		if (openLinkIdOf(window.location.hash)) replaceHash('');
	};

	const handleOpenLinkProject = (openDocUrl: string, projectId: string) => {
		setOpenLinkId(null);
		setLocalOpenLink(null);
		// Going back does not offer to create the project again.
		replaceHash('');
		handleOpenProject(openDocUrl, undefined, undefined, projectId);
	};

	const handleShareTargetClose = () => {
		if (pendingShare) {
			shareTargetService.clearPendingShare(pendingShare.id);
			setPendingShare(null);
		}
		clearLaunchedFiles();
	};

	const incomingFiles = pendingShare?.files ?? launchedFiles;

	if (isInitializing || isCreatingProject) {
		return <LoadingScreen />;
	}

	if (isPdfViewerWindow && pdfViewerProjectId) {
		const PdfViewerWindow = lazy(() => import('../output/PopoutViewerWindow'));
		return (
			<Suspense fallback={<LoadingScreen />}>
				<PdfViewerWindow projectId={pdfViewerProjectId} />
			</Suspense>
		);
	}

	return (
		<>
			{resetToken ? (
				<AuthApp
					onAuthSuccess={handleAuthSuccess}
					resetToken={resetToken}
					onResetClose={() => {
						replaceHash('');
						setResetToken(null);
					}}
				/>
			) : !isAuthenticated ? (
				<AuthApp onAuthSuccess={handleAuthSuccess} />
			) : currentView === 'projects' ? (
				<ProjectApp onOpenProject={handleOpenProject} onLogout={handleLogout} />
			) : currentView === 'editor' && docUrl ? (
				<EditorApp
					docUrl={docUrl}
					currentProjectId={currentProjectId}
					onBackToProjects={handleBackToProjects}
					onLogout={handleLogout}
					targetDocId={targetDocId}
					targetFilePath={targetFilePath}
				/>
			) : (
				<ProjectApp onOpenProject={handleOpenProject} onLogout={handleLogout} />
			)}

			<PrivacyModal isOpen={showPrivacy} onClose={handleClosePrivacy} />

			{/* Once for the whole app, so that a message outlives a change of
			    view, and shows in the project list too. */}
			<ToastContainer />

			{openLinkId && isAuthenticated && !isInitializing && (
				<OpenLinkModal
					key={openLinkId}
					id={openLinkId}
					onClose={handleOpenLinkClose}
					onOpenProject={handleOpenLinkProject}
				/>
			)}
			{!openLinkId && localOpenLink && isAuthenticated && !isInitializing && (
				<OpenLinkModal
					local={localOpenLink}
					onClose={handleOpenLinkClose}
					onOpenProject={handleOpenLinkProject}
				/>
			)}

			<ShareTargetModal
				isOpen={incomingFiles.length > 0 && isAuthenticated && !isInitializing}
				onClose={handleShareTargetClose}
				files={incomingFiles}
				onOpenProject={handleShareTargetOpen}
			/>
		</>
	);
};

export default AppRouter;
