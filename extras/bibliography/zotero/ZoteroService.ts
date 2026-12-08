// extras/bibliography/zotero/ZoteroService.ts
import type { PropertiesContextType } from '@/contexts/PropertiesContext';
import type { SecretsContextType } from '@/contexts/SecretsContext';
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import type {
	BibEntry,
	BibExportEntry,
	BibExportResult,
} from '@/types/bibliography';
import {
	type ZoteroCreateResult,
	type ZoteroKeyCheck,
	type ZoteroKeyInfo,
	zoteroAPIService,
} from './ZoteroAPIService';
import {
	bibtexToZotero,
	formatBibtexField,
	type ZoteroItemData,
	zoteroItemType,
	zoteroToBibtex,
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

/** Why Zotero did not add an item, for the user. */
function createProblem(
	outcome: Exclude<ZoteroCreateResult, { key: string }>,
	libraryType: 'user' | 'group',
): string {
	if (outcome.status === 0) {
		return t('Cannot reach Zotero (api.zotero.org): check your connection.');
	}
	if (outcome.status === 403) return noWriteAccess(libraryType);
	if (outcome.status) return zoteroServerProblem(outcome.status);
	return outcome.error || t('Zotero did not add this entry.');
}

class ZoteroService {
	private secretsContext: SecretsContextType | null = null;
	private propertiesContext: PropertiesContextType | null = null;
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

			this.propertiesContext.setProperty('zotero-library-id', libraryId, {
				scope: 'project',
				projectId,
			});
			this.propertiesContext.setProperty('zotero-library-type', libraryType, {
				scope: 'project',
				projectId,
			});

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

		this.propertiesContext.setProperty('zotero-library-id', '', {
			scope: 'project',
			projectId,
		});
		this.propertiesContext.setProperty('zotero-library-type', '', {
			scope: 'project',
			projectId,
		});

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

	getStoredLibrary(
		projectId?: string,
	): { libraryId: string; libraryType: 'user' | 'group' } | null {
		if (!this.propertiesContext) return null;

		const libraryId = this.propertiesContext.getProperty('zotero-library-id', {
			scope: 'project',
			projectId,
		}) as string;
		const libraryType = this.propertiesContext.getProperty(
			'zotero-library-type',
			{ scope: 'project', projectId },
		) as 'user' | 'group';

		if (!libraryId) return null;

		return {
			libraryId,
			libraryType: libraryType || 'user',
		};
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

	/**
	 * Adds entries to the project's Zotero library, each as the item its
	 * BibTeX says, and tells which Zotero took (with their keys there).
	 */
	async exportEntries(
		entries: BibExportEntry[],
		projectId?: string,
	): Promise<BibExportResult> {
		const result: BibExportResult = { exported: [], failed: [] };
		if (entries.length === 0) return result;

		const credentials = await this.getStoredCredentials();
		const library = this.getStoredLibrary(projectId);
		if (!credentials || !library) {
			return { ...result, error: t('Connect to Zotero first.') };
		}
		const check = await zoteroAPIService.checkKey(credentials.apiKey);
		if (!check.ok) return { ...result, error: zoteroKeyProblem(check) };
		if (!canWrite(check.info, library)) {
			return { ...result, error: noWriteAccess(library.libraryType) };
		}

		let items: Array<Record<string, unknown>>;
		try {
			items = await Promise.all(
				entries.map(async (entry) => {
					const schema =
						(await zoteroAPIService.getItemSchema(
							zoteroItemType(entry.type),
						)) ?? (await zoteroAPIService.getItemSchema('document'));
					if (!schema) throw new Error('Zotero knows no item type for it');
					return bibtexToZotero(entry, schema);
				}),
			);
		} catch (error) {
			moduleLog.error('Error preparing Zotero items:', error);
			return {
				...result,
				error: t(
					'Cannot reach Zotero (api.zotero.org): check your connection.',
				),
			};
		}

		const created = await zoteroAPIService.createItems(
			credentials.apiKey,
			library.libraryType,
			library.libraryId,
			items,
		);
		created.forEach((outcome, index) => {
			const key = entries[index].key;
			if ('key' in outcome)
				result.exported.push({ key, remoteId: outcome.key });
			else {
				result.failed.push({
					key,
					message: createProblem(outcome, library.libraryType),
				});
			}
		});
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
