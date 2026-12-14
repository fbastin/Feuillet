// src/components/editor/FileExplorer.tsx
import type React from 'react';
import { type DragEvent, useEffect, useMemo, useRef, useState } from 'react';

import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { useCollab } from '../../hooks/useCollab';
import { useFileTree } from '../../hooks/useFileTree';
import { useImportedFiles } from '../../hooks/useImportedFiles';
import { useProperties } from '../../hooks/useProperties';
import { useWheelScroll } from '../../hooks/useWheelScroll';
import {
	FileOperationCancelledError,
	fileConflictPromptService,
} from '../../services/FileConflictPromptService';
import { fileHandlerService } from '../../services/FileHandlerService';
import { FileImportError } from '../../services/FileImportService';
import {
	fileStoreService,
	type FileStorageChange,
} from '../../services/FileStoreService';
import type { ImportedFileSource } from '../../types/documents';
import type { FileNode, FilePropertiesInfo } from '../../types/files';
import type { ProjectType } from '../../types/projects';
import {
	type FileSortDirection,
	type FileSortField,
	arrayBufferToString,
	filterTemporaryFiles,
	sortFileTree,
	summarizeDirectory,
	validateFileName,
} from '../../utils/fileUtils';
import {
	buildUrlWithFragments,
	parseUrlFragments,
	pushHash,
} from '../../utils/urlUtils';
import { notificationService } from '../../services/NotificationService';
import { workspaceService } from '../../services/WorkspaceService';
import { saveOpenDocuments } from '../../utils/autoCompile';
import { stripAnnotations } from '../../utils/fileCommentUtils';
import {
	createArchiveFromFolder,
	downloadArchiveFile,
	isArchiveFile,
} from '../../utils/archiveUtils';
import {
	chosenFolderTree,
	droppedEntries,
	holdsFolder,
	readDroppedTree,
	type UploadTree,
} from '../../utils/folderUpload';
import {
	CheckIcon,
	CloseIcon,
	ExportIcon,
	FilePlusIcon,
	FolderOpenIcon,
	FolderPlusIcon,
	MoveIcon,
	OptionsIcon,
	RefreshIcon,
	TrashIcon,
	UploadIcon,
} from '../common/Icons';
import Modal from '../common/Modal';
import AddFilesModal, { type AddFilesSource } from './AddFilesModal';
import FileCreationMenu from './FileCreationMenu';
import FileExplorerOptionsMenu from './FileExplorerOptionsMenu';
import FileOperationsModal from './FileOperationsModal';
import FileTreeItem from './FileTreeItem';
import ZipHandlingModal from './ZipHandlingModal';

const moduleLog = createNamedLogger('FileExplorer');

const TEXT_METRICS_SIZE_LIMIT = 2 * 1024 * 1024;

type FileContentMetadata = Pick<FileStorageChange, 'size' | 'lastModified'>;

type FileExplorerWindow = Window & {
	tempZipModalResolve?: () => void;
};

const applyContentMetadata = (
	nodes: FileNode[],
	metadata: Map<string, FileContentMetadata>,
): FileNode[] => {
	let changed = false;
	const next = nodes.map((node) => {
		const update = metadata.get(node.id);
		const children = node.children
			? applyContentMetadata(node.children, metadata)
			: undefined;

		if (!update && children === node.children) return node;
		changed = true;
		return { ...node, ...update, ...(children ? { children } : {}) };
	});
	return changed ? next : nodes;
};

interface FileExplorerProps {
	onFileSelect: (
		fileId: string,
		content: string | ArrayBuffer,
		isBinary?: boolean,
	) => void;
	initialSelectedFile?: string;
	initialExpandedPaths?: string[];
	currentProjectId?: string | null;
	onExportCurrentProject?: (projectId: string) => void;
	projectType?: ProjectType;
	collabProjectId?: string;
	docsWithPeers?: Set<string>;
}

const FileExplorer: React.FC<FileExplorerProps> = ({
	onFileSelect,
	initialSelectedFile,
	initialExpandedPaths,
	currentProjectId,
	onExportCurrentProject,
	projectType = 'latex',
	collabProjectId,
	docsWithPeers,
}) => {
	const {
		fileTree,
		selectedFileId,
		isLoading,
		selectFile,
		uploadFiles,
		uploadFileTree,
		createDirectory,
		deleteFileOrDirectory,
		linkFileToDocument,
		unlinkFileFromDocument,
		getFileContent,
		getFile,
		renameFile,
		extractArchiveFile,
		enableFileSystemDragDrop,
		enableInternalDragDrop,
		refreshFileTree,
		batchDeleteFiles,
		batchMoveFiles,
	} = useFileTree();
	const { readOnly } = useCollab();
	const importedFiles = useImportedFiles({ manage: true });
	const [refreshConfirm, setRefreshConfirm] = useState<FileNode | null>(null);

	const { getProperty, setProperty, registerProperty } = useProperties();
	const propertiesRegistered = useRef(false);
	const [propertiesLoaded, setPropertiesLoaded] = useState(false);
	const [sortField, setSortField] = useState<FileSortField>('name');
	const [sortDirection, setSortDirection] = useState<FileSortDirection>('asc');
	const [contentMetadata, setContentMetadata] = useState<
		Map<string, FileContentMetadata>
	>(new Map());
	const previousFileTreeRef = useRef(fileTree);
	const [showTemporaryFiles, setShowTemporaryFiles] = useState(true);
	const [showOptionsMenu, setShowOptionsMenu] = useState(false);
	const optionsButtonRef = useRef<HTMLDivElement>(null);
	const [selectionMode, setSelectionMode] = useState(false);
	const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(
		new Set(),
	);

	const [currentPath, _setCurrentPath] = useState('/');
	const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
		new Set(['/']),
	);
	const dropRef = useRef<HTMLDivElement>(null);
	const headerActionsRef = useWheelScroll<HTMLDivElement>();
	const [isDragging, setIsDragging] = useState(false);
	const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
	const [showDragDropDialog, setShowDragDropDialog] = useState(false);
	const [dragDropFile, setDragDropFile] = useState<FileNode | null>(null);
	const [dragDropTargetPath, setDragDropTargetPath] = useState<string>('');
	const [pendingDragDropOperation, setPendingDragDropOperation] = useState<
		(() => Promise<void>) | null
	>(null);

	const [activeMenu, setActiveMenu] = useState<string | null>(null);
	const menuRefs = useRef<Map<string, HTMLDivElement>>(new Map());

	const [showFileCreationMenu, setShowFileCreationMenu] = useState(false);
	const [addFilesSource, setAddFilesSource] = useState<AddFilesSource | null>(
		null,
	);
	const [addFilesFolder, setAddFilesFolder] = useState('/');
	const [fileCreationTrigger, setFileCreationTrigger] =
		useState<HTMLElement | null>(null);
	const [fileCreationParentPath, setFileCreationParentPath] =
		useState<string>('/');
	const fileCreationButtonRef = useRef<HTMLButtonElement>(null);

	const [nameError, setNameError] = useState<string | null>(null);
	const [renamingFileId, setRenamingFileId] = useState<string | null>(null);
	const [renameValue, setRenameValue] = useState('');
	const [showPropertiesModal, setShowPropertiesModal] = useState(false);
	const [propertiesInfo, setPropertiesInfo] =
		useState<FilePropertiesInfo | null>(null);

	const [showMoveDialog, setShowMoveDialog] = useState(false);
	const [fileToMove, setFileToMove] = useState<FileNode | null>(null);
	const [selectedTargetPath, setSelectedTargetPath] = useState<string>('/');

	const [showZipModal, setShowZipModal] = useState(false);
	const [pendingZipFile, setPendingZipFile] = useState<File | null>(null);
	const [zipTargetPath, setZipTargetPath] = useState<string>('/');

	const [hasProcessedInitialFile, setHasProcessedInitialFile] = useState(false);

	const [creatingNewItem, setCreatingNewItem] = useState<{
		type: 'file' | 'directory';
		parentPath: string;
	} | null>(null);
	const [newItemName, setNewItemName] = useState('');
	const isEditingFileName = !!creatingNewItem || !!renamingFileId;

	useEffect(() => {
		if (propertiesRegistered.current) return;
		propertiesRegistered.current = true;

		registerProperty({
			id: 'file-explorer-sort-field',
			category: 'UI',
			subcategory: 'File Explorer',
			defaultValue: 'name',
		});

		registerProperty({
			id: 'file-explorer-sort-direction',
			category: 'UI',
			subcategory: 'File Explorer',
			defaultValue: 'asc',
		});

		registerProperty({
			id: 'file-explorer-show-temporary',
			category: 'UI',
			subcategory: 'File Explorer',
			defaultValue: true,
		});
	}, [registerProperty]);

	useEffect(() => {
		if (propertiesLoaded) return;

		const storedSortField = getProperty('file-explorer-sort-field');
		const storedSortDirection = getProperty('file-explorer-sort-direction');

		if (storedSortField !== undefined) {
			setSortField(storedSortField as FileSortField);
		}

		if (storedSortDirection !== undefined) {
			setSortDirection(storedSortDirection as FileSortDirection);
		}

		const storedShowTemporary = getProperty('file-explorer-show-temporary');

		if (storedShowTemporary !== undefined) {
			setShowTemporaryFiles(Boolean(storedShowTemporary));
		}

		setPropertiesLoaded(true);
	}, [getProperty, propertiesLoaded]);

	useEffect(() => {
		if (previousFileTreeRef.current === fileTree) return;
		previousFileTreeRef.current = fileTree;
		setContentMetadata(new Map());
	}, [fileTree]);

	useEffect(() => {
		const handleContentChanged = (event: Event) => {
			const { detail } = event as CustomEvent<FileStorageChange>;
			const fileId = detail.fileId;
			if (!fileId) return;
			setContentMetadata((current) => {
				const next = new Map(current);
				next.set(fileId, {
					size: detail.size,
					lastModified: detail.lastModified,
				});
				return next;
			});
		};

		document.addEventListener('file-content-changed', handleContentChanged);
		return () => {
			document.removeEventListener(
				'file-content-changed',
				handleContentChanged,
			);
		};
	}, []);

	const sortedFileTree = useMemo(() => {
		const visible = showTemporaryFiles
			? fileTree
			: filterTemporaryFiles(fileTree);
		const current =
			contentMetadata.size > 0
				? applyContentMetadata(visible, contentMetadata)
				: visible;
		return sortFileTree(current, sortField, sortDirection);
	}, [fileTree, contentMetadata, showTemporaryFiles, sortField, sortDirection]);

	const selectedNodes = useMemo(() => {
		const collect = (nodes: FileNode[]): FileNode[] =>
			nodes.flatMap((node) => [
				...(selectedNodeIds.has(node.id) ? [node] : []),
				...(node.children ? collect(node.children) : []),
			]);
		return collect(sortedFileTree);
	}, [sortedFileTree, selectedNodeIds]);

	useEffect(() => {
		const handleRefreshEvent = () => {
			refreshFileTree();
		};

		document.addEventListener('refresh-file-tree', handleRefreshEvent);

		return () => {
			document.removeEventListener('refresh-file-tree', handleRefreshEvent);
		};
	}, [refreshFileTree]);

	useEffect(() => {
		if (
			initialSelectedFile &&
			initialExpandedPaths &&
			!hasProcessedInitialFile
		) {
			setExpandedFolders((prev) => {
				const next = new Set(prev);
				initialExpandedPaths.forEach((path) => {
					next.add(path);
				});
				return next;
			});

			selectFile(initialSelectedFile);
			setHasProcessedInitialFile(true);
		}
	}, [
		initialSelectedFile,
		initialExpandedPaths,
		hasProcessedInitialFile,
		selectFile,
	]);

	const processFiles = async (files: File[], targetPath: string) => {
		const archiveFiles = files.filter((file) => isArchiveFile(file.name));
		const regularFiles = files.filter((file) => !isArchiveFile(file.name));

		if (regularFiles.length > 0) {
			await uploadFiles(regularFiles, targetPath);
		}

		for (const archiveFile of archiveFiles) {
			await handleZipFile(archiveFile, targetPath);
		}
	};

	// Folders keep their subfolders; an archive dropped beside them is
	// offered for unpacking as on its own.
	const processFileTree = async (tree: UploadTree, targetPath: string) => {
		const archives = tree.files.filter(
			(entry) => !entry.path.includes('/') && isArchiveFile(entry.path),
		);
		await uploadFileTree(
			{
				...tree,
				files: tree.files.filter((entry) => !archives.includes(entry)),
			},
			targetPath,
		);
		if (targetPath !== '/') expandAllParentDirectories(targetPath);
		for (const archive of archives) {
			await handleZipFile(archive.file, targetPath);
		}
	};

	// What a drop brings from the computer. The entries are taken before any
	// wait: the drop's list empties once the event is over.
	const processDrop = (dataTransfer: DataTransfer, targetPath: string) => {
		const entries = droppedEntries(dataTransfer);
		const files = Array.from(dataTransfer.files);
		if (entries && holdsFolder(entries)) {
			return readDroppedTree(entries).then(
				(tree) => processFileTree(tree, targetPath),
				(error) => {
					moduleLog.error('Error reading the dropped folders:', error);
					notificationService.showError(
						t('The folder could not be uploaded: {error}', {
							error: error instanceof Error ? error.message : String(error),
						}),
					);
				},
			);
		}
		return files.length > 0
			? processFiles(files, targetPath)
			: Promise.resolve();
	};

	const handleZipFile = async (
		zipFile: File,
		targetPath: string,
	): Promise<void> => {
		return new Promise<void>((resolve) => {
			setPendingZipFile(zipFile);
			setZipTargetPath(targetPath);
			setShowZipModal(true);

			(window as FileExplorerWindow).tempZipModalResolve = resolve;
		});
	};

	const handleExtractZip = async () => {
		if (pendingZipFile) {
			try {
				await extractArchiveFile(pendingZipFile, zipTargetPath);
			} catch (error) {
				moduleLog.error('Error extracting ZIP:', error);
			}
		}
		handleZipModalClose();
	};

	const handleKeepZip = async () => {
		if (pendingZipFile) {
			try {
				await uploadFiles([pendingZipFile], zipTargetPath);
			} catch (error) {
				moduleLog.error('Error storing archive:', error);
			}
		}
		handleZipModalClose();
	};

	const handleZipModalClose = () => {
		setShowZipModal(false);
		setPendingZipFile(null);

		const modalWindow = window as FileExplorerWindow;
		if (modalWindow.tempZipModalResolve) {
			modalWindow.tempZipModalResolve();
			modalWindow.tempZipModalResolve = undefined;
		}
	};

	const handleFileUpload = async (
		event: React.ChangeEvent<HTMLInputElement>,
	) => {
		const files = event.target.files;
		if (files && files.length > 0) {
			await processFiles(Array.from(files), currentPath);
			event.target.value = '';
		}
	};

	const handleOpenFolder = async () => {
		if (!currentProjectId) return;

		if (workspaceService.getStatus().projectId) {
			document.dispatchEvent(new CustomEvent('show-workspace-modal'));
			return;
		}

		try {
			await workspaceService.connect(currentProjectId);
			await refreshFileTree();
		} catch (error) {
			moduleLog.error('Failed to open folder from disk:', error);
		}
	};

	const handleDisconnectFromDisk = async (fileId: string) => {
		try {
			const file = await getFile(fileId);
			if (!file?.launchHandle) return;

			const confirmation =
				await fileConflictPromptService.confirmDiskDisconnect(file);
			if (confirmation === 'cancel') return;

			delete file.launchHandle;
			await fileStoreService.storeFile(file, { showConflictDialog: false });
			fileHandlerService.unregisterLink(fileId);
			await refreshFileTree();
		} catch (error) {
			if (error instanceof FileOperationCancelledError) return;
			moduleLog.error('Failed to disconnect file from disk:', error);
		}
	};

	const handleExportCurrentProject = () => {
		if (onExportCurrentProject && currentProjectId) {
			onExportCurrentProject(currentProjectId);
		}
	};

	const handleStartCreateDirectory = (parentPath = '/') => {
		setCreatingNewItem({ type: 'directory', parentPath });
		setNewItemName('new_folder');
		setActiveMenu(null);
	};

	const handleStartCreateFile = (
		parentPath = '/',
		triggerElement?: HTMLElement,
	) => {
		const trigger = triggerElement || fileCreationButtonRef.current;
		if (
			showFileCreationMenu &&
			fileCreationParentPath === parentPath &&
			fileCreationTrigger === trigger
		) {
			setShowFileCreationMenu(false);
			return;
		}

		setFileCreationParentPath(parentPath);
		setFileCreationTrigger(trigger);
		setShowFileCreationMenu(true);
		setActiveMenu(null);
	};

	const handleCreateFileWithTemplate = (
		fileName: string,
		_extension: string,
	) => {
		setCreatingNewItem({ type: 'file', parentPath: fileCreationParentPath });
		setNewItemName(fileName);
		setShowFileCreationMenu(false);
	};

	const expandAllParentDirectories = (dirPath: string) => {
		const newExpandedFolders = new Set(expandedFolders);

		const pathSegments = dirPath.split('/').filter((segment) => segment);
		let currentPath = '';

		for (const segment of pathSegments) {
			currentPath =
				currentPath === '' ? `/${segment}` : `${currentPath}/${segment}`;
			newExpandedFolders.add(currentPath);
		}

		newExpandedFolders.add('/');

		setExpandedFolders(newExpandedFolders);
	};

	// Opens a file just added to the project, as Overleaf does.
	const openFileAtPath = async (filePath: string) => {
		const findFileByPath = (
			nodes: FileNode[],
			path: string,
		): FileNode | null => {
			for (const node of nodes) {
				if (node.path === path && node.type === 'file') {
					return node;
				}
				if (node.children) {
					const found = findFileByPath(node.children, path);
					if (found) return found;
				}
			}
			return null;
		};

		const newFile = findFileByPath(await refreshFileTree(), filePath);
		if (!newFile) {
			moduleLog.warn('Could not find newly created file:', filePath);
			return;
		}
		selectFile(newFile.id);
		const content = await getFileContent(newFile.id);
		if (content) {
			onFileSelect(newFile.id, content, newFile.isBinary || false);

			const currentFragment = parseUrlFragments(
				window.location.hash.substring(1),
			);
			const newUrl = buildUrlWithFragments(
				currentFragment.yjsUrl,
				undefined,
				newFile.path,
			);
			pushHash(newUrl);
		}
	};

	const handleAddFrom = (source: AddFilesSource) => {
		setAddFilesFolder(fileCreationParentPath);
		setAddFilesSource(source);
	};

	// An imported file keeps its source, to be refreshed later; an archive
	// is unpacked or kept as uploads are.
	const handleAddImportedFile = async (
		file: File,
		folderPath: string,
		source: ImportedFileSource,
	) => {
		if (isArchiveFile(file.name)) {
			await processFiles([file], folderPath);
			expandAllParentDirectories(folderPath);
			return;
		}
		const [path] = await uploadFiles([file], folderPath);
		if (!path) return;
		await importedFiles.record(path, source, await file.arrayBuffer());
		expandAllParentDirectories(folderPath);
		await openFileAtPath(path);
	};

	// Fetches an imported file again from its source, as Overleaf's Refresh.
	const handleRefreshImported = async (node: FileNode, force = false) => {
		setRefreshConfirm(null);
		const operationId = `refresh-imported-${node.path}`;
		notificationService.showLoading(
			t('Refreshing {name}...', { name: node.name }),
			operationId,
		);
		try {
			const result = await importedFiles.refresh(node.path, { force });
			if (result === 'changed-here') {
				notificationService.dismiss(operationId);
				setRefreshConfirm(node);
				return;
			}
			notificationService.showSuccess(
				result === 'unchanged'
					? t('{name} is already up to date.', { name: node.name })
					: t('{name} was refreshed.', { name: node.name }),
				{ operationId },
			);
		} catch (error) {
			notificationService.showError(
				error instanceof FileImportError
					? error.message
					: t('The file could not be refreshed.'),
				{ operationId },
			);
		}
	};

	const handleConfirmNewItem = async () => {
		if (!creatingNewItem || !newItemName.trim()) return;

		const result = validateFileName(newItemName);
		if (!result.valid) {
			setNameError(result.error!);
			return;
		}
		setNameError(null);

		try {
			if (creatingNewItem.type === 'directory') {
				await createDirectory(newItemName.trim(), creatingNewItem.parentPath);

				const newDirPath =
					creatingNewItem.parentPath === '/'
						? `/${newItemName.trim()}`
						: `${creatingNewItem.parentPath}/${newItemName.trim()}`;

				expandAllParentDirectories(newDirPath);
			} else {
				const file = new File([''], newItemName.trim(), { type: 'text/plain' });
				await uploadFiles([file], creatingNewItem.parentPath);

				expandAllParentDirectories(creatingNewItem.parentPath);

				await openFileAtPath(
					creatingNewItem.parentPath === '/'
						? `/${newItemName.trim()}`
						: `${creatingNewItem.parentPath}/${newItemName.trim()}`,
				);
			}
		} catch (error) {
			moduleLog.error(`Error creating ${creatingNewItem.type}:`, error);
		}

		setCreatingNewItem(null);
		setNewItemName('');
	};

	const handleCancelNewItem = () => {
		setCreatingNewItem(null);
		setNewItemName('');
		setNameError(null);
	};

	const handleNewItemKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === 'Enter') {
			handleConfirmNewItem();
		} else if (e.key === 'Escape') {
			handleCancelNewItem();
		}
	};

	const handleFileSelect = async (node: FileNode) => {
		if (node.type !== 'file') return;

		selectFile(node.id);
		const content = await getFileContent(node.id);
		if (content) {
			onFileSelect(node.id, content, node.isBinary);
		}
	};

	const toggleFolder = (folderId: string) => {
		const newExpandedFolders = new Set(expandedFolders);
		if (newExpandedFolders.has(folderId)) {
			newExpandedFolders.delete(folderId);
		} else {
			newExpandedFolders.add(folderId);
		}
		setExpandedFolders(newExpandedFolders);
	};

	const handleStartRename = (node: FileNode) => {
		setRenamingFileId(node.id);
		setRenameValue(node.name);
		setActiveMenu(null);
	};

	const handleSaveRename = async (node: FileNode) => {
		if (!renamingFileId) return;

		const result = validateFileName(renameValue);
		if (!result.valid) {
			setNameError(result.error!);
			return;
		}
		setNameError(null);
		try {
			const parentPath = node.path.substring(0, node.path.lastIndexOf('/'));
			const newFullPath =
				parentPath === ''
					? `/${renameValue.trim()}`
					: `${parentPath}/${renameValue.trim()}`;

			if (node.path === newFullPath) {
				setRenamingFileId(null);
				setRenameValue('');
				return;
			}

			await renameFile(node.id, newFullPath);
		} catch (error) {
			if (error instanceof Error) {
				if (error.message === 'File operation cancelled by user') {
					// Cancelled: nothing to tell.
				} else if (
					error.message === 'File unlinked. Please try rename again.'
				) {
					return;
				} else {
					moduleLog.error('Error renaming file:', error);
				}
			}
		}
		setRenamingFileId(null);
		setRenameValue('');
	};

	const handleCancelRename = () => {
		setRenamingFileId(null);
		setRenameValue('');
		setNameError(null);
	};

	const handleRenameKeyDown = (e: React.KeyboardEvent, node: FileNode) => {
		if (e.key === 'Enter') {
			handleSaveRename(node);
		} else if (e.key === 'Escape') {
			handleCancelRename();
		}
	};

	const handleMoveFile = (node: FileNode) => {
		setFileToMove(node);
		setSelectedTargetPath('/');
		setShowMoveDialog(true);
		setActiveMenu(null);
	};

	const handleToggleSelectionMode = () => {
		setSelectionMode((previous) => !previous);
		setSelectedNodeIds(new Set());
	};

	const handleToggleSelection = (node: FileNode) => {
		setSelectedNodeIds((previous) => {
			const next = new Set(previous);
			if (next.has(node.id)) {
				next.delete(node.id);
			} else {
				next.add(node.id);
			}
			return next;
		});
	};

	const handleSortFieldChange = (field: FileSortField) => {
		setSortField(field);
		setProperty('file-explorer-sort-field', field);
	};

	const handleSortDirectionChange = (direction: FileSortDirection) => {
		setSortDirection(direction);
		setProperty('file-explorer-sort-direction', direction);
	};

	const handleShowTemporaryFilesChange = (show: boolean) => {
		setShowTemporaryFiles(show);
		setProperty('file-explorer-show-temporary', show);
	};

	const handleMoveSelected = () => {
		setFileToMove(null);
		setSelectedTargetPath('/');
		setShowMoveDialog(true);
	};

	const handleDeleteSelected = async () => {
		await batchDeleteFiles(selectedNodes.map((node) => node.id));
		setSelectedNodeIds(new Set());
	};

	const handleConfirmMove = async () => {
		if (!fileToMove) {
			if (selectedNodes.length === 0) return;

			const nodesToMove = selectedNodes.filter(
				(node) =>
					!selectedNodes.some(
						(other) =>
							other.type === 'directory' &&
							node.path.startsWith(`${other.path}/`),
					),
			);

			try {
				await batchMoveFiles(
					nodesToMove.map((node) => ({
						fileId: node.id,
						targetPath: selectedTargetPath,
						newName: node.name,
					})),
				);
				setShowMoveDialog(false);
				setSelectedNodeIds(new Set());
			} catch (error) {
				moduleLog.error('Error moving files:', error);
			}
			return;
		}

		const newFullPath =
			selectedTargetPath === '/'
				? `/${fileToMove.name}`
				: `${selectedTargetPath}/${fileToMove.name}`;

		if (fileToMove.path === newFullPath) {
			setShowMoveDialog(false);
			setFileToMove(null);
			return;
		}

		try {
			await renameFile(fileToMove.id, newFullPath);
			setShowMoveDialog(false);
			setFileToMove(null);
		} catch (error) {
			moduleLog.error('Error moving file:', error);
		}
	};

	const handleDuplicateFile = async (node: FileNode) => {
		if (node.type === 'file') {
			const content = await getFileContent(node.id);
			if (content) {
				const nameWithoutExt = node.name.replace(/\.[^/.]+$/, '');
				const extension = node.name.includes('.')
					? `.${node.name.split('.').pop()}`
					: '';
				const duplicateName = `${nameWithoutExt}_copy${extension}`;

				const parentPath = node.path.substring(0, node.path.lastIndexOf('/'));

				const file = new File([content], duplicateName, {
					type: node.mimeType || 'text/plain',
				});
				await uploadFiles([file], parentPath || '/');
			}
		}
		setActiveMenu(null);
	};

	const handleCopyPath = (node: FileNode) => {
		const currentFragment = parseUrlFragments(
			window.location.hash.substring(1),
		);
		const newUrl = buildUrlWithFragments(
			currentFragment.yjsUrl,
			undefined,
			node.path,
		);
		const fullUrl = `${window.location.origin}${window.location.pathname}#${newUrl}`;
		navigator.clipboard.writeText(fullUrl);
		setActiveMenu(null);
	};

	// A download gives the text as the editors show it: theirs is saved
	// first (an edit reaches the file store at the next autosave).
	const handleExportFile = async (node: FileNode) => {
		if (node.type === 'file') {
			await saveOpenDocuments();
			const content = await getFileContent(node.id);
			if (content) {
				const cleanedContent = stripAnnotations(content);
				const blob = new Blob([cleanedContent], {
					type: node.mimeType || 'text/plain',
				});
				const url = URL.createObjectURL(blob);
				const a = document.createElement('a');
				a.href = url;
				a.download = node.name;
				document.body.appendChild(a);
				a.click();
				document.body.removeChild(a);
				URL.revokeObjectURL(url);
			}
		}
		setActiveMenu(null);
	};

	const handleExportFolder = async (node: FileNode) => {
		if (node.type === 'directory') {
			try {
				await saveOpenDocuments();
				const zipBlob = await createArchiveFromFolder(
					node,
					getFileContent,
					getFile,
				);
				downloadArchiveFile(zipBlob, node.name);
			} catch (error) {
				moduleLog.error('Error exporting folder:', error);
			}
		}
		setActiveMenu(null);
	};

	const handleShowProperties = async (node: FileNode) => {
		const info: FilePropertiesInfo = {
			name: node.name,
			path: node.path,
			type: node.type,
			isBinary: node.isBinary ?? false,
			documentId: node.documentId,
			createdAt: node.createdAt ?? node.lastModified,
			lastModified: node.lastModified,
		};

		if (node.type === 'directory') {
			info.directorySummary = summarizeDirectory(node);
		} else {
			const file = await getFile(node.id);
			if (file) {
				info.size = file.size;
				info.mimeType = file.mimeType;
				info.createdAt = file.createdAt ?? file.lastModified;
				info.lastModified = file.lastModified;

				if (
					!file.isBinary &&
					file.content !== undefined &&
					(file.size ?? 0) <= TEXT_METRICS_SIZE_LIMIT
				) {
					const text =
						typeof file.content === 'string'
							? file.content
							: arrayBufferToString(file.content);
					info.characterCount = text.length;
					info.lineCount = text.split('\n').length;
				}
			}
		}

		setPropertiesInfo(info);
		setShowPropertiesModal(true);
		setActiveMenu(null);
	};

	const handleUploadToFolder = (folderPath: string) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.multiple = true;
		input.onchange = async (e) => {
			const files = (e.target as HTMLInputElement).files;
			if (files && files.length > 0) {
				await processFiles(Array.from(files), folderPath);
			}
		};
		input.click();
		setActiveMenu(null);
	};

	// A whole folder from the computer, with its subfolders.
	const handleUploadFolderTo = (folderPath: string) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.webkitdirectory = true;
		input.onchange = async () => {
			if (input.files && input.files.length > 0) {
				await processFileTree(chosenFolderTree(input.files), folderPath);
			}
		};
		input.click();
		setActiveMenu(null);
	};

	const handleCreateFileInFolder = (_folderId: string, folderPath: string) => {
		handleStartCreateFile(folderPath);
		expandAllParentDirectories(folderPath);
	};

	const handleCreateSubfolder = (parentPath: string) => {
		handleStartCreateDirectory(parentPath);
		expandAllParentDirectories(parentPath);
	};

	const expandAllSubfolders = (node: FileNode) => {
		const newExpandedFolders = new Set(expandedFolders);

		const addAllChildren = (currentNode: FileNode) => {
			if (currentNode.type === 'directory') {
				newExpandedFolders.add(currentNode.path);
				if (currentNode.children) {
					currentNode.children.forEach(addAllChildren);
				}
			}
		};

		addAllChildren(node);
		setExpandedFolders(newExpandedFolders);
		setActiveMenu(null);
	};

	const collapseAllSubfolders = (node: FileNode) => {
		const newExpandedFolders = new Set(expandedFolders);

		const removeAllChildren = (currentNode: FileNode) => {
			if (currentNode.type === 'directory') {
				newExpandedFolders.delete(currentNode.path);
				if (currentNode.children) {
					currentNode.children.forEach(removeAllChildren);
				}
			}
		};

		if (node.children) {
			node.children.forEach(removeAllChildren);
		}
		setExpandedFolders(newExpandedFolders);
		setActiveMenu(null);
	};

	const handleDragStart = (e: React.DragEvent, node: FileNode) => {
		if (!enableInternalDragDrop) {
			e.preventDefault();
			return;
		}

		setDragOverTarget(null);
		setIsDragging(false);

		e.stopPropagation();
		e.dataTransfer.setData(
			'text/plain',
			JSON.stringify({
				nodeId: node.id,
				nodePath: node.path,
				nodeType: node.type,
			}),
		);
		// Moved in the tree, or dropped on the editor, which refers to it.
		e.dataTransfer.effectAllowed = 'copyMove';
	};

	const handleDropOnDirectory = async (
		e: React.DragEvent,
		targetNode: FileNode,
	) => {
		e.preventDefault();
		e.stopPropagation();

		if (targetNode.type !== 'directory') return;

		const rawDragData = e.dataTransfer.getData('text/plain');
		const isFileDrop = Array.from(e.dataTransfer.items).some(
			(item) => item.kind === 'file',
		);

		if (isFileDrop && enableFileSystemDragDrop) {
			setDragOverTarget(null);
			await processDrop(e.dataTransfer, targetNode.path);
			return;
		}

		if (!enableInternalDragDrop) {
			setDragOverTarget(null);
			return;
		}

		if (!rawDragData || rawDragData.trim() === '') {
			moduleLog.warn(
				'handleDropOnDirectory: No drag data available for internal move',
			);
			setDragOverTarget(null);
			return;
		}

		try {
			const dragData = JSON.parse(rawDragData);
			const { nodeId, nodePath, nodeType } = dragData;

			if (
				nodeType === 'directory' &&
				targetNode.path.startsWith(`${nodePath}/`)
			) {
				setDragOverTarget(null);
				return;
			}
			if (nodePath === targetNode.path) {
				setDragOverTarget(null);
				return;
			}

			const sourceFile = await getFile(nodeId);
			if (!sourceFile) {
				moduleLog.warn(
					'handleDropOnDirectory: Dragged file/directory not found:',
					nodeId,
				);
				setDragOverTarget(null);
				return;
			}

			const newFullPath =
				targetNode.path === '/'
					? `/${sourceFile.name}`
					: `${targetNode.path}/${sourceFile.name}`;

			if (sourceFile.path === newFullPath) {
				setDragOverTarget(null);
				return;
			}

			setDragDropFile(sourceFile);
			setDragDropTargetPath(targetNode.path);
			setShowDragDropDialog(true);
			setPendingDragDropOperation(() => async () => {
				await renameFile(nodeId, newFullPath);
			});
		} catch (error) {
			moduleLog.error('Error during internal drag-drop operation:', error);
		} finally {
			setDragOverTarget(null);
			setIsDragging(false);
		}
	};

	const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
		if (!enableFileSystemDragDrop) return;

		event.preventDefault();
		event.stopPropagation();
		setIsDragging(true);
	};

	const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
		if (!enableFileSystemDragDrop) return;

		event.preventDefault();
		event.stopPropagation();

		if (
			dropRef.current &&
			!dropRef.current.contains(event.relatedTarget as Node)
		) {
			setIsDragging(false);
			setDragOverTarget(null);
		}
	};

	const handleDragOver = (
		event: DragEvent<HTMLDivElement>,
		nodeId?: string,
	) => {
		if (isEditingFileName) return;

		const isFileDrop = Array.from(event.dataTransfer.items).some(
			(item) => item.kind === 'file',
		);
		const isInternalDrop = event.dataTransfer.getData('text/plain');

		if (
			(isFileDrop && !enableFileSystemDragDrop) ||
			(isInternalDrop && !enableInternalDragDrop)
		) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();

		if (nodeId) {
			setDragOverTarget(nodeId);
		} else {
			setDragOverTarget('root');
		}

		event.dataTransfer.dropEffect = isFileDrop ? 'copy' : 'move';
	};

	const handleDropOnRoot = async (e: React.DragEvent) => {
		if (isEditingFileName) return;

		e.preventDefault();
		e.stopPropagation();

		const rawDragData = e.dataTransfer.getData('text/plain');
		const isFileDrop = Array.from(e.dataTransfer.items).some(
			(item) => item.kind === 'file',
		);

		if (isFileDrop && enableFileSystemDragDrop) {
			setDragOverTarget(null);
			setIsDragging(false);
			await processDrop(e.dataTransfer, '/');
			return;
		}

		if (!enableInternalDragDrop) {
			setDragOverTarget(null);
			setIsDragging(false);
			return;
		}

		if (!rawDragData || rawDragData.trim() === '') {
			setDragOverTarget(null);
			setIsDragging(false);
			return;
		}

		try {
			const dragData = JSON.parse(rawDragData);
			const { nodeId, nodePath } = dragData;

			if (nodePath === '/') {
				setDragOverTarget(null);
				setIsDragging(false);
				return;
			}

			const sourceFile = await getFile(nodeId);
			if (!sourceFile) {
				setDragOverTarget(null);
				setIsDragging(false);
				return;
			}

			const newFullPath = `/${sourceFile.name}`;

			if (sourceFile.path === newFullPath) {
				setDragOverTarget(null);
				setIsDragging(false);
				return;
			}

			setDragDropFile(sourceFile);
			setDragDropTargetPath('/');
			setShowDragDropDialog(true);
			setPendingDragDropOperation(() => async () => {
				await renameFile(nodeId, newFullPath);
			});
		} catch (error) {
			moduleLog.error('Error during root drop operation:', error);
		} finally {
			setDragOverTarget(null);
			setIsDragging(false);
		}
	};

	const handleConfirmDragDrop = async () => {
		if (pendingDragDropOperation) {
			try {
				await pendingDragDropOperation();
			} catch (error) {
				moduleLog.error('Error executing drag drop operation:', error);
			}
		}
		setShowDragDropDialog(false);
		setDragDropFile(null);
		setDragDropTargetPath('');
		setPendingDragDropOperation(null);
	};

	const handleCloseDragDropDialog = () => {
		setShowDragDropDialog(false);
		setDragDropFile(null);
		setDragDropTargetPath('');
		setPendingDragDropOperation(null);
	};

	const getDirectoryOptions = (
		currentNode: FileNode | null = null,
	): FileNode[] => {
		const collectDirectories = (nodes: FileNode[]): FileNode[] => {
			let directories: FileNode[] = [];

			for (const node of nodes) {
				if (
					node.type === 'directory' &&
					node.path !== currentNode?.path &&
					!node.path.startsWith(`${currentNode?.path}/`)
				) {
					directories.push(node);
					if (node.children) {
						directories = directories.concat(collectDirectories(node.children));
					}
				}
			}

			return directories;
		};

		return collectDirectories(sortedFileTree);
	};

	if (isLoading) {
		return (
			<div
				className='ui-panel ui-loading-state'
				data-fill='true'
				data-role='explorer'
			>
				{t('Loading files...')}
			</div>
		);
	}

	return (
		<>
			<div
				className={`ui-panel ${!isEditingFileName && isDragging ? 'dragging' : ''} ${!isEditingFileName && dragOverTarget === 'root' ? 'root-drag-over' : ''}`}
				data-role='explorer'
				ref={dropRef}
				onDragEnter={handleDragEnter}
				onDragOver={(e) => handleDragOver(e)}
				onDragLeave={handleDragLeave}
				onDragEnd={() => {
					setDragOverTarget(null);
					setIsDragging(false);
				}}
				onDrop={(e) => handleDropOnRoot(e)}
			>
				<div
					className='ui-panel-header'
					data-role='explorer'
					data-position='top'
				>
					<h3 className='ui-panel-title' data-size='body' data-shrink='true'>
						{t('Files')}
					</h3>
					<div
						className='ui-toolbar-actions scroll-x'
						data-gap='sm'
						data-active-style='filled'
						ref={headerActionsRef}
					>
						{/* Making files first, as on Overleaf: at the sidebar's usual
						    width the last buttons need a scroll. */}
						{!readOnly && (
							<>
								<button
									type='button'
									ref={fileCreationButtonRef}
									className='ui-icon-button'
									data-variant='subtle'
									title={t('New File')}
									onClick={(e) => handleStartCreateFile('/', e.currentTarget)}
								>
									<FilePlusIcon />
								</button>

								<button
									type='button'
									className='ui-icon-button'
									data-variant='subtle'
									title={t('New Folder')}
									onClick={() => handleStartCreateDirectory('/')}
								>
									<FolderPlusIcon />
								</button>
								<button
									type='button'
									className='ui-icon-button'
									data-variant='subtle'
									title={t('Upload Files')}
									onClick={() => document.getElementById('file-input')?.click()}
								>
									<UploadIcon />
								</button>

								<input
									id='file-input'
									type='file'
									multiple
									onChange={handleFileUpload}
									style={{ display: 'none' }}
								/>

								<div className='action-separator'></div>
							</>
						)}

						<button
							type='button'
							className='ui-icon-button'
							data-variant='subtle'
							title={t('Refresh File Tree')}
							onClick={() => refreshFileTree()}
						>
							<RefreshIcon />
						</button>

						<div ref={optionsButtonRef}>
							<button
								type='button'
								className={`ui-icon-button ${showOptionsMenu ? 'active' : ''}`}
								data-variant='subtle'
								title={t('Options')}
								onClick={() => setShowOptionsMenu(!showOptionsMenu)}
							>
								<OptionsIcon />
							</button>
						</div>

						<button
							type='button'
							className={`ui-icon-button ${selectionMode ? 'active' : ''}`}
							data-variant='subtle'
							title={t('Multi-select')}
							onClick={handleToggleSelectionMode}
						>
							<CheckIcon />
						</button>

						<button
							type='button'
							className='ui-icon-button'
							data-variant='subtle'
							title={t('Export Current Project')}
							onClick={handleExportCurrentProject}
							disabled={!currentProjectId}
						>
							<ExportIcon />
						</button>

						{!readOnly && (
							<button
								type='button'
								className='ui-icon-button'
								data-variant='subtle'
								title={t('Open Folder from Disk')}
								onClick={handleOpenFolder}
								disabled={!currentProjectId || !workspaceService.isSupported()}
							>
								<FolderOpenIcon />
							</button>
						)}
					</div>

					<FileExplorerOptionsMenu
						isOpen={showOptionsMenu}
						onClose={() => setShowOptionsMenu(false)}
						triggerElement={optionsButtonRef.current}
						sortField={sortField}
						sortDirection={sortDirection}
						onSortFieldChange={handleSortFieldChange}
						onSortDirectionChange={handleSortDirectionChange}
						showTemporaryFiles={showTemporaryFiles}
						onShowTemporaryFilesChange={handleShowTemporaryFilesChange}
					/>

					<FileCreationMenu
						isOpen={showFileCreationMenu}
						onClose={() => setShowFileCreationMenu(false)}
						onCreate={handleCreateFileWithTemplate}
						onAddFrom={currentProjectId ? handleAddFrom : undefined}
						onUpload={(kind) =>
							kind === 'folder'
								? handleUploadFolderTo(fileCreationParentPath)
								: handleUploadToFolder(fileCreationParentPath)
						}
						triggerElement={fileCreationTrigger}
						projectType={projectType}
						parentPath={fileCreationParentPath}
						mode='dropdown'
					/>

					{currentProjectId && (
						<AddFilesModal
							source={addFilesSource}
							onSourceChange={setAddFilesSource}
							onClose={() => setAddFilesSource(null)}
							currentProjectId={currentProjectId}
							folderPath={addFilesFolder}
							onAdd={handleAddImportedFile}
						/>
					)}
				</div>

				{selectionMode && (
					<div className='ui-panel-controls'>
						<span className='ui-meta'>
							{t('{count} selected', { count: selectedNodeIds.size })}
						</span>
						<div
							className='file-selection-actions ui-toolbar-actions'
							data-gap='sm'
						>
							<button
								type='button'
								className='ui-icon-button'
								data-variant='subtle'
								title={t('Move Selected')}
								disabled={selectedNodeIds.size === 0}
								onClick={handleMoveSelected}
							>
								<MoveIcon />
							</button>
							<button
								type='button'
								className='ui-icon-button'
								data-variant='subtle'
								title={t('Delete Selected')}
								disabled={selectedNodeIds.size === 0}
								onClick={handleDeleteSelected}
							>
								<TrashIcon />
							</button>
							<button
								type='button'
								className='ui-icon-button'
								data-variant='subtle'
								title={t('Exit selection mode')}
								onClick={handleToggleSelectionMode}
							>
								<CloseIcon />
							</button>
						</div>
					</div>
				)}

				<div className='file-tree'>
					{creatingNewItem && creatingNewItem.parentPath === '/' && (
						<div className='file-node creating-new-item' draggable={false}>
							<span className='file-icon'>
								{creatingNewItem.type === 'directory' ? (
									<FolderPlusIcon />
								) : (
									<FilePlusIcon />
								)}
							</span>
							<div className='file-name-input-container'>
								<div className='file-name-input-row ui-field-with-action'>
									<input
										type='text'
										value={newItemName}
										onChange={(e) => {
											setNewItemName(e.target.value);
											if (nameError) setNameError(null);
										}}
										onBlur={handleConfirmNewItem}
										onKeyDown={handleNewItemKeyDown}
										className={`file-name-input ui-field-control ${nameError ? 'invalid' : ''}`}
									/>
									<button
										type='button'
										aria-label={t('Cancel new item')}
										className='ui-field-clear'
										onMouseDown={(e) => {
											e.preventDefault();
											e.stopPropagation();
											handleCancelNewItem();
										}}
										title={t('Cancel new item')}
									>
										<span aria-hidden='true'>×</span>
									</button>
								</div>
								{nameError && (
									<span className='file-name-error'>{nameError}</span>
								)}
							</div>
						</div>
					)}

					{sortedFileTree.length > 0 ? (
						<div className='file-tree-content'>
							{sortedFileTree.map((node) => (
								<FileTreeItem
									key={node.path}
									node={node}
									level={0}
									selectedFileId={selectedFileId}
									expandedFolders={expandedFolders}
									renamingFileId={renamingFileId}
									renameValue={renameValue}
									nameError={nameError}
									activeMenu={activeMenu}
									dragOverTarget={dragOverTarget}
									enableFileSystemDragDrop={
										enableFileSystemDragDrop && !isEditingFileName
									}
									enableInternalDragDrop={
										enableInternalDragDrop && !isEditingFileName
									}
									creatingNewItem={creatingNewItem}
									newItemName={newItemName}
									onFileSelect={handleFileSelect}
									onToggleFolder={toggleFolder}
									onStartRename={handleStartRename}
									onSaveRename={handleSaveRename}
									onCancelRename={handleCancelRename}
									onRenameKeyDown={handleRenameKeyDown}
									onSetRenameValue={setRenameValue}
									onSetNameError={setNameError}
									onSetActiveMenu={setActiveMenu}
									onLinkToDocument={linkFileToDocument}
									onUnlinkFromDocument={unlinkFileFromDocument}
									onDisconnectFromDisk={handleDisconnectFromDisk}
									onMoveFile={handleMoveFile}
									onDuplicateFile={handleDuplicateFile}
									onCopyPath={handleCopyPath}
									onExportFile={handleExportFile}
									onShowProperties={handleShowProperties}
									onExportFolder={handleExportFolder}
									onCreateFileInFolder={handleCreateFileInFolder}
									onCreateSubfolder={handleCreateSubfolder}
									onUploadToFolder={handleUploadToFolder}
									onUploadFolderTo={handleUploadFolderTo}
									onExpandAllSubfolders={expandAllSubfolders}
									onCollapseAllSubfolders={collapseAllSubfolders}
									onDeleteFileOrDirectory={deleteFileOrDirectory}
									onDragStart={handleDragStart}
									onDropOnDirectory={handleDropOnDirectory}
									onSetDragOverTarget={setDragOverTarget}
									onSetNewItemName={setNewItemName}
									onConfirmNewItem={handleConfirmNewItem}
									onCancelNewItem={handleCancelNewItem}
									onNewItemKeyDown={handleNewItemKeyDown}
									menuRefs={menuRefs}
									collabProjectId={collabProjectId}
									docsWithPeers={docsWithPeers}
									importedFiles={importedFiles.files}
									onRefreshImported={
										importedFiles.canEdit ? handleRefreshImported : undefined
									}
									selectionMode={selectionMode}
									selectedNodeIds={selectedNodeIds}
									onToggleSelection={handleToggleSelection}
								/>
							))}

							{dragOverTarget === 'root' && (
								<div
									className='ui-message'
									data-tone='info'
									data-density='compact'
								>
									{t('Drop here to move to root directory')}
								</div>
							)}
						</div>
					) : (
						<div className='empty-state ui-empty-state'>
							{t(
								'No files. Upload or create files to get started. Drag files or folders here to upload them.',
							)}
						</div>
					)}
				</div>
			</div>

			<FileOperationsModal
				showPropertiesModal={showPropertiesModal}
				onClosePropertiesModal={() => setShowPropertiesModal(false)}
				propertiesInfo={propertiesInfo}
				showMoveDialog={showMoveDialog}
				onCloseMoveDialog={() => setShowMoveDialog(false)}
				fileToMove={fileToMove}
				moveSelection={selectedNodes}
				selectedTargetPath={selectedTargetPath}
				onSetSelectedTargetPath={setSelectedTargetPath}
				onConfirmMove={handleConfirmMove}
				getDirectoryOptions={getDirectoryOptions}
				showDragDropDialog={showDragDropDialog}
				onCloseDragDropDialog={handleCloseDragDropDialog}
				dragDropFile={dragDropFile}
				dragDropTargetPath={dragDropTargetPath}
				onConfirmDragDrop={handleConfirmDragDrop}
			/>

			<Modal
				isOpen={refreshConfirm !== null}
				onClose={() => setRefreshConfirm(null)}
				title={t('Refresh')}
				icon={RefreshIcon}
				size='small'
			>
				<div className='ui-stack' data-gap='sm'>
					<p>
						{t(
							'{name} was changed in this project since it was imported. Refreshing it replaces these changes.',
							{ name: refreshConfirm?.name ?? '' },
						)}
					</p>
					<div
						className='ui-actions'
						data-variant='modal'
						data-align='end'
						data-fill='true'
					>
						<button
							type='button'
							className='button secondary'
							onClick={() => setRefreshConfirm(null)}
						>
							{t('Cancel')}
						</button>
						<button
							type='button'
							className='button primary'
							data-role='refresh-anyway'
							onClick={() =>
								refreshConfirm && handleRefreshImported(refreshConfirm, true)
							}
						>
							{t('Refresh anyway')}
						</button>
					</div>
				</div>
			</Modal>

			{pendingZipFile && (
				<ZipHandlingModal
					isOpen={showZipModal}
					onClose={handleZipModalClose}
					zipFile={pendingZipFile}
					targetPath={zipTargetPath}
					onExtract={handleExtractZip}
					onKeepAsZip={handleKeepZip}
				/>
			)}
		</>
	);
};

export default FileExplorer;
