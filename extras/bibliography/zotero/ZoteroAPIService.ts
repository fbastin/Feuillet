import { createNamedLogger } from '@/logging';
import type { ZoteroItemSchema } from './zoteroBibtex';

const moduleLog = createNamedLogger('ZoteroAPIService');

// extras/bibliography/zotero/ZoteroAPIService.ts
interface ZoteroItem {
	key: string;
	version: number;
	data: {
		itemType: string;
		title?: string;
		creators?: Array<{
			creatorType: string;
			firstName?: string;
			lastName?: string;
			name?: string;
		}>;
		date?: string;
		publicationTitle?: string;
		journalAbbreviation?: string;
		volume?: string;
		issue?: string;
		pages?: string;
		DOI?: string;
		ISBN?: string;
		publisher?: string;
		place?: string;
		url?: string;
		abstractNote?: string;
		collections?: string[];
		[key: string]: any;
	};
}

interface ZoteroGroup {
	id: number;
	version: number;
	name: string;
	type: string;
}

interface ZoteroCollection {
	key: string;
	data: { name: string; parentCollection: string | false };
}

/** The account a key belongs to, and the libraries it may read. */
export interface ZoteroKeyInfo {
	userId: string;
	/** The account's display name, or else its username. */
	accountName: string;
	personalLibrary: boolean;
	groupLibraries: boolean;
	/** Whether the key may add items to the personal library. */
	personalWrite: boolean;
	/** The groups it may add items to: all of them, or these. */
	groupWrite: 'all' | string[];
}

/**
 * One item sent: its key in Zotero, or why it is not there: Zotero's
 * message, and the request's status when Zotero refused the request as a
 * whole (0: Zotero could not be reached; 403: the key may not write).
 */
export type ZoteroCreateResult =
	| { key: string }
	| { error: string; status?: number };

/** Zotero refused a whole request: `status` says why (403: no write access). */
export class ZoteroRequestError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

export type ZoteroKeyCheck =
	| { ok: true; info: ZoteroKeyInfo }
	| { ok: false; reason: 'unknown-key' | 'unreachable' }
	| { ok: false; reason: 'server'; status: number };

interface ZoteroKeyJSON {
	userID?: number | string;
	username?: string;
	displayName?: string;
	access?: {
		user?: { library?: boolean; write?: boolean };
		groups?: Record<string, { library?: boolean; write?: boolean }>;
	};
}

export class ZoteroAPIService {
	private baseUrl = 'https://api.zotero.org';

	/** Whether the key may read the given library (a group's, or a user's). */
	async canReadLibrary(
		apiKey: string,
		libraryType: 'user' | 'group',
		libraryId: string,
	): Promise<boolean> {
		const prefix = libraryType === 'group' ? 'groups' : 'users';
		try {
			const response = await fetch(
				`${this.baseUrl}/${prefix}/${encodeURIComponent(libraryId.trim())}/items?limit=1`,
				{
					headers: { 'Zotero-API-Key': apiKey.trim() },
				},
			);
			return response.ok;
		} catch {
			return false;
		}
	}

	/**
	 * Asks Zotero whose key this is and what it may read, so that a key alone
	 * is enough to connect: the user ID comes from it.
	 */
	async checkKey(apiKey: string): Promise<ZoteroKeyCheck> {
		let response: Response;
		try {
			response = await fetch(`${this.baseUrl}/keys/current`, {
				headers: {
					'Zotero-API-Key': apiKey.trim(),
					'Zotero-API-Version': '3',
				},
			});
		} catch {
			return { ok: false, reason: 'unreachable' };
		}
		// Zotero answers 403 « Invalid key » for a key it does not know.
		if (response.status === 403 || response.status === 404) {
			return { ok: false, reason: 'unknown-key' };
		}
		if (!response.ok) {
			return { ok: false, reason: 'server', status: response.status };
		}
		let json: ZoteroKeyJSON;
		try {
			json = await response.json();
		} catch {
			return { ok: false, reason: 'server', status: response.status };
		}
		const userId = json.userID == null ? '' : String(json.userID);
		if (!userId) {
			return { ok: false, reason: 'server', status: response.status };
		}
		const groups = json.access?.groups ?? {};
		const writableGroups = Object.entries(groups)
			.filter(([, group]) => group?.write === true)
			.map(([id]) => id);
		return {
			ok: true,
			info: {
				userId,
				accountName: json.displayName || json.username || userId,
				personalLibrary: json.access?.user?.library === true,
				groupLibraries: Object.values(groups).some(
					(group) => group?.library === true,
				),
				personalWrite: json.access?.user?.write === true,
				groupWrite: writableGroups.includes('all') ? 'all' : writableGroups,
			},
		};
	}

	private schemas = new Map<string, Promise<ZoteroItemSchema | null>>();

	/**
	 * The fields and creator types of an item type, from Zotero itself (its
	 * schema grows): null for a type Zotero does not know.
	 */
	getItemSchema(itemType: string): Promise<ZoteroItemSchema | null> {
		let schema = this.schemas.get(itemType);
		if (!schema) {
			schema = this.fetchItemSchema(itemType);
			this.schemas.set(itemType, schema);
			// A failed request is asked again next time.
			schema.catch(() => this.schemas.delete(itemType));
		}
		return schema;
	}

	private async fetchItemSchema(
		itemType: string,
	): Promise<ZoteroItemSchema | null> {
		const type = encodeURIComponent(itemType);
		const headers = { 'Zotero-API-Version': '3' };
		const [template, creators] = await Promise.all([
			fetch(`${this.baseUrl}/items/new?itemType=${type}`, { headers }),
			fetch(`${this.baseUrl}/itemTypeCreatorTypes?itemType=${type}`, {
				headers,
			}),
		]);
		if (template.status === 400) return null;
		if (!template.ok || !creators.ok) {
			throw new ZoteroRequestError(
				template.ok ? creators.status : template.status,
				`Zotero schema for ${itemType}`,
			);
		}
		const fields = Object.keys(await template.json()).filter(
			(name) =>
				!['itemType', 'creators', 'tags', 'collections', 'relations'].includes(
					name,
				),
		);
		const creatorTypes = (
			(await creators.json()) as Array<{
				creatorType: string;
			}>
		).map((creator) => creator.creatorType);
		return { itemType, fields: new Set(fields), creatorTypes };
	}

	private libraryPath(libraryType: 'user' | 'group', libraryId: string) {
		const prefix = libraryType === 'group' ? 'groups' : 'users';
		return `${this.baseUrl}/${prefix}/${encodeURIComponent(libraryId)}`;
	}

	/** The library's collections, as « Parent / Child », in that order. */
	async listCollections(
		apiKey: string,
		libraryType: 'user' | 'group',
		libraryId: string,
	): Promise<ZoteroCollectionPath[]> {
		const all: ZoteroCollection[] = [];
		for (let start = 0; ; start += 100) {
			const response = await fetch(
				`${this.libraryPath(libraryType, libraryId)}/collections?limit=100&start=${start}`,
				{
					headers: {
						'Zotero-API-Key': apiKey.trim(),
						'Zotero-API-Version': '3',
					},
				},
			);
			if (!response.ok) {
				throw new ZoteroRequestError(response.status, 'Zotero collections');
			}
			const page: ZoteroCollection[] = await response.json();
			all.push(...page);
			const total = Number.parseInt(
				response.headers.get('Total-Results') ?? '0',
				10,
			);
			if (page.length < 100 || all.length >= total) break;
		}
		const byKey = new Map(
			all.map((collection) => [collection.key, collection]),
		);
		const pathOf = (
			collection: ZoteroCollection,
			seen = new Set<string>(),
		): string => {
			const parent = collection.data.parentCollection;
			if (!parent || seen.has(parent) || !byKey.has(parent)) {
				return collection.data.name;
			}
			seen.add(collection.key);
			return `${pathOf(byKey.get(parent) as ZoteroCollection, seen)} / ${collection.data.name}`;
		};
		return all
			.map((collection) => ({ key: collection.key, path: pathOf(collection) }))
			.sort((a, b) => a.path.localeCompare(b.path));
	}

	/** Makes a collection at the library's top: its key, or why not. */
	async createCollection(
		apiKey: string,
		libraryType: 'user' | 'group',
		libraryId: string,
		name: string,
	): Promise<ZoteroCreateResult> {
		let response: Response | null = null;
		try {
			response = await fetch(
				`${this.libraryPath(libraryType, libraryId)}/collections`,
				{
					method: 'POST',
					headers: {
						'Zotero-API-Key': apiKey.trim(),
						'Zotero-API-Version': '3',
						'Content-Type': 'application/json',
						'Zotero-Write-Token': writeToken(),
					},
					body: JSON.stringify([{ name, parentCollection: false }]),
				},
			);
		} catch {
			// Not reached: status 0.
		}
		if (!response?.ok) {
			return {
				error: response ? (await response.text().catch(() => '')).trim() : '',
				status: response?.status ?? 0,
			};
		}
		const json = (await response.json()) as {
			success?: Record<string, string>;
			successful?: Record<string, { key?: string }>;
			failed?: Record<string, { message?: string }>;
		};
		const key = json.success?.[0] ?? json.successful?.[0]?.key;
		return key ? { key } : { error: json.failed?.[0]?.message ?? '' };
	}

	/**
	 * Writes an item Zotero has: PUT, its whole data (fields left out are
	 * emptied), or PATCH, the fields given. Refused with 412 when Zotero's
	 * copy changed since `version`.
	 */
	async updateItem(
		apiKey: string,
		libraryType: 'user' | 'group',
		libraryId: string,
		itemKey: string,
		version: number,
		data: Record<string, unknown>,
		method: 'PUT' | 'PATCH' = 'PUT',
	): Promise<{ ok: true } | { error: string; status: number }> {
		let response: Response | null = null;
		try {
			response = await fetch(
				`${this.libraryPath(libraryType, libraryId)}/items/${encodeURIComponent(itemKey)}`,
				{
					method,
					headers: {
						'Zotero-API-Key': apiKey.trim(),
						'Zotero-API-Version': '3',
						'Content-Type': 'application/json',
						'If-Unmodified-Since-Version': String(version),
					},
					body: JSON.stringify(data),
				},
			);
		} catch {
			// Not reached: status 0.
		}
		if (response?.ok) return { ok: true };
		return {
			error: response ? (await response.text().catch(() => '')).trim() : '',
			status: response?.status ?? 0,
		};
	}

	/**
	 * Adds items to a library, 50 a request as Zotero takes them: one result
	 * per item, in order. After a request Zotero refuses as a whole, or cannot
	 * be reached for, the items left are not sent: they fail with its status.
	 */
	async createItems(
		apiKey: string,
		libraryType: 'user' | 'group',
		libraryId: string,
		items: Array<Record<string, unknown>>,
	): Promise<ZoteroCreateResult[]> {
		const prefix = libraryType === 'group' ? 'groups' : 'users';
		const endpoint = `${this.baseUrl}/${prefix}/${encodeURIComponent(libraryId)}/items`;
		const results: ZoteroCreateResult[] = [];
		for (let start = 0; start < items.length; start += 50) {
			const batch = items.slice(start, start + 50);
			let response: Response | null = null;
			try {
				response = await fetch(endpoint, {
					method: 'POST',
					headers: {
						'Zotero-API-Key': apiKey.trim(),
						'Zotero-API-Version': '3',
						'Content-Type': 'application/json',
						// Zotero applies a request once, even if it is sent twice.
						'Zotero-Write-Token': writeToken(),
					},
					body: JSON.stringify(batch),
				});
			} catch {
				// Not reached: status 0.
			}
			if (!response?.ok) {
				const status = response?.status ?? 0;
				const error = response
					? (await response.text().catch(() => '')).trim()
					: '';
				for (let index = start; index < items.length; index++) {
					results.push({ error, status });
				}
				return results;
			}
			const json = (await response.json()) as {
				success?: Record<string, string>;
				successful?: Record<string, { key?: string }>;
				failed?: Record<string, { message?: string }>;
			};
			batch.forEach((_, index) => {
				const key =
					json.success?.[index] ?? json.successful?.[index]?.key ?? undefined;
				if (key) results.push({ key });
				else {
					results.push({ error: json.failed?.[index]?.message ?? '' });
				}
			});
		}
		return results;
	}

	async getUserLibraries(
		apiKey: string,
		userId: string,
		includePersonal = true,
	): Promise<Array<{ id: string; name: string; type: 'user' | 'group' }>> {
		const libraries: Array<{
			id: string;
			name: string;
			type: 'user' | 'group';
		}> = includePersonal
			? [{ id: userId, name: 'My Library', type: 'user' }]
			: [];

		try {
			const response = await fetch(`${this.baseUrl}/users/${userId}/groups`, {
				headers: { 'Zotero-API-Key': apiKey },
			});

			if (response.ok) {
				const groups: ZoteroGroup[] = await response.json();
				groups.forEach((group) => {
					libraries.push({
						id: group.id.toString(),
						name: group.name,
						type: 'group',
					});
				});
			}
		} catch (error) {
			moduleLog.error('Error fetching groups:', error);
		}

		return libraries;
	}

	async getLibraryItems(
		apiKey: string,
		libraryType: 'user' | 'group',
		libraryId: string,
	): Promise<ZoteroItem[]> {
		try {
			const endpoint =
				libraryType === 'user'
					? `${this.baseUrl}/users/${libraryId}/items`
					: `${this.baseUrl}/groups/${libraryId}/items`;

			const headers = {
				'Zotero-API-Key': apiKey,
				'Zotero-API-Version': '3',
			};

			const countResponse = await fetch(`${endpoint}?limit=1`, { headers });
			if (!countResponse.ok) {
				throw new Error(`Failed to fetch items: ${countResponse.statusText}`);
			}
			const totalItems = parseInt(
				countResponse.headers.get('Total-Results') || '0',
				10,
			);

			const pageSize = 100;
			const pages = Math.ceil(totalItems / pageSize);
			const requests = Array.from({ length: pages }, (_, i) =>
				fetch(`${endpoint}?limit=${pageSize}&start=${i * pageSize}`, {
					headers,
				}).then((r) =>
					r.ok
						? r.json()
						: Promise.reject(new Error(`Failed page ${i}: ${r.statusText}`)),
				),
			);

			const results = await Promise.all(requests);
			const items: ZoteroItem[] = results.flat();

			return items.filter(
				(item: ZoteroItem) =>
					item.data.itemType !== 'attachment' && item.data.itemType !== 'note',
			);
		} catch (error) {
			moduleLog.error('Error fetching library items:', error);
			throw error;
		}
	}

	async getLibraryCollections(
		apiKey: string,
		libraryType: 'user' | 'group',
		libraryId: string,
	): Promise<Map<string, string>> {
		try {
			const endpoint =
				libraryType === 'user'
					? `${this.baseUrl}/users/${libraryId}/collections`
					: `${this.baseUrl}/groups/${libraryId}/collections`;

			const response = await fetch(`${endpoint}?limit=100`, {
				headers: {
					'Zotero-API-Key': apiKey,
					'Zotero-API-Version': '3',
				},
			});

			if (!response.ok) return new Map();

			const collections: ZoteroCollection[] = await response.json();
			return new Map(collections.map((c) => [c.key, c.data.name]));
		} catch (error) {
			moduleLog.error('Error fetching collections:', error);
			return new Map();
		}
	}
}

/** A collection, its name with those of the collections it is in. */
export interface ZoteroCollectionPath {
	key: string;
	path: string;
}

/** 32 hexadecimal digits, new for each request. */
function writeToken(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
		'',
	);
}

export const zoteroAPIService = new ZoteroAPIService();
