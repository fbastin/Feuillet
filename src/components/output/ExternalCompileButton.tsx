// src/components/output/ExternalCompileButton.tsx
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import PositionedDropdown from '../common/PositionedDropdown';
import OfflineCompileItem from './OfflineCompileItem';
import PopoutViewerToggleButton from './PopoutViewerToggleButton';
import { useExternalTypesetter } from '../../hooks/useExternalTypesetter';
import { useFileTree } from '../../hooks/useFileTree';
import { useSettings } from '../../hooks/useSettings';
import { useProjectCompileSettings } from '../../hooks/useProjectCompileSettings';
import { useProperties } from '../../hooks/useProperties';
import { fileStoreService } from '../../services/FileStoreService';
import { genericTypesetterService } from '../../services/GenericTypesetterService';
import type { FileNode } from '../../types/files';
import type {
	TypesetterProvider,
	TypesetterUIField,
	TranslatableText,
} from '../../types/compilation';
import {
	ChevronDownIcon,
	ClearCompileIcon,
	GlobeIcon,
	OptionsIcon,
	PlayIcon,
	StopIcon,
	TrashIcon,
} from '../common/Icons';
import {
	AUTO_COMPILE_DELAY_MS,
	onLocalEdit,
	saveOpenDocuments,
} from '../../utils/autoCompile';
import { offerEngineSwitch } from '../../utils/engineSwitch';
import { getFilenameFromPath } from '../../utils/fileUtils';
import { optionsWith } from '../../utils/projectCompileSettings';
import { withNeededEngine } from '../../utils/projectEngine';
import { TEXLIVE_TYPESETTER_ID } from '../../utils/texliveTypesetter';
import {
	collectValues,
	fieldDefault,
	chooseLatexMainFile,
	isMarkdownPath,
	findInputFiles,
	resolveLabel,
} from '../../utils/compilerUtils';

const moduleLog = createNamedLogger('ExternalCompileButton');

interface ExternalCompileButtonProps {
	provider: TypesetterProvider;
	className?: string;
	onExpandExternalOutput?: () => void;
	onNavigateToLinkedFile?: () => void;
	selectedDocId?: string | null;
	linkedFileInfo?: {
		fileName?: string;
		filePath?: string;
	} | null;
	shouldNavigateOnCompile?: boolean;
	useSharedSettings?: boolean;
}

const findFileById = (
	nodes: FileNode[],
	fileId: string,
): FileNode | undefined => {
	for (const node of nodes) {
		if (node.id === fileId) return node;
		if (node.children) {
			const match = findFileById(node.children, fileId);
			if (match) return match;
		}
	}
	return undefined;
};

const ExternalCompileButton: React.FC<ExternalCompileButtonProps> = ({
	provider,
	className = '',
	onExpandExternalOutput,
	onNavigateToLinkedFile,
	selectedDocId,
	linkedFileInfo,
	shouldNavigateOnCompile = false,
	useSharedSettings = false,
}) => {
	const {
		isCompiling,
		isExporting,
		compileDocument,
		clearCache,
		stopCompilation,
		showOutputOf,
	} = useExternalTypesetter();
	const { selectedFileId, fileTree } = useFileTree();
	const { getSetting } = useSettings();
	const { getProperty, setProperty, registerProperty } = useProperties();
	const [isDropdownOpen, setIsDropdownOpen] = useState(false);
	const [isGroupOpen, setIsGroupOpen] = useState(false);
	const [autoMainFile, setAutoMainFile] = useState<string | undefined>();
	const dropdownRef = useRef<HTMLDivElement>(null);
	const propertiesRegistered = useRef(false);

	const projectId = fileStoreService.getCurrentProjectId() || undefined;
	const fields = provider.ui?.compile?.fields ?? [];
	const settings = useProjectCompileSettings(provider, {
		manage: useSharedSettings,
	});
	const settingsTitle = settings.canEdit
		? t('Kept with the project, for every collaborator')
		: t("Only the project's editors can change this");
	const autoCompilePropertyId = `external-${provider.id}-auto-compile-on-save`;
	// Overleaf's Auto Compile, as the person types.
	const typingCompilePropertyId = `external-${provider.id}-auto-compile`;
	const fieldPropertyId = useCallback(
		(key: string) => `external-${provider.id}-${key}`,
		[provider.id],
	);

	const availableFiles = useMemo(
		() => findInputFiles(fileTree, provider.inputExtensions),
		[fileTree, provider.inputExtensions],
	);
	const selectedLinkedFilePath =
		selectedDocId === undefined || selectedDocId
			? linkedFileInfo?.filePath
			: undefined;

	/* biome-ignore lint/correctness/useExhaustiveDependencies: One-time registration guarded by ref; fields and provider metadata are read for initial registration only. */
	useEffect(() => {
		if (propertiesRegistered.current) return;
		propertiesRegistered.current = true;

		registerProperty({
			id: autoCompilePropertyId,
			category: 'Compilation',
			subcategory: provider.label,
			defaultValue: false,
		});
		registerProperty({
			id: typingCompilePropertyId,
			category: 'Compilation',
			subcategory: provider.label,
			defaultValue: false,
		});

		for (const field of fields) {
			if (field.shared) continue;
			registerProperty({
				id: fieldPropertyId(field.key),
				category: 'Compilation',
				subcategory: provider.label,
				defaultValue: fieldDefault(field),
			});
		}
	}, [registerProperty]);

	// The open file, when this compiler takes it.
	const openFile = useMemo(() => {
		if (
			selectedLinkedFilePath &&
			availableFiles.includes(selectedLinkedFilePath)
		) {
			return selectedLinkedFilePath;
		}
		if (selectedFileId) {
			const file = findFileById(fileTree, selectedFileId);
			if (file && availableFiles.includes(file.path)) return file.path;
		}
		return undefined;
	}, [selectedLinkedFilePath, selectedFileId, fileTree, availableFiles]);
	// A Markdown file open compiles itself, whatever the main document: any
	// is a document of its own for Pandoc, and compiling it is what one
	// means with it open.
	const openMarkdown =
		openFile && isMarkdownPath(openFile) ? openFile : undefined;

	// The open file, unless it is a LaTeX part (a chapter, say): as on
	// Overleaf, the document that includes it is compiled instead. Markdown
	// files are left out: one compiled before is not a LaTeX part's.
	useEffect(() => {
		const candidate =
			openFile && !isMarkdownPath(openFile) ? openFile : undefined;

		if (!provider.inputExtensions.includes('tex')) {
			if (candidate) setAutoMainFile(candidate);
			else if (!autoMainFile || !availableFiles.includes(autoMainFile)) {
				setAutoMainFile(availableFiles[0]);
			}
			return;
		}

		let current = true;
		chooseLatexMainFile(candidate, autoMainFile, availableFiles, (path) =>
			fileStoreService.isRootLatexFile(path),
		)
			.then((path) => {
				if (current) setAutoMainFile(path);
			})
			.catch((error) => moduleLog.warn('Main file not found:', error));
		return () => {
			current = false;
		};
	}, [openFile, availableFiles, autoMainFile, provider.inputExtensions]);

	useEffect(() => {
		const handleClickOutside = (event: MouseEvent) => {
			const target = event.target as Node;
			if (dropdownRef.current && !dropdownRef.current.contains(target)) {
				const portaled = document.querySelector('.external-dropdown');
				if (portaled?.contains(target)) return;
				setIsDropdownOpen(false);
			}
		};
		document.addEventListener('mousedown', handleClickOutside);
		return () => document.removeEventListener('mousedown', handleClickOutside);
	}, []);

	// The project's main document, while it is one of its files.
	const projectMainFile =
		settings.mainFile && availableFiles.includes(settings.mainFile)
			? settings.mainFile
			: undefined;
	const effectiveMainFile = openMarkdown || projectMainFile || autoMainFile;

	// The output shown is that of the document Compile makes: going from
	// main.tex to a Markdown note and back shows each one's own PDF.
	useEffect(() => {
		if (!useSharedSettings || !effectiveMainFile) return;
		void showOutputOf(provider.id, effectiveMainFile);
	}, [useSharedSettings, effectiveMainFile, provider.id, showOutputOf]);

	const effectiveAutoCompileOnSave =
		getProperty(autoCompilePropertyId, { scope: 'project', projectId }) ===
		true;
	const effectiveAutoCompile =
		getProperty(typingCompilePropertyId, { scope: 'project', projectId }) ===
		true;

	const readValue = useCallback(
		(key: string): unknown =>
			settings.isShared(key)
				? settings.readShared(key)
				: getProperty(fieldPropertyId(key), { scope: 'project', projectId }),
		[settings, getProperty, projectId, fieldPropertyId],
	);

	const writeValue = useCallback(
		(key: string, value: string | number | boolean) => {
			if (settings.isShared(key)) {
				settings.writeShared(key, value);
				return;
			}
			setProperty(fieldPropertyId(key), value, { scope: 'project', projectId });
		},
		[settings, setProperty, projectId, fieldPropertyId],
	);

	const handleMainFileChange = (filePath: string) => {
		settings.setMainFile(filePath === 'auto' ? undefined : filePath);
	};

	const shouldNavigateToMain = useCallback((): boolean => {
		const navigationSetting =
			(getSetting('external-typesetter-auto-navigate-to-main')
				?.value as string) ?? 'conditional';

		if (navigationSetting === 'never') return false;
		if (navigationSetting === 'always') return true;

		if (navigationSetting === 'conditional') {
			if (selectedFileId) {
				const currentFile = findFileById(fileTree, selectedFileId);
				if (currentFile && availableFiles.includes(currentFile.path)) {
					return false;
				}
			}

			if (
				selectedLinkedFilePath &&
				availableFiles.includes(selectedLinkedFilePath)
			) {
				return false;
			}

			return true;
		}

		return false;
	}, [
		getSetting,
		selectedFileId,
		fileTree,
		availableFiles,
		selectedLinkedFilePath,
	]);

	const runCompile = useCallback(
		async (
			navigateToMain: boolean,
			chosen?: Record<string, string | number | boolean>,
		) => {
			if (!effectiveMainFile) return;

			onExpandExternalOutput?.();

			if (navigateToMain && shouldNavigateOnCompile && shouldNavigateToMain()) {
				if (
					linkedFileInfo?.filePath === effectiveMainFile &&
					onNavigateToLinkedFile
				) {
					onNavigateToLinkedFile();
				} else {
					document.dispatchEvent(
						new CustomEvent('navigate-to-compiled-file', {
							detail: { filePath: effectiveMainFile },
						}),
					);
				}
			}

			const { format, options } = collectValues(fields, readValue);
			const resolvedFormat = format ?? provider.outputFormats[0]?.id ?? 'pdf';
			await compileDocument(
				provider.id,
				effectiveMainFile,
				resolvedFormat,
				// What was just chosen, which the settings read show only once
				// the project has it; or else, for a project without a compiler
				// yet, the one its document needs.
				chosen
					? { ...options, ...chosen }
					: await withNeededEngine(
							provider.id,
							effectiveMainFile,
							options,
							settings,
						),
			);
		},
		[
			effectiveMainFile,
			onExpandExternalOutput,
			shouldNavigateOnCompile,
			shouldNavigateToMain,
			linkedFileInfo,
			onNavigateToLinkedFile,
			fields,
			readValue,
			provider,
			compileDocument,
			settings,
		],
	);

	const handleCompile = useCallback(async () => {
		// What the editor shows, not only what it saved: as Ctrl+Enter.
		await saveOpenDocuments();
		await runCompile(true);
	}, [runCompile]);

	// The log viewer's « Compile with XeLaTeX », for those who may change
	// the project's compiler.
	useEffect(() => {
		if (
			!useSharedSettings ||
			provider.id !== TEXLIVE_TYPESETTER_ID ||
			!settings.canEdit ||
			!settings.isShared('engine')
		) {
			return;
		}
		return offerEngineSwitch((engine) => {
			settings.writeShared('engine', engine);
			void runCompile(false, { engine });
		});
	}, [useSharedSettings, provider.id, settings, runCompile]);

	const canStop = provider.capabilities.stop === true;
	// Exporting too: an automatic compile would come between its steps.
	const isBusy = isCompiling || isExporting;
	const compileStateRef = useRef({ isCompiling, isBusy, runCompile });
	compileStateRef.current = { isCompiling, isBusy, runCompile };
	// A save during a compile or an export, compiled once that one ends.
	const autoCompilePendingRef = useRef(false);

	const handleStop = useCallback(() => {
		autoCompilePendingRef.current = false;
		stopCompilation(provider.id);
	}, [stopCompilation, provider.id]);

	useEffect(() => {
		if (!useSharedSettings || !effectiveAutoCompileOnSave) return;

		const handleFileSaved = async () => {
			const state = compileStateRef.current;
			if (state.isBusy) {
				autoCompilePendingRef.current = true;
				return;
			}
			await state.runCompile(false);
		};

		document.addEventListener('file-saved', handleFileSaved);
		return () => {
			document.removeEventListener('file-saved', handleFileSaved);
			autoCompilePendingRef.current = false;
		};
	}, [useSharedSettings, effectiveAutoCompileOnSave]);

	// A pause after the person's last change: the open documents are saved,
	// as Ctrl+Enter does, then compiled (by the saving itself when « on
	// save » is on too). Collaborators' changes compile on their side.
	const compilesOnSaveRef = useRef(false);
	compilesOnSaveRef.current = useSharedSettings && effectiveAutoCompileOnSave;
	useEffect(() => {
		if (!useSharedSettings || !effectiveAutoCompile) return;

		let timer: ReturnType<typeof setTimeout> | null = null;
		const compileNow = async () => {
			timer = null;
			await saveOpenDocuments();
			if (compilesOnSaveRef.current) return;
			const state = compileStateRef.current;
			if (state.isBusy) {
				autoCompilePendingRef.current = true;
				return;
			}
			await state.runCompile(false);
		};
		const stopListening = onLocalEdit(() => {
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => void compileNow(), AUTO_COMPILE_DELAY_MS);
		});
		return () => {
			stopListening();
			if (timer) clearTimeout(timer);
		};
	}, [useSharedSettings, effectiveAutoCompile]);

	useEffect(() => {
		if (isBusy || !autoCompilePendingRef.current) return;
		autoCompilePendingRef.current = false;
		void compileStateRef.current.runCompile(false);
	}, [isBusy]);

	// F8, as with the built-in compiler.
	useEffect(() => {
		if (!useSharedSettings || !canStop) return;
		const handleStopShortcut = () => {
			if (compileStateRef.current.isCompiling) handleStop();
		};
		document.addEventListener('trigger-stop-compilation', handleStopShortcut);
		return () =>
			document.removeEventListener(
				'trigger-stop-compilation',
				handleStopShortcut,
			);
	}, [useSharedSettings, canStop, handleStop]);

	const handleAutoCompileChange = (checked: boolean) => {
		setProperty(typingCompilePropertyId, checked, {
			scope: 'project',
			projectId,
		});
	};

	const handleAutoCompileOnSaveChange = (checked: boolean) => {
		setProperty(autoCompilePropertyId, checked, {
			scope: 'project',
			projectId,
		});
	};

	const handleClearCache = useCallback(async () => {
		await clearCache(provider.id);
	}, [clearCache, provider.id]);

	const handleClearAndCompile = useCallback(async () => {
		await clearCache(provider.id);
		await handleCompile();
	}, [clearCache, provider.id, handleCompile]);

	// Shift+F9 (EditorApp calls the header button's clearAndCompile).
	useEffect(() => {
		const container = dropdownRef.current;
		if (!useSharedSettings || !container) return;
		Object.assign(container, { clearAndCompile: handleClearAndCompile });
	}, [useSharedSettings, handleClearAndCompile]);

	const toggleDropdown = (e: React.MouseEvent) => {
		e.stopPropagation();
		setIsDropdownOpen(!isDropdownOpen);
	};

	const status = genericTypesetterService.getConnectionStatus(provider.id);
	const isDisabled = isCompiling ? !canStop : isExporting || !effectiveMainFile;

	const isFieldVisible = useCallback(
		(field: TypesetterUIField): boolean => {
			if (!field.showWhen) return true;
			const dep = fields.find((f) => f.key === field.showWhen?.field);
			if (!dep) return true;
			const stored = readValue(dep.key);
			const resolved =
				stored === undefined || stored === null || stored === ''
					? fieldDefault(dep)
					: stored;
			return field.showWhen.in.includes(String(resolved));
		},
		[fields, readValue],
	);

	const visibleFields = fields.filter(isFieldVisible);
	const ungroupedFields = visibleFields.filter((f) => !f.group);
	const groupKey = visibleFields.find((f) => f.group)?.group;
	const groupedFields = groupKey
		? visibleFields.filter((f) => f.group === groupKey)
		: [];
	const groupLabel: TranslatableText = groupKey
		? `${groupKey.toUpperCase()} Options`
		: 'Options';

	const renderField = (field: TypesetterUIField) => {
		const stored = readValue(field.key);
		const value = stored === undefined ? fieldDefault(field) : stored;
		const locked = isCompiling || (field.shared === true && !settings.canEdit);
		const title = field.shared ? settingsTitle : undefined;

		if (field.kind === 'boolean') {
			return (
				<label className='ui-menu-item checkbox-control' key={field.key}>
					<br />
					<input
						type='checkbox'
						checked={value === true}
						onChange={(e) => writeValue(field.key, e.target.checked)}
						disabled={locked}
						title={title}
					/>
					{resolveLabel(field.label)}
				</label>
			);
		}

		if (field.kind === 'select') {
			return (
				<div className='ui-menu-section' data-variant='control' key={field.key}>
					<div className='ui-menu-title' data-variant='control'>
						{resolveLabel(field.label)}
					</div>
					<select
						value={String(value)}
						onChange={(e) => writeValue(field.key, e.target.value)}
						className='ui-field-control'
						disabled={locked}
						title={title}
						data-field={field.key}
					>
						{optionsWith(field, value).map((option) => (
							<option key={option.value} value={option.value}>
								{resolveLabel(option.label)}
							</option>
						))}
					</select>
					{field.help && (
						<div className='ui-meta' data-role='field-help'>
							{resolveLabel(field.help)}
						</div>
					)}
				</div>
			);
		}

		return (
			<div className='ui-menu-section' data-variant='control' key={field.key}>
				<div className='ui-menu-title' data-variant='control'>
					{resolveLabel(field.label)}
				</div>
				<input
					type={field.kind === 'number' ? 'number' : 'text'}
					value={String(value)}
					onChange={(e) =>
						writeValue(
							field.key,
							field.kind === 'number' ? Number(e.target.value) : e.target.value,
						)
					}
					className='ui-field-control'
					disabled={locked}
					title={title}
				/>
			</div>
		);
	};

	return (
		<div className={`ui-control-cluster ${className}`} ref={dropdownRef}>
			<div
				className='ui-button-group ui-split-button'
				data-variant='joined'
				data-size='control'
				data-trigger-group='true'
			>
				<button
					type='button'
					className={`ui-split-main compile-button ${isCompiling ? 'compiling' : ''}`}
					onClick={isCompiling ? handleStop : handleCompile}
					disabled={isDisabled}
					title={
						isCompiling && canStop
							? `${t('Stop Compilation')} ${useSharedSettings ? t('(F8)') : ''}`
							: status === 'error'
								? t('Compiler connection error')
								: t('Compile {typesetter}', { typesetter: provider.label })
					}
				>
					{isCompiling ? <StopIcon /> : <PlayIcon />}
					{/* <span>{provider.label}</span> */}
				</button>

				<PopoutViewerToggleButton
					className='popout-viewer-button'
					projectId={projectId || 'default'}
					title={t('Open output in new window')}
				/>

				<button
					type='button'
					className='ui-split-toggle dropdown-toggle'
					onClick={toggleDropdown}
					title={t('Compilation Options')}
				>
					<ChevronDownIcon />
					<span className='external-button-status' aria-hidden='true'>
						<GlobeIcon />
					</span>
				</button>
			</div>

			<PositionedDropdown
				isOpen={isDropdownOpen}
				triggerElement={
					dropdownRef.current?.querySelector(
						'[data-trigger-group]',
					) as HTMLElement
				}
				className='external-dropdown'
			>
				<div className='ui-menu-section' data-variant='control'>
					<div className='ui-menu-title' data-variant='control'>
						{t('Main File:')}
					</div>
					<div className='ui-menu-value' title={effectiveMainFile}>
						{getFilenameFromPath(effectiveMainFile, '.tex') ||
							t('No input file')}
					</div>
					<select
						value={projectMainFile || 'auto'}
						onChange={(e) => handleMainFileChange(e.target.value)}
						className='ui-field-control'
						disabled={isCompiling || !settings.canEdit}
						title={settingsTitle}
						data-role='main-file'
					>
						<option value='auto'>{t('Auto-detect')}</option>
						{availableFiles.map((filePath) => (
							<option key={filePath} value={filePath}>
								{getFilenameFromPath(filePath, '.tex')}
							</option>
						))}
					</select>
				</div>

				{(ungroupedFields.length > 0 || groupedFields.length > 0) && (
					<div className='ui-menu-section' data-variant='control'>
						{ungroupedFields.map(renderField)}
						{groupedFields.length > 0 && (
							<div className='ui-toolbar' data-justify='between' data-gap='sm'>
								<div className='ui-menu-title' data-variant='control'>
									{resolveLabel(groupLabel)}
								</div>
								<button
									type='button'
									className={`ui-icon-button ${isGroupOpen ? 'active' : ''}`}
									data-variant='control'
									onClick={() => setIsGroupOpen(!isGroupOpen)}
									title={t('Options')}
									disabled={isCompiling}
								>
									<OptionsIcon />
								</button>
							</div>
						)}
						{groupedFields.length > 0 && isGroupOpen && (
							<div
								className='ui-card ui-stack'
								data-surface='secondary'
								data-padding='sm'
								data-gap='sm'
							>
								{groupedFields.map((field) => (
									<div className='ui-field' key={field.key}>
										{renderField(field)}
									</div>
								))}
							</div>
						)}
					</div>
				)}

				<div className='ui-menu-section' data-variant='control'>
					{useSharedSettings && (
						<label
							className='ui-menu-item checkbox-control'
							title={t('Compiles a moment after you stop typing.')}
						>
							<input
								type='checkbox'
								data-field='auto-compile'
								checked={effectiveAutoCompile}
								onChange={(e) => handleAutoCompileChange(e.target.checked)}
							/>

							{t('Auto compile')}
						</label>
					)}
					{useSharedSettings && (
						<label className='ui-menu-item checkbox-control'>
							<input
								type='checkbox'
								checked={effectiveAutoCompileOnSave}
								onChange={(e) =>
									handleAutoCompileOnSaveChange(e.target.checked)
								}
								disabled={isCompiling}
							/>

							{t('Auto-compile on save')}
						</label>
					)}

					<div
						className='ui-menu-item'
						onClick={handleClearCache}
						title={t('Clear compilation cache')}
					>
						<TrashIcon />
						{t('Clear Cache')}
					</div>
					<div
						className='ui-menu-item'
						onClick={handleClearAndCompile}
						title={t('Clear cache and compile')}
					>
						<ClearCompileIcon />
						{t('Clear & Compile')}
					</div>
					{provider.id === TEXLIVE_TYPESETTER_ID && useSharedSettings && (
						<OfflineCompileItem mainFile={effectiveMainFile} />
					)}
				</div>
			</PositionedDropdown>
		</div>
	);
};

export default ExternalCompileButton;
