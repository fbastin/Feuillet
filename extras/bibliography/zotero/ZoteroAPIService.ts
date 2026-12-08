import { createNamedLogger } from '@/logging';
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
		user?: { library?: boolean };
		groups?: Record<string, { library?: boolean }>;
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
		return {
			ok: true,
			info: {
				userId,
				accountName: json.displayName || json.username || userId,
				personalLibrary: json.access?.user?.library === true,
				groupLibraries: Object.values(groups).some(
					(group) => group?.library === true,
				),
			},
		};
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

export const zoteroAPIService = new ZoteroAPIService();
