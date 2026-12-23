// extras/bibliography/zotero/ZoteroService.ts
import type { PropertiesContextType } from '@/contexts/PropertiesContext';
import type { SecretsContextType } from '@/contexts/SecretsContext';
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import type {
	BibDifference,
	BibEntry,
	BibExportEntry,
	BibExportOptions,
	BibExportResult,
	BibLinkedEntry,
} from '@/types/bibliography';
import {
	type ZoteroKeyCheck,
	type ZoteroKeyInfo,
	type ZoteroCollectionPath,
	zoteroAPIService,
} from './ZoteroAPIService';
import {
	type BibtexEntryData,
	bibtexToZotero,
	formatBibtexField,
	linkedItemType,
	type ZoteroItemData,
	type ZoteroItemSchema,
	zoteroItemType,
	zoteroToBibtex,
	zoteroUpdate,
} from './zoteroBibtex';

const moduleLog = createNamedLogger('ZoteroService');

/** Why Zotero refused a key, for the user. */
export function zoteroKeyProblem(
	check: Exclude<ZoteroKeyCheck, { ok: true }>,
): string {
	switch (check.reason) {
		case 'unknown-key':
			return t(
				'Zotero does not know this key: copy it again from zotero.org, Settings → Security.',
			);
		case 'unreachable':
			return t('Cannot reach Zotero (api.zotero.org): check your connection.');
		default:
			return zoteroServerProblem(check.status);
	}
}

const zoteroServerProblem = (status: number): string =>
	t('Zotero answered with an error ({status}): try again later.', { status });

const noWriteAccess = (libraryType: 'user' | 'group'): string =>
	libraryType === 'group'
		? t(
				'This key may not add items to this group library: on zotero.org, Settings → Security, edit the key and give it “Read/Write” access to the group.',
			)
		: t(
				'This key may not add items to your library: on zotero.org, Settings → Security, edit the key and check “Allow write access”.',
			);

const canWrite = (
	info: ZoteroKeyInfo,
	library: { libraryId: string; libraryType: 'user' | 'group' },
): boolean =>
	library.libraryType === 'group'
		? info.groupWrite === 'all' || info.groupWrite.includes(library.libraryId)
		: info.personalWrite;

const unreachable = (): string =>
	t('Cannot reach Zotero (api.zotero.org): check your connection.');

/** Why Zotero did not take a write, for the user. */
function createProblem(
	outcome: { error: string; status?: number },
	libraryType: 'user' | 'group',
): string {
	if (outcome.status === 0) return unreachable();
	if (outcome.status === 403) return noWriteAccess(libraryType);
	if (outcome.status === 404) {
		return t('Zotero no longer has this entry: send it again as a new one.');
	}
	if (outcome.status === 412) {
		return t(
			"Zotero's copy changed since it was read: refresh the list, then send again.",
		);
	}
	if (outcome.status) return zoteroServerProblem(outcome.status);
	return outcome.error || t('Zotero did not add this entry.');
}

/** A Zotero item as the library listing gives it. */
interface ZoteroItem {
	key: string;
	version: number;
	data: ZoteroItemData;
}

type LibraryRef = { libraryId: string; libraryType: 'user' | 'group' };

class ZoteroService {
	private secretsContext: SecretsContextType | null = null;
	private propertiesContext: PropertiesContextType | null = null;
	/** The library's items as last read, by key: what linked entries are
	 * compared with, and the versions their changes are written over. */
	private items = new Map<string, ZoteroItem>();
	private connectionStatus:
		| 'connected'
		| 'connecting'
		| 'disconnected'
		| 'error' = 'disconnected';
	private statusListeners: Array<
		(status: 'connected' | 'connecting' | 'disconnected' | 'error') => void
	> = [];

	setSecretsContext(secretsContext: SecretsContextType): void {
		this.secretsContext = secretsContext;
	}

	setPropertiesContext(propertiesContext: PropertiesContextType): void {
		this.propertiesContext = propertiesContext;
	}

	getConnectionStatus(): 'connected' | 'connecting' | 'disconnected' | 'error' {
		return this.connectionStatus;
	}

	addStatusListener(
		listener: (
			status: 'connected' | 'connecting' | 'disconnected' | 'error',
		) => void,
	): () => void {
		this.statusListeners.push(listener);
		return () => {
			this.statusListeners = this.statusListeners.filter((l) => l !== listener);
		};
	}

	private notifyStatusListeners(): void {
		this.statusListeners.forEach((listener) => {
			listener(this.connectionStatus);
		});
	}

	async connect(
		apiKey: string,
		userId: string,
		libraryId: string,
		libraryType: 'user' | 'group',
		projectId?: string,
	): Promise<void> {
		if (!this.secretsContext || !this.propertiesContext) {
			throw new Error('Contexts not initialized');
		}

		this.connectionStatus = 'connecting';
		this.notifyStatusListeners();

		try {
			await this.secretsContext.setSecret(
				'zotero-bibliography',
				'api-key',
				apiKey,
				{ scope: 'global' },
			);
			await this.secretsContext.setSecret(
				'zotero-bibliography',
				'user-id',
				userId,
				{ scope: 'global' },
			);

			const before = this.getStoredLibrary(projectId);
			if (
				before?.libraryId !== libraryId ||
				before?.libraryType !== libraryType
			) {
				// Its collections are another library's.
				this.setSendCollection('', projectId);
			}
			this.setChoice('zotero-library-id', libraryId, projectId);
			this.setChoice('zotero-library-type', libraryType, projectId);

			this.connectionStatus = 'connected';
			this.notifyStatusListeners();
		} catch (error) {
			moduleLog.error('Error connecting:', error);
			this.connectionStatus = 'error';
			this.notifyStatusListeners();
			throw error;
		}
	}

	async autoConnect(projectId?: string): Promise<void> {
		const credentials = await this.getStoredCredentials();
		if (!credentials) return;

		const library = this.getStoredLibrary(projectId);
		if (!library) return;

		try {
			this.connectionStatus = 'connecting';
			this.notifyStatusListeners();

			const reachable = await zoteroAPIService.canReadLibrary(
				credentials.apiKey,
				library.libraryType,
				library.libraryId,
			);

			this.connectionStatus = reachable ? 'connected' : 'error';
			this.notifyStatusListeners();
		} catch {
			this.connectionStatus = 'error';
			this.notifyStatusListeners();
		}
	}

	async disconnect(projectId?: string): Promise<void> {
		if (!this.secretsContext || !this.propertiesContext) return;

		await this.secretsContext.removeSecret('zotero-bibliography', 'api-key', {
			scope: 'global',
		});
		await this.secretsContext.removeSecret('zotero-bibliography', 'user-id', {
			scope: 'global',
		});

		// Here, and what projects without a choice of their own use.
		for (const project of new Set([projectId, undefined])) {
			this.setChoice('zotero-library-id', '', project);
			this.setChoice('zotero-library-type', '', project);
			this.setSendCollection('', project);
		}

		this.connectionStatus = 'disconnected';
		this.notifyStatusListeners();
	}

	async hasStoredCredentials(): Promise<boolean> {
		if (!this.secretsContext) return false;

		const hasApiKey = this.secretsContext.hasSecret(
			'zotero-bibliography',
			'api-key',
			{ scope: 'global' },
		);
		const hasUserId = this.secretsContext.hasSecret(
			'zotero-bibliography',
			'user-id',
			{ scope: 'global' },
		);

		return hasApiKey && hasUserId;
	}

	async getStoredCredentials(): Promise<{
		apiKey: string;
		userId: string;
	} | null> {
		if (!this.secretsContext) return null;

		try {
			const apiKeySecret = await this.secretsContext.getSecret(
				'zotero-bibliography',
				'api-key',
				{ scope: 'global' },
			);
			const userIdSecret = await this.secretsContext.getSecret(
				'zotero-bibliography',
				'user-id',
				{ scope: 'global' },
			);

			if (!apiKeySecret?.value || !userIdSecret?.value) return null;

			return {
				apiKey: apiKeySecret.value,
				userId: userIdSecret.value,
			};
		} catch (error) {
			moduleLog.error('Error retrieving credentials:', error);
			return null;
		}
	}

	/**
	 * What the project chose, its library or its collection. A project that
	 * has chosen none has what was chosen for all of them at once, as every
	 * choice was until December 2026.
	 */
	private choiceOf(id: string, projectId?: string): string {
		const read = (project?: string) =>
			this.propertiesContext?.getProperty(id, {
				scope: 'project',
				projectId: project,
			});
		const own = read(projectId);
		const value = typeof own === 'string' ? own : read();
		return typeof value === 'string' ? value : '';
	}

	private setChoice(id: string, value: string, projectId?: string): void {
		this.propertiesContext?.setProperty(id, value, {
			scope: 'project',
			projectId,
		});
	}

	getStoredLibrary(
		projectId?: string,
	): { libraryId: string; libraryType: 'user' | 'group' } | null {
		const libraryId = this.choiceOf('zotero-library-id', projectId);
		if (!libraryId) return null;
		const type = this.choiceOf('zotero-library-type', projectId);
		return { libraryId, libraryType: type === 'group' ? 'group' : 'user' };
	}

	convertZoteroItemToBibEntry(
		item: { key: string; data: ZoteroItemData },
		collectionMap?: Map<string, string>,
	): BibEntry {
		const data = item.data;
		const collectionNames = (data.collections ?? [])
			.map((key) => collectionMap?.get(key))
			.filter((name): name is string => Boolean(name));
		const entry = zoteroToBibtex(data, collectionNames);
		const key = entry.key ?? this.generateCiteKey(data);
		const rawEntry = this.formatBibEntry(
			key,
			entry.type,
			entry.fields,
			item.key,
		);

		return {
			key,
			entryType: entry.type,
			fields: entry.fields,
			rawEntry,
			remoteId: item.key,
		};
	}

	private generateCiteKey(data: ZoteroItemData): string {
		let key = '';

		if (data.creators && data.creators.length > 0) {
			const firstAuthor = data.creators.find((c) => c.creatorType === 'author');
			if (firstAuthor) {
				const lastName =
					firstAuthor.lastName ||
					firstAuthor.name?.split(' ').pop() ||
					'Unknown';
				key = lastName.replace(/[^a-zA-Z]/g, '');
			}
		}

		if (!key) key = 'Unknown';

		if (data.date) {
			const yearMatch = data.date.match(/\d{4}/);
			if (yearMatch) key += yearMatch[0];
		}

		if (data.title) {
			const titleWords = data.title.split(/\s+/).filter((w) => w.length > 3);
			if (titleWords.length > 0) {
				key += titleWords[0].substring(0, 4).replace(/[^a-zA-Z]/g, '');
			}
		}

		return key;
	}

	private formatBibEntry(
		key: string,
		entryType: string,
		fields: Record<string, string>,
		remoteId?: string,
	): string {
		const allFields = { ...fields };
		if (remoteId) {
			allFields['remote-id'] = remoteId;
		}

		const fieldsString = Object.entries(allFields)
			.map(([name, text]) => formatBibtexField(name, text))
			.join(',\n');

		return `@${entryType}{${key},\n${fieldsString}\n}`;
	}

	/** The key and library to write with, once Zotero says the key may. */
	private async writeAccess(
		projectId?: string,
	): Promise<{ apiKey: string; library: LibraryRef } | { error: string }> {
		const credentials = await this.getStoredCredentials();
		const library = this.getStoredLibrary(projectId);
		if (!credentials || !library)
			return { error: t('Connect to Zotero first.') };
		const check = await zoteroAPIService.checkKey(credentials.apiKey);
		if (!check.ok) return { error: zoteroKeyProblem(check) };
		if (!canWrite(check.info, library)) {
			return { error: noWriteAccess(library.libraryType) };
		}
		return { apiKey: credentials.apiKey, library };
	}

	/** The schema of a Zotero item type, or of « document » if Zotero has no
	 * such type. Throws when Zotero cannot be reached. */
	private async schemaOf(itemType: string): Promise<ZoteroItemSchema> {
		const schema =
			(await zoteroAPIService.getItemSchema(itemType)) ??
			(await zoteroAPIService.getItemSchema('document'));
		if (!schema) throw new Error('Zotero knows no item type for it');
		return schema;
	}

	/** The collection the project's entries are sent to ('': none, the
	 * library's top). */
	getSendCollection(projectId?: string): string {
		return this.choiceOf('zotero-send-collection', projectId);
	}

	setSendCollection(collectionKey: string, projectId?: string): void {
		this.setChoice('zotero-send-collection', collectionKey, projectId);
	}

	/** The library's collections, as « Parent / Child ». */
	async getCollections(projectId?: string): Promise<ZoteroCollectionPath[]> {
		const credentials = await this.getStoredCredentials();
		const library = this.getStoredLibrary(projectId);
		if (!credentials || !library) return [];
		return zoteroAPIService.listCollections(
			credentials.apiKey,
			library.libraryType,
			library.libraryId,
		);
	}

	/** Makes a collection at the library's top: its key, or why not. */
	async createCollection(
		name: string,
		projectId?: string,
	): Promise<{ key: string } | { error: string }> {
		const access = await this.writeAccess(projectId);
		if ('error' in access) return access;
		const made = await zoteroAPIService.createCollection(
			access.apiKey,
			access.library.libraryType,
			access.library.libraryId,
			name.trim(),
		);
		return 'key' in made
			? made
			: { error: createProblem(made, access.library.libraryType) };
	}

	/**
	 * Adds entries to the project's Zotero library, each as the item its
	 * BibTeX says, in the project's collection if it has one, and tells
	 * which Zotero took (with their keys there).
	 */
	async exportEntries(
		entries: BibExportEntry[],
		options: BibExportOptions = {},
		projectId?: string,
	): Promise<BibExportResult> {
		const result: BibExportResult = { exported: [], failed: [] };
		const collectionId = this.getSendCollection(projectId);
		const also = collectionId ? (options.alsoFile ?? []) : [];
		if (entries.length === 0 && also.length === 0) return result;

		const access = await this.writeAccess(projectId);
		if ('error' in access) return { ...result, error: access.error };
		const { apiKey, library } = access;

		let items: Array<Record<string, unknown>>;
		try {
			items = await Promise.all(
				entries.map(async (entry) => {
					const item = bibtexToZotero(
						entry,
						await this.schemaOf(zoteroItemType(entry.type)),
					);
					if (collectionId) item.collections = [collectionId];
					return item;
				}),
			);
		} catch (error) {
			moduleLog.error('Error preparing Zotero items:', error);
			return { ...result, error: unreachable() };
		}

		const created = await zoteroAPIService.createItems(
			apiKey,
			library.libraryType,
			library.libraryId,
			items,
		);
		created.forEach((outcome, index) => {
			const key = entries[index].key;
			if ('key' in outcome) {
				result.exported.push({ key, remoteId: outcome.key });
			} else {
				result.failed.push({
					key,
					message: createProblem(outcome, library.libraryType),
				});
			}
		});

		// Copies Zotero had already: into the collection too.
		for (const remoteId of also) {
			const item = this.items.get(remoteId);
			const collections = item?.data.collections ?? [];
			if (!item || collections.includes(collectionId)) continue;
			const outcome = await zoteroAPIService.updateItem(
				apiKey,
				library.libraryType,
				library.libraryId,
				remoteId,
				item.version,
				{ collections: [...collections, collectionId] },
				'PATCH',
			);
			if (!('ok' in outcome)) {
				moduleLog.warn(`Could not file ${remoteId}:`, outcome);
			}
		}
		return result;
	}

	/** The change a linked entry makes to its copy, if Zotero has it. */
	private async updateOf(entry: BibLinkedEntry): Promise<{
		item: ZoteroItem;
		changed: string[];
		missing: string[];
		data: Record<string, unknown>;
	} | null> {
		const item = this.items.get(entry.remoteId);
		if (!item) return null;
		const data: BibtexEntryData = entry;
		const schema = await this.schemaOf(linkedItemType(data, item.data));
		const update = zoteroUpdate(data, item.data, schema);
		return {
			item,
			changed: update.changed,
			missing: update.missing,
			data: update.item,
		};
	}

	/** For each linked entry Zotero has, how its copy differs. */
	async compareEntries(
		entries: BibLinkedEntry[],
	): Promise<Record<string, BibDifference>> {
		const differences: Record<string, BibDifference> = {};
		for (const entry of entries) {
			try {
				const update = await this.updateOf(entry);
				if (update) {
					differences[entry.remoteId] = {
						changed: update.changed,
						missing: update.missing,
					};
				}
			} catch (error) {
				moduleLog.warn(`Could not compare ${entry.key}:`, error);
			}
		}
		return differences;
	}

	/**
	 * Gives linked entries' changes to their Zotero copies: each copy keeps
	 * what Zotero knows more, and is written only if Zotero has not changed
	 * it since it was read.
	 */
	async pushEntries(
		entries: BibLinkedEntry[],
		projectId?: string,
	): Promise<BibExportResult> {
		const result: BibExportResult = { exported: [], failed: [] };
		if (entries.length === 0) return result;
		const access = await this.writeAccess(projectId);
		if ('error' in access) return { ...result, error: access.error };
		const { apiKey, library } = access;

		for (const entry of entries) {
			let update: Awaited<ReturnType<ZoteroService['updateOf']>>;
			try {
				update = await this.updateOf(entry);
			} catch {
				result.failed.push({ key: entry.key, message: unreachable() });
				continue;
			}
			if (!update) {
				result.failed.push({
					key: entry.key,
					message: createProblem(
						{ error: '', status: 404 },
						library.libraryType,
					),
				});
				continue;
			}
			if (update.changed.length === 0) continue;
			const outcome = await zoteroAPIService.updateItem(
				apiKey,
				library.libraryType,
				library.libraryId,
				entry.remoteId,
				update.item.version,
				update.data,
			);
			if ('ok' in outcome) {
				result.exported.push({ key: entry.key, remoteId: entry.remoteId });
			} else {
				result.failed.push({
					key: entry.key,
					message: createProblem(outcome, library.libraryType),
				});
				if (outcome.status === 0 || outcome.status === 403) break;
			}
		}
		return result;
	}

	async getBibliographyEntries(projectId?: string): Promise<BibEntry[]> {
		const credentials = await this.getStoredCredentials();
		if (!credentials) {
			this.connectionStatus = 'disconnected';
			this.notifyStatusListeners();
			return [];
		}

		const library = this.getStoredLibrary(projectId);
		if (!library) {
			this.connectionStatus = 'disconnected';
			this.notifyStatusListeners();
			return [];
		}

		try {
			this.connectionStatus = 'connected';
			this.notifyStatusListeners();

			const [items, collectionMap] = await Promise.all([
				zoteroAPIService.getLibraryItems(
					credentials.apiKey,
					library.libraryType,
					library.libraryId,
				),
				zoteroAPIService.getLibraryCollections(
					credentials.apiKey,
					library.libraryType,
					library.libraryId,
				),
			]);

			this.items = new Map(
				items.map((item) => [item.key, item as unknown as ZoteroItem]),
			);
			return items.map((item) =>
				this.convertZoteroItemToBibEntry(item, collectionMap),
			);
		} catch (error) {
			moduleLog.error('Error getting bibliography entries:', error);
			this.connectionStatus = 'error';
			this.notifyStatusListeners();
			return [];
		}
	}
}

export const zoteroService = new ZoteroService();
