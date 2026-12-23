// src/contexts/BibliographyContext.tsx
import type React from 'react';
import {
	type ReactNode,
	createContext,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';

import { APP_NAME } from '@/branding';
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { pluginRegistry } from '../plugins/PluginRegistry';
import type { BibliographyPlugin } from '../plugins/PluginInterface';
import { useSettings } from '../hooks/useSettings';
import { useProperties } from '../hooks/useProperties';
import {
	type FileStorageChange,
	fileStoreService,
} from '../services/FileStoreService';
import { genericLSPService } from '../services/GenericLSPService';
import { bibliographyImportService } from '../services/BibliographyImportService';
import { notificationService } from '../services/NotificationService';
import { filePathCacheService } from '../services/FilePathCacheService';
import { isBibFile } from '../utils/fileUtils';
import { cleanDoi } from '../utils/bibCleanup';
import { fieldText, parseBibDocument } from '../utils/bibDocument';
import { indexCopies } from '../utils/bibliographyCopies';
import { currentProjectId } from '../utils/currentProject';
import type { FileNode } from '../types/files';
import type {
	BibDifference,
	BibEntry,
	BibExportEntry,
	BibExportOptions,
	BibExportResult,
	BibliographyFile,
} from '../types/bibliography';

const moduleLog = createNamedLogger('BibliographyContext');

export type SortField = 'key' | 'title' | 'author' | 'year';
export type SortOrder = 'asc' | 'desc';
export type EntryTypeFilter =
	| 'all'
	| 'article'
	| 'book'
	| 'inproceedings'
	| 'phdthesis'
	| 'techreport'
	| 'misc'
	| 'online';
export type SourceFilter =
	| 'all'
	| 'local'
	| 'external'
	| 'synced'
	| 'synced-external';

export interface BibliographyContextType {
	showPanel: boolean;
	setShowPanel: (show: boolean) => void;
	activeTab: 'list' | 'detail';
	setActiveTab: (tab: 'list' | 'detail') => void;
	selectedProvider: string | 'all' | 'local';
	setSelectedProvider: (provider: string | 'all' | 'local') => void;
	availableProviders: BibliographyPlugin[];
	selectedItem: any;
	setSelectedItem: (item: any) => void;
	showDropdown: boolean;
	setShowDropdown: (show: boolean) => void;
	isRefreshing: boolean;
	searchQuery: string;
	setSearchQuery: (query: string) => void;

	entries: BibEntry[];
	localEntries: BibEntry[];
	externalEntries: BibEntry[];
	filteredEntries: BibEntry[];
	availableBibFiles: BibliographyFile[];
	targetBibFile: string;
	setTargetBibFile: (file: string) => void;
	isLoading: boolean;
	importingEntries: Set<string>;

	currentProvider: BibliographyPlugin | undefined;

	citationStyle: string;
	maxCompletions: number;
	autoImport: boolean;
	duplicateHandling: string;

	showToolbar: boolean;
	setShowToolbar: (show: boolean) => void;
	sortField: SortField;
	setSortField: (field: SortField) => void;
	sortOrder: SortOrder;
	setSortOrder: (order: SortOrder) => void;
	entryTypeFilter: EntryTypeFilter;
	setEntryTypeFilter: (filter: EntryTypeFilter) => void;
	sourceFilter: SourceFilter;
	setSourceFilter: (filter: SourceFilter) => void;
	selectedCollection: string;
	setSelectedCollection: (collection: string) => void;
	availableCollections: string[];

	isMultiSelectMode: boolean;
	setIsMultiSelectMode: (active: boolean) => void;
	selectedEntryKeys: Set<string>;
	toggleEntrySelection: (key: string) => void;
	selectAllVisible: () => void;
	clearSelection: () => void;

	importSelectedEntries: () => Promise<void>;
	updateSelectedEntries: () => Promise<void>;
	deleteSelectedEntries: () => Promise<void>;
	isBulkOperating: boolean;

	/** The reference manager's copy of a local entry, if it has one. */
	copyOf: (entry: BibEntry) => BibEntry | undefined;
	/** Whether the reference manager shown can receive entries now: it is
	 * connected, and what it holds is known. */
	canExport: boolean;
	/** Whether this entry is local and the reference manager lacks it. */
	isExportable: (entry: BibEntry) => boolean;
	/** How a linked local entry differs from its copy there (null: not
	 * linked, or not known yet). */
	differencesOf: (entry: BibEntry) => BibDifference | null;
	/** Whether the reference manager can take linked entries' changes. */
	canSendChanges: boolean;
	/** Sends entries to the reference manager: adds those it lacks, and
	 * gives linked ones' changes to their copies. */
	sendEntries: (entries: BibEntry[]) => Promise<void>;

	triggerSearch: () => void;

	handleRefresh: () => Promise<void>;
	handleProviderSelect: (providerId: string | 'all' | 'local') => void;
	handleItemSelect: (item: any) => void;
	handleBackToList: () => void;
	handleEntryClick: (entry: BibEntry) => void;
	handleImportEntry: (entry: BibEntry) => Promise<void>;
	handleTargetFileChange: (newValue: string) => Promise<void>;
	createNewBibFile: (fileName?: string) => Promise<string | null>;
	setSelectedBibFileFromEditor: (filePath: string) => void;
	handleDeleteEntry: (entry: BibEntry) => Promise<void>;
	handleUpdateEntry: (entry: BibEntry, remoteEntry: BibEntry) => Promise<void>;

	getConnectionStatus: () => string;
	getStatusColor: () => string;

	getTargetFile: (pluginId: string, projectId?: string) => string | null;
	setTargetFile: (
		pluginId: string,
		filePath: string,
		projectId?: string,
	) => void;
	getAvailableFiles: () => BibliographyFile[];
	refreshAvailableFiles: () => Promise<void>;
	getLocalEntries: () => Promise<BibEntry[]>;
	isImporting: (entryKey: string) => boolean;

	importAllExternal: () => Promise<void>;
	updateAllLocal: () => Promise<void>;
}

export const BibliographyContext =
	createContext<BibliographyContextType | null>(null);

interface BibliographyProviderProps {
	children: ReactNode;
}

function getPropertyId(pluginId: string): string {
	return `${pluginId}-target-bib-file`;
}

function getFilterPropertyId(pluginId: string, key: string): string {
	return `${pluginId}-filter-${key}`;
}

function getScopeOptions(
	projectId?: string,
): { scope: 'project'; projectId: string } | { scope: 'global' } {
	return projectId
		? { scope: 'project' as const, projectId }
		: { scope: 'global' as const };
}

export const BibliographyProvider: React.FC<BibliographyProviderProps> = ({
	children,
}) => {
	const { getSetting } = useSettings();
	const { getProperty, setProperty } = useProperties();

	const [showPanel, setShowPanel] = useState(false);
	const [activeTab, setActiveTab] = useState<'list' | 'detail'>('list');
	const [selectedProvider, setSelectedProvider] = useState<
		string | 'all' | 'local'
	>('local');
	const [availableProviders, setAvailableProviders] = useState<
		BibliographyPlugin[]
	>([]);
	const [selectedItem, setSelectedItem] = useState<any>(null);
	const [showDropdown, setShowDropdown] = useState(false);
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [searchQuery, setSearchQuery] = useState('');

	const [entries, setEntries] = useState<BibEntry[]>([]);
	const [localEntries, setLocalEntries] = useState<BibEntry[]>([]);
	const [externalEntries, setExternalEntries] = useState<BibEntry[]>([]);
	// Whether externalEntries is the whole library of the reference manager
	// shown: before, an entry it lacks may well be there, and sending it
	// would add it a second time.
	const [libraryLoaded, setLibraryLoaded] = useState(false);
	// The last request for it: what answers an earlier one comes too late.
	const externalRequestRef = useRef(0);
	const [filteredEntries, setFilteredEntries] = useState<BibEntry[]>([]);
	const [availableBibFiles, setAvailableBibFiles] = useState<
		BibliographyFile[]
	>([]);
	const [targetBibFile, setTargetBibFile] = useState<string>('');
	const [isLoading, setIsLoading] = useState(false);
	const [importingEntries, setImportingEntries] = useState<Set<string>>(
		new Set(),
	);
	const [selectedBibFile, setSelectedBibFile] = useState<string>('');

	const [showToolbar, setShowToolbar] = useState(false);
	const [sortField, setSortField] = useState<SortField>('key');
	const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
	const [entryTypeFilter, setEntryTypeFilter] =
		useState<EntryTypeFilter>('all');
	const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
	const [selectedCollection, setSelectedCollection] = useState<string>('all');
	const [availableCollections, setAvailableCollections] = useState<string[]>(
		[],
	);

	const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
	const [selectedEntryKeys, setSelectedEntryKeys] = useState<Set<string>>(
		new Set(),
	);
	const [isBulkOperating, setIsBulkOperating] = useState(false);

	const currentProvider = availableProviders.find(
		(p) => p.id === selectedProvider,
	);

	const searchQueryRef = useRef(searchQuery);
	const currentProviderRef = useRef(currentProvider);
	searchQueryRef.current = searchQuery;
	currentProviderRef.current = currentProvider;

	const getProviderSetting = (settingName: string) => {
		if (!currentProvider) return undefined;
		return getSetting(`${currentProvider.id}-${settingName}`)?.value;
	};

	const citationStyle =
		(getProviderSetting('citation-style') as string) ?? 'numeric';
	const maxCompletions =
		(getProviderSetting('max-completions') as number) ?? 20;
	const autoImport = (getProviderSetting('auto-import') as boolean) ?? true;
	const duplicateHandling =
		(getProviderSetting('merge-duplicates') as string) ?? 'keep-local';

	const parser = bibliographyImportService.getParser();

	const getTargetFile = useCallback(
		(pluginId: string, projectId?: string): string | null => {
			if (selectedBibFile) return selectedBibFile;

			const propertyId = getPropertyId(pluginId);
			const scopeOptions = getScopeOptions(projectId);
			const val = getProperty(propertyId, scopeOptions) as string | null;

			if (!val) return null;

			if (
				availableBibFiles.length > 0 &&
				!availableBibFiles.some((f) => f.path === val)
			) {
				setProperty(propertyId, '', scopeOptions);
				return null;
			}

			return val;
		},
		[getProperty, setProperty, availableBibFiles, selectedBibFile],
	);

	const setTargetFileProperty = useCallback(
		(pluginId: string, filePath: string, projectId?: string) => {
			const propertyId = getPropertyId(pluginId);
			setProperty(propertyId, filePath, getScopeOptions(projectId));
		},
		[setProperty],
	);

	const loadFilterState = useCallback(
		(pluginId: string) => {
			const scopeOptions = getScopeOptions(currentProjectId());
			const get = (key: string) =>
				getProperty(getFilterPropertyId(pluginId, key), scopeOptions) as
					| string
					| null;

			setSortField((get('sortField') as SortField) || 'key');
			setSortOrder((get('sortOrder') as SortOrder) || 'asc');
			setEntryTypeFilter((get('entryTypeFilter') as EntryTypeFilter) || 'all');
			setSourceFilter((get('sourceFilter') as SourceFilter) || 'all');
			setSelectedCollection(get('selectedCollection') || 'all');
			setShowToolbar(get('showToolbar') === 'true');
		},
		[getProperty],
	);

	const saveFilterProperty = useCallback(
		(pluginId: string, key: string, value: string) => {
			setProperty(
				getFilterPropertyId(pluginId, key),
				value,
				getScopeOptions(currentProjectId()),
			);
		},
		[setProperty],
	);

	const handleSetSortField = useCallback(
		(field: SortField) => {
			setSortField(field);
			saveFilterProperty(selectedProvider, 'sortField', field);
		},
		[selectedProvider, saveFilterProperty],
	);

	const handleSetSortOrder = useCallback(
		(order: SortOrder) => {
			setSortOrder(order);
			saveFilterProperty(selectedProvider, 'sortOrder', order);
		},
		[selectedProvider, saveFilterProperty],
	);

	const handleSetEntryTypeFilter = useCallback(
		(filter: EntryTypeFilter) => {
			setEntryTypeFilter(filter);
			saveFilterProperty(selectedProvider, 'entryTypeFilter', filter);
		},
		[selectedProvider, saveFilterProperty],
	);

	const handleSetSourceFilter = useCallback(
		(filter: SourceFilter) => {
			setSourceFilter(filter);
			saveFilterProperty(selectedProvider, 'sourceFilter', filter);
		},
		[selectedProvider, saveFilterProperty],
	);

	const handleSetSelectedCollection = useCallback(
		(collection: string) => {
			setSelectedCollection(collection);
			saveFilterProperty(selectedProvider, 'selectedCollection', collection);
		},
		[selectedProvider, saveFilterProperty],
	);

	const handleSetShowToolbar = useCallback(
		(show: boolean) => {
			setShowToolbar(show);
			saveFilterProperty(selectedProvider, 'showToolbar', String(show));
		},
		[selectedProvider, saveFilterProperty],
	);

	const getAvailableFiles = useCallback(
		() => availableBibFiles,
		[availableBibFiles],
	);

	const refreshAvailableFiles = useCallback(async () => {
		try {
			const allFiles = await fileStoreService.getAllFiles(false, false, false);
			const bibFiles = allFiles.filter(
				(file) => isBibFile(file.name) && !file.isDeleted,
			);
			setAvailableBibFiles(
				bibFiles.map((file) => ({
					path: file.path,
					name: file.name,
					id: file.id,
				})),
			);
		} catch (error) {
			moduleLog.error('Error refreshing available files:', error);
			setAvailableBibFiles([]);
		}
	}, []);

	const createNewBibFile = useCallback(
		async (fileName: string = 'bibliography.bib'): Promise<string | null> => {
			try {
				const filePath = `/${fileName}`;
				const existingFile = await fileStoreService.getFileByPath(filePath);
				if (existingFile && !existingFile.isDeleted) return filePath;

				const fileNode = {
					id: crypto.randomUUID(),
					name: fileName,
					path: filePath,
					type: 'file' as const,
					content: `% Bibliography file created by ${APP_NAME}\n\n`,
					lastModified: Date.now(),
					size: 0,
					mimeType: 'text/x-bibtex',
					isBinary: false,
					isDeleted: false,
				};
				await fileStoreService.storeFile(fileNode, {
					showConflictDialog: false,
				});
				await refreshAvailableFiles();
				return filePath;
			} catch (error) {
				moduleLog.error('Error creating bib file:', error);
				return null;
			}
		},
		[refreshAvailableFiles],
	);

	const getLocalEntriesAsync = useCallback(async (): Promise<BibEntry[]> => {
		try {
			const allFiles = await fileStoreService.getAllFiles();
			const bibFiles = allFiles.filter(
				(file) => isBibFile(file.name) && !file.isDeleted && file.content,
			);
			const result: BibEntry[] = [];

			for (const bibFile of bibFiles) {
				try {
					const content =
						typeof bibFile.content === 'string'
							? bibFile.content
							: new TextDecoder().decode(bibFile.content);
					const parsed = parser.parse(content);
					result.push(
						...parsed.map((entry) => ({
							key: entry.key,
							entryType: entry.entryType,
							fields: entry.fields,
							rawEntry: entry.rawEntry,
							remoteId:
								entry.remoteId ??
								entry.fields['remote-id'] ??
								entry.fields['external-id'],
							source: 'local' as const,
							filePath: bibFile.path,
						})),
					);
				} catch (parseError) {
					moduleLog.error(`Error parsing ${bibFile.path}:`, parseError);
				}
			}
			return result;
		} catch (error) {
			moduleLog.error('Error getting local entries:', error);
			return [];
		}
	}, [parser]);

	const isImportingEntry = useCallback(
		(entryKey: string): boolean => {
			return importingEntries.has(entryKey);
		},
		[importingEntries],
	);

	const setSelectedBibFileFromEditor = useCallback((filePath: string) => {
		setSelectedBibFile(filePath);
	}, []);

	useEffect(() => {
		const collections = new Set<string>();
		externalEntries.forEach((entry) => {
			if (entry.fields?.collection) collections.add(entry.fields.collection);
			if (entry.fields?.groups)
				entry.fields.groups.split(',').forEach((g) => {
					collections.add(g.trim());
				});
		});
		setAvailableCollections(Array.from(collections).filter(Boolean));
	}, [externalEntries]);

	/* biome-ignore lint/correctness/useExhaustiveDependencies: Intentionally one-shot at mount; per-provider enable/disable is handled by the LSP-config-apply effect below. */
	useEffect(() => {
		const providers = pluginRegistry.getAllBibliographyPlugins();
		setAvailableProviders(
			providers.filter((p) => {
				const enabled = getSetting(`${p.id}-enable`)?.value as boolean;
				return enabled ?? true;
			}),
		);
	}, []);

	useEffect(() => {
		loadFilterState(selectedProvider);
	}, [selectedProvider, loadFilterState]);

	useEffect(() => {
		const handleTogglePanel = (event: Event) => {
			const { show, pluginId } = (event as CustomEvent).detail;
			setShowPanel(show);
			if (show && pluginId) setSelectedProvider(pluginId);
		};
		document.addEventListener('toggle-bibliography-panel', handleTogglePanel);
		document.addEventListener('toggle-lsp-panel', handleTogglePanel);
		return () => {
			document.removeEventListener(
				'toggle-bibliography-panel',
				handleTogglePanel,
			);
			document.removeEventListener('toggle-lsp-panel', handleTogglePanel);
		};
	}, []);

	useEffect(() => {
		const handleBibFileOpened = (event: Event) => {
			const { filePath } = (event as CustomEvent).detail;
			setSelectedBibFileFromEditor(filePath);
		};

		document.addEventListener('bib-file-opened', handleBibFileOpened);
		return () => {
			document.removeEventListener('bib-file-opened', handleBibFileOpened);
		};
	}, [setSelectedBibFileFromEditor]);

	useEffect(() => {
		if (availableProviders.length === 0) return;
		availableProviders.forEach((provider) => {
			const enabledSetting = getSetting(`${provider.id}-enable`);
			const isEnabled = (enabledSetting?.value as boolean) ?? true;
			const serverUrlSetting = getSetting(`${provider.id}-server-url`);
			const url = (serverUrlSetting?.value as string) || '';

			if (!isEnabled) {
				genericLSPService.updateConfig(provider.id, { enabled: false });
			}
			if (url && provider.updateServerUrl) {
				provider.updateServerUrl(url);
			}

			const currentStatus = genericLSPService.getConnectionStatus(provider.id);
			if (isEnabled && currentStatus === 'disconnected') {
				genericLSPService.updateConfig(provider.id, { enabled: true });
			} else if (!isEnabled && currentStatus !== 'disconnected') {
				genericLSPService.updateConfig(provider.id, { enabled: false });
			}

			const searchModeSetting = getSetting(`${provider.id}-search-mode`);
			if (searchModeSetting?.value) {
				(provider as any).searchMode = searchModeSetting.value as
					| 'instant'
					| 'on-demand';
			}
		});
	}, [availableProviders, getSetting]);

	useEffect(() => {
		const unsubscribe = genericLSPService.onStatusChange(
			(configId, _status) => {
				if (configId === selectedProvider || selectedProvider === 'all') {
					setAvailableProviders([
						...pluginRegistry.getAllBibliographyPlugins(),
					]);
				}
			},
		);
		return unsubscribe;
	}, [selectedProvider]);

	const fetchLocalEntries = useCallback(async () => {
		const result = await getLocalEntriesAsync();
		setLocalEntries(result);
	}, [getLocalEntriesAsync]);

	// A .bib edited (in the editor, or by a collaborator): its entries again,
	// so that what differs from the reference manager shows.
	useEffect(() => {
		let timer: number | undefined;
		const handleContentChanged = (event: Event) => {
			const { filePath } = (event as CustomEvent<FileStorageChange>).detail;
			if (!filePath?.toLowerCase().endsWith('.bib')) return;
			window.clearTimeout(timer);
			timer = window.setTimeout(() => void fetchLocalEntries(), 800);
		};
		document.addEventListener('file-content-changed', handleContentChanged);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener(
				'file-content-changed',
				handleContentChanged,
			);
		};
	}, [fetchLocalEntries]);

	/** Forgets the reference manager's entries, those on their way included. */
	const clearExternalEntries = useCallback(() => {
		externalRequestRef.current++;
		setExternalEntries([]);
		setLibraryLoaded(false);
		setIsLoading(false);
	}, []);

	const fetchExternalEntries = useCallback(
		async (query?: string) => {
			const provider = currentProviderRef.current;
			if (
				!provider ||
				selectedProvider === 'local' ||
				provider.getConnectionStatus() !== 'connected'
			) {
				clearExternalEntries();
				return;
			}

			const request = ++externalRequestRef.current;
			setIsLoading(true);
			try {
				const local = await getLocalEntriesAsync();
				const bibEntries = await provider.getBibliographyEntries(
					query ?? '',
					local,
					maxCompletions,
				);
				if (request !== externalRequestRef.current) return;
				setExternalEntries(
					bibEntries.map((entry: any) => ({
						...entry,
						source: 'external' as const,
						isImported: false,
					})),
				);
				// One that could not be read answers with no entry, and says so.
				setLibraryLoaded(provider.getConnectionStatus() === 'connected');
			} catch (error) {
				moduleLog.error('Error fetching external entries:', error);
				if (request !== externalRequestRef.current) return;
				setExternalEntries([]);
				setLibraryLoaded(false);
			} finally {
				if (request === externalRequestRef.current) setIsLoading(false);
			}
		},
		[
			selectedProvider,
			getLocalEntriesAsync,
			maxCompletions,
			clearExternalEntries,
		],
	);

	const triggerSearch = useCallback(() => {
		fetchExternalEntries(searchQueryRef.current);
	}, [fetchExternalEntries]);

	// This only fires for providers that explicitly declare searchMode: 'instant'.
	// On-demand providers are excluded, so typing never triggers a fetch for them.
	useEffect(() => {
		const provider = currentProviderRef.current;
		if (!provider || provider.searchMode !== 'instant') return;
		if (!searchQuery.trim()) return;

		const timer = setTimeout(() => {
			fetchExternalEntries(searchQuery);
		}, 400);

		return () => clearTimeout(timer);
	}, [searchQuery, fetchExternalEntries]);

	const fetchAllEntries = useCallback(async () => {
		if (selectedProvider !== 'all') return;
		const providers = availableProviders.filter(
			(p) => p.getConnectionStatus() === 'connected',
		);
		if (providers.length === 0) {
			clearExternalEntries();
			return;
		}

		const request = ++externalRequestRef.current;
		setLibraryLoaded(false);
		setIsLoading(true);
		try {
			const local = await getLocalEntriesAsync();
			const allExternal: BibEntry[] = [];
			for (const provider of providers) {
				try {
					const bibEntries = await provider.getBibliographyEntries(
						'',
						local,
						maxCompletions,
					);
					allExternal.push(
						...bibEntries.map((entry: any) => ({
							...entry,
							source: 'external' as const,
							isImported: false,
							providerId: provider.id,
							providerName: provider.name,
						})),
					);
				} catch (error) {
					moduleLog.error(`Error from ${provider.name}:`, error);
				}
			}
			if (request === externalRequestRef.current) {
				setExternalEntries(allExternal);
			}
		} finally {
			if (request === externalRequestRef.current) setIsLoading(false);
		}
	}, [
		availableProviders,
		selectedProvider,
		getLocalEntriesAsync,
		maxCompletions,
		clearExternalEntries,
	]);

	const copies = useMemo(() => indexCopies(externalEntries), [externalEntries]);

	/** The reference manager's copy of a local entry (bibliographyCopies). */
	const copyOf = useCallback(
		(entry: BibEntry): BibEntry | undefined =>
			entry.source === 'local' ? copies.of(entry) : undefined,
		[copies],
	);

	const remoteIdOf = useCallback(
		(entry: BibEntry): string | undefined => copyOf(entry)?.remoteId,
		[copyOf],
	);

	const [differences, setDifferences] = useState<Record<
		string,
		BibDifference
	> | null>(null);

	const differencesOf = useCallback(
		(entry: BibEntry): BibDifference | null => {
			const remoteId = remoteIdOf(entry);
			return remoteId && differences ? (differences[remoteId] ?? null) : null;
		},
		[remoteIdOf, differences],
	);

	/** Whether updating the entry from its copy would change it: unknown
	 * (null) counts as yes, as before comparisons. */
	const updateWouldChange = useCallback(
		(entry: BibEntry) => {
			const difference = differencesOf(entry);
			return (
				!difference ||
				difference.changed.length > 0 ||
				difference.missing.length > 0
			);
		},
		[differencesOf],
	);

	/** Entries as their files have them now, @string macros replaced. */
	const readEntryData = useCallback(
		async (entries: BibEntry[]): Promise<BibExportEntry[]> => {
			const files = new Map<string, ReturnType<typeof parseBibDocument>>();
			const data: BibExportEntry[] = [];
			for (const entry of entries) {
				const file = entry.filePath as string;
				if (!files.has(file)) {
					const text = await bibliographyImportService.readFile(file);
					files.set(file, parseBibDocument(text ?? ''));
				}
				const bib = files.get(file);
				const written = bib?.entries.find(
					(candidate) => candidate.key === entry.key && !candidate.error,
				);
				const fields: Record<string, string> = {};
				if (bib && written) {
					for (const field of written.fields) {
						fields[field.name.toLowerCase()] = fieldText(bib, field);
					}
				} else {
					Object.assign(fields, entry.fields);
				}
				data.push({
					key: entry.key,
					type: (written?.type ?? entry.entryType).toLowerCase(),
					fields,
				});
			}
			return data;
		},
		[],
	);

	// Linked entries compared with their copies, when the provider can.
	useEffect(() => {
		const provider = currentProvider;
		if (
			!provider?.compareEntries ||
			provider.getConnectionStatus() !== 'connected'
		) {
			setDifferences(null);
			return;
		}
		let cancelled = false;
		const timer = window.setTimeout(async () => {
			try {
				const linked = localEntries.flatMap((entry) => {
					const remoteId = remoteIdOf(entry);
					return remoteId && entry.filePath ? [{ entry, remoteId }] : [];
				});
				const data = await readEntryData(linked.map((link) => link.entry));
				const result = await provider.compareEntries?.(
					data.map((entry, index) => ({
						...entry,
						remoteId: linked[index].remoteId,
					})),
				);
				if (!cancelled) setDifferences(result ?? null);
			} catch (error) {
				moduleLog.warn('Could not compare entries:', error);
			}
		}, 300);
		return () => {
			cancelled = true;
			window.clearTimeout(timer);
		};
	}, [localEntries, remoteIdOf, readEntryData, currentProvider]);

	const importAllExternal = useCallback(async () => {
		if (!targetBibFile || isBulkOperating) return;
		setIsBulkOperating(true);
		try {
			const toImport = entries.filter(
				(e) => e.source === 'external' && !e.isImported,
			);
			await bibliographyImportService.batchImport(
				targetBibFile,
				toImport.map((e) => ({
					entryKey: e.key,
					rawEntry: e.rawEntry,
					remoteId: e.remoteId,
				})),
				duplicateHandling as any,
			);
			await fetchLocalEntries();
		} finally {
			setIsBulkOperating(false);
		}
	}, [
		entries,
		targetBibFile,
		duplicateHandling,
		isBulkOperating,
		fetchLocalEntries,
	]);

	const updateAllLocal = useCallback(async () => {
		if (isBulkOperating) return;
		setIsBulkOperating(true);
		try {
			const byFile = new Map<
				string,
				Array<{ entryKey: string; rawEntry: string; remoteId?: string }>
			>();
			for (const entry of localEntries) {
				const remoteEntry = copyOf(entry);
				if (remoteEntry && entry.filePath && updateWouldChange(entry)) {
					if (!byFile.has(entry.filePath)) byFile.set(entry.filePath, []);
					byFile.get(entry.filePath)!.push({
						entryKey: remoteEntry.key,
						rawEntry: remoteEntry.rawEntry,
						remoteId: remoteEntry.remoteId || entry.remoteId,
					});
				}
			}
			await Promise.all(
				Array.from(byFile.entries()).map(([filePath, updates]) =>
					bibliographyImportService.batchUpdate(filePath, updates),
				),
			);
			await fetchLocalEntries();
		} finally {
			setIsBulkOperating(false);
		}
	}, [
		localEntries,
		copyOf,
		isBulkOperating,
		fetchLocalEntries,
		updateWouldChange,
	]);

	const toggleEntrySelection = useCallback((key: string) => {
		setSelectedEntryKeys((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});
	}, []);

	const selectAllVisible = useCallback(() => {
		setSelectedEntryKeys(new Set(filteredEntries.map((e) => e.key)));
	}, [filteredEntries]);

	const clearSelection = useCallback(() => {
		setSelectedEntryKeys(new Set());
	}, []);

	const mergeEntries = useCallback(() => {
		if (selectedProvider === 'local') {
			setEntries(localEntries);
		} else {
			const localKeys = new Set(localEntries.map((e) => e.key));
			const localRemoteIds = new Set(
				localEntries.map((e) => e.remoteId).filter(Boolean),
			);

			const updated = externalEntries.map((e) => ({
				...e,
				isImported:
					localKeys.has(e.key) ||
					!!(e.remoteId && localRemoteIds.has(e.remoteId)),
			}));

			if (selectedProvider === 'all' || sourceFilter === 'synced-external') {
				setEntries([...localEntries, ...updated]);
			} else {
				setEntries([...localEntries, ...updated.filter((e) => !e.isImported)]);
			}
		}
	}, [selectedProvider, localEntries, externalEntries, sourceFilter]);

	useEffect(() => {
		mergeEntries();
	}, [mergeEntries]);

	useEffect(() => {
		let result = [...entries];

		if (selectedCollection !== 'all') {
			result = result.filter(
				(e) =>
					e.fields?.collection === selectedCollection ||
					e.fields?.groups
						?.split(',')
						.map((g: string) => g.trim())
						.includes(selectedCollection),
			);
		}

		if (entryTypeFilter !== 'all') {
			result = result.filter(
				(e) => e.entryType.toLowerCase() === entryTypeFilter,
			);
		}

		if (sourceFilter === 'synced') {
			result = result.filter((e) => copyOf(e));
		} else if (sourceFilter === 'synced-external') {
			result = result.filter(
				(e) => copyOf(e) || (e.source === 'external' && !e.isImported),
			);
		} else if (sourceFilter !== 'all') {
			result = result.filter((e) => e.source === sourceFilter);
		}

		if (searchQuery.trim() && currentProvider?.searchMode !== 'on-demand') {
			const q = searchQuery.toLowerCase();
			result = result.filter(
				(entry) =>
					entry.key.toLowerCase().includes(q) ||
					entry.entryType.toLowerCase().includes(q) ||
					Object.values(entry.fields).some((v) => v.toLowerCase().includes(q)),
			);
		}

		result.sort((a, b) => {
			let aVal = '';
			let bVal = '';
			switch (sortField) {
				case 'title':
					aVal = a.fields.title || '';
					bVal = b.fields.title || '';
					break;
				case 'author':
					aVal = a.fields.author || '';
					bVal = b.fields.author || '';
					break;
				case 'year':
					aVal = a.fields.year || '0';
					bVal = b.fields.year || '0';
					break;
				default:
					aVal = a.key;
					bVal = b.key;
			}
			const cmp = aVal.localeCompare(bVal);
			return sortOrder === 'asc' ? cmp : -cmp;
		});

		setFilteredEntries(result);
	}, [
		searchQuery,
		entries,
		entryTypeFilter,
		sourceFilter,
		selectedCollection,
		sortField,
		sortOrder,
		currentProvider,
		copyOf,
	]);

	useEffect(() => {
		const handleBibFilesUpdate = (bibFiles: FileNode[]) => {
			setAvailableBibFiles(
				bibFiles.map((f) => ({ path: f.path, name: f.name, id: f.id })),
			);
		};
		filePathCacheService.onBibliographyFilesUpdate(handleBibFilesUpdate);
		return () => {
			filePathCacheService.offBibliographyFilesUpdate(handleBibFilesUpdate);
		};
	}, []);

	useEffect(() => {
		if (!currentProvider || availableBibFiles.length === 0) return;

		const projectId = currentProjectId();
		const saved = getTargetFile(currentProvider.id, projectId);

		if (saved && availableBibFiles.some((f) => f.path === saved)) {
			setTargetBibFile(saved);
		}
	}, [currentProvider, availableBibFiles, getTargetFile]);

	useEffect(() => {
		if (selectedProvider === 'local') {
			fetchLocalEntries();
			clearExternalEntries();
			return;
		}
		if (selectedProvider === 'all') {
			fetchLocalEntries();
			fetchAllEntries();
			return;
		}

		fetchLocalEntries();

		if (!currentProvider) return;

		if (currentProvider.getConnectionStatus() === 'connected') {
			fetchExternalEntries();
			return;
		}

		let retryCount = 0;
		const retryInterval = setInterval(() => {
			if (!currentProviderRef.current) return;
			if (currentProviderRef.current.getConnectionStatus() === 'connected') {
				fetchExternalEntries();
				clearInterval(retryInterval);
			} else if (retryCount >= 30) {
				clearInterval(retryInterval);
			}
			retryCount++;
		}, 1000);
		return () => clearInterval(retryInterval);
	}, [
		currentProvider,
		selectedProvider,
		fetchLocalEntries,
		fetchExternalEntries,
		fetchAllEntries,
		clearExternalEntries,
	]);

	useEffect(() => {
		const initializeFiles = async () => {
			await refreshAvailableFiles();
			await filePathCacheService.updateCache();
		};
		initializeFiles();
	}, [refreshAvailableFiles]);

	/* biome-ignore lint/correctness/useExhaustiveDependencies: selectedProvider is the trigger; clearSelection is stable (useCallback []). */
	useEffect(() => {
		setIsMultiSelectMode(false);
		clearSelection();
	}, [selectedProvider]);

	const handleRefresh = async () => {
		setIsRefreshing(true);
		try {
			if (selectedProvider === 'local') {
				await fetchLocalEntries();
			} else if (selectedProvider === 'all') {
				availableProviders.forEach((p) => {
					genericLSPService.reconnect(p.id);
				});
				await fetchLocalEntries();
				await fetchAllEntries();
			} else if (currentProvider) {
				genericLSPService.reconnect(currentProvider.id);
				await fetchLocalEntries();
				await fetchExternalEntries();
			}
		} finally {
			setIsRefreshing(false);
		}
	};

	const handleProviderSelect = (providerId: string | 'all' | 'local') => {
		setSelectedProvider(providerId);
		setShowDropdown(false);
		setActiveTab('list');
		setSelectedItem(null);
		setSearchQuery('');
		setEntries([]);
		setLocalEntries([]);
		clearExternalEntries();
		setFilteredEntries([]);
		if (providerId !== 'local') setTargetBibFile('');
		loadFilterState(providerId);
	};

	const handleItemSelect = (item: any) => {
		setSelectedItem(item);
		setActiveTab('detail');
	};

	const handleBackToList = () => {
		setActiveTab('list');
		setSelectedItem(null);
	};

	const handleEntryClick = (entry: BibEntry) => {
		if (isMultiSelectMode) {
			toggleEntrySelection(entry.key);
			return;
		}
		if (entry.source === 'external' && !entry.isImported) {
			if (autoImport) {
				handleImportEntry(entry);
			}
			return;
		}
		handleItemSelect({
			key: entry.key,
			entryType: entry.entryType,
			fields: entry.fields,
			rawEntry: entry.rawEntry,
			title: entry.fields.title || '',
			authors: entry.fields.author ? [entry.fields.author] : [],
			year: entry.fields.year || '',
			journal: entry.fields.journal || entry.fields.booktitle || '',
		});
		if (currentProvider) {
			document.dispatchEvent(
				new CustomEvent(`${currentProvider.id}-citation-selected`, {
					detail: { citationKey: entry.key },
				}),
			);
		}
	};

	const handleImportEntry = async (entry: BibEntry) => {
		if (!targetBibFile || !currentProvider || importingEntries.has(entry.key))
			return;

		setImportingEntries((prev) => new Set(prev).add(entry.key));

		try {
			await bibliographyImportService.batchImport(
				targetBibFile,
				[
					{
						entryKey: entry.key,
						rawEntry: entry.rawEntry,
						remoteId: entry.remoteId,
					},
				],
				duplicateHandling as 'keep-local' | 'replace' | 'rename' | 'ask',
			);
			await fetchLocalEntries();
			document.dispatchEvent(new CustomEvent('refresh-file-tree'));
		} catch (error) {
			moduleLog.error('Error importing entry:', error);
		} finally {
			setImportingEntries((prev) => {
				const s = new Set(prev);
				s.delete(entry.key);
				return s;
			});
		}
	};

	const handleDeleteEntry = useCallback(
		async (entry: BibEntry) => {
			if (entry.source !== 'local' || !entry.filePath) return;

			try {
				await bibliographyImportService.batchDelete(entry.filePath, [
					{ entryKey: entry.key, remoteId: entry.remoteId },
				]);
				await fetchLocalEntries();
				document.dispatchEvent(new CustomEvent('refresh-file-tree'));
			} catch (error) {
				moduleLog.error('Error deleting entry:', error);
			}
		},
		[fetchLocalEntries],
	);

	const handleUpdateEntry = useCallback(
		async (entry: BibEntry, remoteEntry: BibEntry) => {
			if (!entry.filePath) return;

			try {
				await bibliographyImportService.batchUpdate(entry.filePath, [
					{
						entryKey: remoteEntry.key,
						rawEntry: remoteEntry.rawEntry,
						remoteId: remoteEntry.remoteId || entry.remoteId,
					},
				]);
				await fetchLocalEntries();
				document.dispatchEvent(new CustomEvent('refresh-file-tree'));
			} catch (error) {
				moduleLog.error('Error updating entry:', error);
			}
		},
		[fetchLocalEntries],
	);

	const deleteSelectedEntries = useCallback(async () => {
		if (isBulkOperating) return;
		setIsBulkOperating(true);
		try {
			const byFile = new Map<
				string,
				Array<{ entryKey: string; remoteId?: string }>
			>();
			for (const entry of filteredEntries) {
				if (
					!selectedEntryKeys.has(entry.key) ||
					entry.source !== 'local' ||
					!entry.filePath
				)
					continue;
				if (!byFile.has(entry.filePath)) byFile.set(entry.filePath, []);
				byFile
					.get(entry.filePath)!
					.push({ entryKey: entry.key, remoteId: entry.remoteId });
			}
			await Promise.all(
				Array.from(byFile.entries()).map(([filePath, entries]) =>
					bibliographyImportService.batchDelete(filePath, entries),
				),
			);
			await fetchLocalEntries();
		} finally {
			setIsBulkOperating(false);
			clearSelection();
		}
	}, [
		filteredEntries,
		selectedEntryKeys,
		isBulkOperating,
		fetchLocalEntries,
		clearSelection,
	]);

	const importSelectedEntries = useCallback(async () => {
		if (!targetBibFile || isBulkOperating) return;
		setIsBulkOperating(true);
		try {
			const toImport = filteredEntries.filter(
				(e) =>
					selectedEntryKeys.has(e.key) &&
					e.source === 'external' &&
					!e.isImported,
			);
			await bibliographyImportService.batchImport(
				targetBibFile,
				toImport.map((e) => ({
					entryKey: e.key,
					rawEntry: e.rawEntry,
					remoteId: e.remoteId,
				})),
				duplicateHandling as any,
			);
			await fetchLocalEntries();
		} finally {
			setIsBulkOperating(false);
			clearSelection();
		}
	}, [
		filteredEntries,
		selectedEntryKeys,
		targetBibFile,
		duplicateHandling,
		isBulkOperating,
		fetchLocalEntries,
		clearSelection,
	]);

	const updateSelectedEntries = useCallback(async () => {
		if (isBulkOperating) return;
		setIsBulkOperating(true);
		try {
			const byFile = new Map<
				string,
				Array<{ entryKey: string; rawEntry: string; remoteId?: string }>
			>();
			for (const entry of filteredEntries) {
				if (
					!selectedEntryKeys.has(entry.key) ||
					entry.source !== 'local' ||
					!entry.filePath
				)
					continue;
				const remoteEntry = copyOf(entry);
				if (!remoteEntry || !updateWouldChange(entry)) continue;
				if (!byFile.has(entry.filePath)) byFile.set(entry.filePath, []);
				byFile.get(entry.filePath)!.push({
					entryKey: remoteEntry.key,
					rawEntry: remoteEntry.rawEntry,
					remoteId: remoteEntry.remoteId || entry.remoteId,
				});
			}
			await Promise.all(
				Array.from(byFile.entries()).map(([filePath, updates]) =>
					bibliographyImportService.batchUpdate(filePath, updates),
				),
			);
			await fetchLocalEntries();
		} finally {
			setIsBulkOperating(false);
			clearSelection();
		}
	}, [
		filteredEntries,
		selectedEntryKeys,
		copyOf,
		isBulkOperating,
		fetchLocalEntries,
		clearSelection,
		updateWouldChange,
	]);

	const canExport =
		Boolean(currentProvider?.exportEntries) &&
		currentProvider?.getConnectionStatus() === 'connected' &&
		libraryLoaded;

	const isExportable = useCallback(
		(entry: BibEntry) =>
			libraryLoaded &&
			entry.source === 'local' &&
			Boolean(entry.filePath) &&
			!remoteIdOf(entry),
		[libraryLoaded, remoteIdOf],
	);

	const canSendChanges = canExport && Boolean(currentProvider?.pushEntries);

	/**
	 * Sends entries: those the reference manager lacks are added, then
	 * linked to their copies (remote-id), as an imported entry is; one it
	 * has under the same DOI is linked without being sent again. Linked
	 * entries that differ from their copies give them their changes.
	 */
	const sendEntries = useCallback(
		async (entries: BibEntry[]) => {
			const provider = currentProviderRef.current;
			if (!provider?.exportEntries || !libraryLoaded || isBulkOperating) return;
			const seen = new Set<string>();
			const candidates = entries.filter((entry) => {
				if (!isExportable(entry) || seen.has(entry.key)) return false;
				seen.add(entry.key);
				return true;
			});
			const changed = provider.pushEntries
				? entries.filter(
						(entry) => (differencesOf(entry)?.changed.length ?? 0) > 0,
					)
				: [];
			if (candidates.length === 0 && changed.length === 0) return;

			setIsBulkOperating(true);
			const operationId = `bibliography-export-${provider.id}`;
			notificationService.showLoading(
				t('Sending to {provider}…', { provider: provider.name }),
				operationId,
			);
			try {
				const doiOf = (value: string | undefined) =>
					value ? cleanDoi(value).toLowerCase() : '';
				const byDoi = new Map<string, string>();
				for (const ext of externalEntries) {
					const doi = doiOf(ext.fields?.doi);
					if (doi && ext.remoteId) byDoi.set(doi, ext.remoteId);
				}
				const links = new Map<
					string,
					Array<{ entryKey: string; remoteId: string }>
				>();
				const link = (entry: BibEntry, remoteId: string) => {
					const file = entry.filePath as string;
					if (!links.has(file)) links.set(file, []);
					links.get(file)?.push({ entryKey: entry.key, remoteId });
				};

				const fresh: BibEntry[] = [];
				const linkedByDoi: string[] = [];
				for (const entry of candidates) {
					const remoteId = byDoi.get(doiOf(entry.fields.doi));
					if (remoteId) {
						link(entry, remoteId);
						linkedByDoi.push(remoteId);
					} else fresh.push(entry);
				}

				const options: BibExportOptions = { alsoFile: linkedByDoi };
				const sent: BibExportResult =
					fresh.length > 0 || linkedByDoi.length > 0
						? await provider.exportEntries(await readEntryData(fresh), options)
						: { exported: [], failed: [] };
				if (sent.error) {
					notificationService.showError(sent.error, { operationId });
					return;
				}
				const byKey = new Map(fresh.map((entry) => [entry.key, entry]));
				for (const { key, remoteId } of sent.exported) {
					const entry = byKey.get(key);
					if (entry) link(entry, remoteId);
				}
				for (const [file, fileLinks] of links) {
					await bibliographyImportService.setRemoteIds(file, fileLinks);
				}

				let pushed: BibExportResult = { exported: [], failed: [] };
				if (changed.length > 0 && provider.pushEntries) {
					const data = await readEntryData(changed);
					pushed = await provider.pushEntries(
						data.map((entry, index) => ({
							...entry,
							remoteId: remoteIdOf(changed[index]) as string,
						})),
					);
					if (pushed.error) {
						notificationService.showError(pushed.error, { operationId });
						return;
					}
				}

				const said: string[] = [];
				if (sent.exported.length > 0) {
					said.push(
						t('{count} entries sent to {provider}.', {
							count: sent.exported.length,
							provider: provider.name,
						}),
					);
				}
				if (linkedByDoi.length > 0) {
					said.push(
						t(
							'{count} entries were already there, under the same DOI: they are now linked to it.',
							{ count: linkedByDoi.length },
						),
					);
				}
				if (pushed.exported.length > 0) {
					said.push(
						t('{count} entries changed in {provider}.', {
							count: pushed.exported.length,
							provider: provider.name,
						}),
					);
				}
				if (said.length > 0) {
					notificationService.showSuccess(said.join(' '), { operationId });
				}
				const failed = [...sent.failed, ...pushed.failed];
				if (failed.length > 0) {
					notificationService.showError(
						t('{provider} did not take {count} entries ({keys}): {reason}', {
							provider: provider.name,
							count: failed.length,
							keys: failed
								.slice(0, 3)
								.map((failure) => failure.key)
								.join(', '),
							reason: failed[0].message,
						}),
						said.length > 0 ? {} : { operationId },
					);
				} else if (said.length === 0) {
					notificationService.showSuccess(
						t('{provider} already has all of it.', {
							provider: provider.name,
						}),
						{ operationId },
					);
				}
				await fetchLocalEntries();
				await fetchExternalEntries();
			} catch (error) {
				moduleLog.error('Error sending entries:', error);
				notificationService.showError(
					t('Sending to {provider} failed.', { provider: provider.name }),
					{ operationId },
				);
			} finally {
				setIsBulkOperating(false);
			}
		},
		[
			libraryLoaded,
			isBulkOperating,
			isExportable,
			differencesOf,
			externalEntries,
			readEntryData,
			remoteIdOf,
			fetchLocalEntries,
			fetchExternalEntries,
		],
	);

	const handleTargetFileChange = async (newValue: string) => {
		if (newValue === 'CREATE_NEW') {
			const created = await createNewBibFile();
			if (created) {
				setTargetBibFile(created);
				if (currentProvider)
					setTargetFileProperty(
						currentProvider.id,
						created,
						currentProjectId(),
					);
				document.dispatchEvent(new CustomEvent('refresh-file-tree'));
			}
		} else {
			setTargetBibFile(newValue);
			if (currentProvider)
				setTargetFileProperty(currentProvider.id, newValue, currentProjectId());
		}
	};

	const getConnectionStatus = () => {
		if (selectedProvider === 'local') return 'connected';
		if (selectedProvider === 'all') {
			const connected = availableProviders.filter(
				(p) => p.getConnectionStatus() === 'connected',
			).length;
			if (availableProviders.length === 0) return 'disconnected';
			if (connected === availableProviders.length) return 'connected';
			if (connected > 0) return 'connecting';
			return 'disconnected';
		}
		return currentProvider?.getConnectionStatus() || 'disconnected';
	};

	const getStatusColor = () => {
		const status = getConnectionStatus();
		switch (status) {
			case 'connected':
				return '#28a745';
			case 'connecting':
				return '#ffc107';
			case 'error':
				return '#dc3545';
			default:
				return '#666';
		}
	};

	const contextValue: BibliographyContextType = {
		showPanel,
		setShowPanel,
		activeTab,
		setActiveTab,
		selectedProvider,
		setSelectedProvider,
		availableProviders,
		selectedItem,
		setSelectedItem,
		showDropdown,
		setShowDropdown,
		isRefreshing,
		searchQuery,
		setSearchQuery,
		entries,
		localEntries,
		externalEntries,
		filteredEntries,
		availableBibFiles,
		targetBibFile,
		setTargetBibFile,
		isLoading,
		importingEntries,
		currentProvider,
		citationStyle,
		maxCompletions,
		autoImport,
		duplicateHandling,
		showToolbar,
		setShowToolbar: handleSetShowToolbar,
		sortField,
		setSortField: handleSetSortField,
		sortOrder,
		setSortOrder: handleSetSortOrder,
		entryTypeFilter,
		setEntryTypeFilter: handleSetEntryTypeFilter,
		sourceFilter,
		setSourceFilter: handleSetSourceFilter,
		selectedCollection,
		setSelectedCollection: handleSetSelectedCollection,
		availableCollections,
		isMultiSelectMode,
		setIsMultiSelectMode,
		selectedEntryKeys,
		toggleEntrySelection,
		selectAllVisible,
		clearSelection,
		importSelectedEntries,
		updateSelectedEntries,
		deleteSelectedEntries,
		isBulkOperating,
		copyOf,
		canExport,
		isExportable,
		differencesOf,
		canSendChanges,
		sendEntries,
		triggerSearch,
		handleRefresh,
		handleProviderSelect,
		handleItemSelect,
		handleBackToList,
		handleEntryClick,
		handleImportEntry,
		handleTargetFileChange,
		createNewBibFile,
		getConnectionStatus,
		getStatusColor,
		getTargetFile,
		setTargetFile: setTargetFileProperty,
		getAvailableFiles,
		refreshAvailableFiles,
		getLocalEntries: getLocalEntriesAsync,
		isImporting: isImportingEntry,
		setSelectedBibFileFromEditor,
		handleDeleteEntry,
		handleUpdateEntry,
		importAllExternal,
		updateAllLocal,
	};

	return (
		<BibliographyContext.Provider value={contextValue}>
			{children}
		</BibliographyContext.Provider>
	);
};
