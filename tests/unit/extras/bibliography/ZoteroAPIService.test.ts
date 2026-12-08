import { zoteroAPIService } from '@extras/bibliography/zotero/ZoteroAPIService';

const jsonResponse = (status: number, body: unknown) =>
	({
		ok: status >= 200 && status < 300,
		status,
		json: jest.fn(async () => body),
	}) as unknown as Response;

const originalFetch = globalThis.fetch;

describe('ZoteroAPIService.checkKey', () => {
	afterEach(() => {
		if (originalFetch) {
			globalThis.fetch = originalFetch;
		} else {
			Reflect.deleteProperty(globalThis, 'fetch');
		}
	});

	it('finds the user ID from the key, which it sends trimmed in a header', async () => {
		const fetchMock = jest.fn(async () =>
			jsonResponse(200, {
				key: 'k',
				userID: 1234567,
				username: 'fbastin',
				displayName: 'Fabian',
				access: {
					user: { library: true, files: true },
					groups: { all: { library: true, write: false } },
				},
			}),
		);
		globalThis.fetch = fetchMock as unknown as typeof fetch;

		await expect(zoteroAPIService.checkKey('  abcKEY \n')).resolves.toEqual({
			ok: true,
			info: {
				userId: '1234567',
				accountName: 'Fabian',
				personalLibrary: true,
				groupLibraries: true,
				personalWrite: false,
				groupWrite: [],
			},
		});
		const [url, init] = fetchMock.mock.calls[0] as unknown as [
			string,
			RequestInit,
		];
		expect(url).toBe('https://api.zotero.org/keys/current');
		expect((init.headers as Record<string, string>)['Zotero-API-Key']).toBe(
			'abcKEY',
		);
	});

	it('tells a key without library access from an unknown key', async () => {
		globalThis.fetch = jest.fn(async () =>
			jsonResponse(200, { userID: 42, username: 'someone', access: {} }),
		) as unknown as typeof fetch;
		await expect(zoteroAPIService.checkKey('k')).resolves.toEqual({
			ok: true,
			info: {
				userId: '42',
				accountName: 'someone',
				personalLibrary: false,
				groupLibraries: false,
				personalWrite: false,
				groupWrite: [],
			},
		});

		globalThis.fetch = jest.fn(async () =>
			jsonResponse(403, 'Invalid key'),
		) as unknown as typeof fetch;
		await expect(zoteroAPIService.checkKey('k')).resolves.toEqual({
			ok: false,
			reason: 'unknown-key',
		});
	});

	it('says which libraries the key may write to', async () => {
		globalThis.fetch = jest.fn(async () =>
			jsonResponse(200, {
				userID: 42,
				access: {
					user: { library: true, write: true },
					groups: {
						'998877': { library: true, write: true },
						'112233': { library: true, write: false },
					},
				},
			}),
		) as unknown as typeof fetch;
		const check = await zoteroAPIService.checkKey('k');
		expect(check.ok && check.info.personalWrite).toBe(true);
		expect(check.ok && check.info.groupWrite).toEqual(['998877']);

		globalThis.fetch = jest.fn(async () =>
			jsonResponse(200, {
				userID: 42,
				access: { groups: { all: { library: true, write: true } } },
			}),
		) as unknown as typeof fetch;
		const all = await zoteroAPIService.checkKey('k');
		expect(all.ok && all.info.groupWrite).toBe('all');
	});

	it('counts a key reading one group only as reading groups', async () => {
		globalThis.fetch = jest.fn(async () =>
			jsonResponse(200, {
				userID: 42,
				username: 'someone',
				access: { groups: { '998877': { library: true, write: true } } },
			}),
		) as unknown as typeof fetch;
		const check = await zoteroAPIService.checkKey('k');
		expect(check.ok && check.info.personalLibrary).toBe(false);
		expect(check.ok && check.info.groupLibraries).toBe(true);
	});

	it('says when Zotero cannot be reached or fails', async () => {
		globalThis.fetch = jest.fn(async () => {
			throw new TypeError('Failed to fetch');
		}) as unknown as typeof fetch;
		await expect(zoteroAPIService.checkKey('k')).resolves.toEqual({
			ok: false,
			reason: 'unreachable',
		});

		globalThis.fetch = jest.fn(async () =>
			jsonResponse(503, null),
		) as unknown as typeof fetch;
		await expect(zoteroAPIService.checkKey('k')).resolves.toEqual({
			ok: false,
			reason: 'server',
			status: 503,
		});
	});
});

describe('ZoteroAPIService.getUserLibraries', () => {
	afterEach(() => {
		if (originalFetch) {
			globalThis.fetch = originalFetch;
		} else {
			Reflect.deleteProperty(globalThis, 'fetch');
		}
	});

	it('leaves out the personal library when the key cannot read it', async () => {
		globalThis.fetch = jest.fn(async () =>
			jsonResponse(200, [{ id: 998877, version: 1, name: 'Lab', type: 'x' }]),
		) as unknown as typeof fetch;
		await expect(
			zoteroAPIService.getUserLibraries('k', '42', false),
		).resolves.toEqual([{ id: '998877', name: 'Lab', type: 'group' }]);
		await expect(zoteroAPIService.getUserLibraries('k', '42')).resolves.toEqual(
			[
				{ id: '42', name: 'My Library', type: 'user' },
				{ id: '998877', name: 'Lab', type: 'group' },
			],
		);
	});
});

describe('ZoteroAPIService.createItems', () => {
	afterEach(() => {
		if (originalFetch) {
			globalThis.fetch = originalFetch;
		} else {
			Reflect.deleteProperty(globalThis, 'fetch');
		}
	});

	it('sends 50 items a request and says what became of each', async () => {
		const bodies: unknown[][] = [];
		globalThis.fetch = jest.fn(async (_url: string, init: RequestInit) => {
			const batch = JSON.parse(init.body as string) as unknown[];
			bodies.push(batch);
			const success: Record<string, string> = {};
			const failed: Record<string, { message: string }> = {};
			batch.forEach((_, index) => {
				if (bodies.length === 1 && index === 3) {
					failed[index] = { message: "'foo' is not a valid field" };
				} else success[index] = `KEY${bodies.length}-${index}`;
			});
			return jsonResponse(200, { success, failed });
		}) as unknown as typeof fetch;

		const items = Array.from({ length: 52 }, (_, i) => ({ title: `T${i}` }));
		const results = await zoteroAPIService.createItems('k', 'user', '42', items);
		expect(bodies.map((batch) => batch.length)).toEqual([50, 2]);
		expect(results).toHaveLength(52);
		expect(results[0]).toEqual({ key: 'KEY1-0' });
		expect(results[3]).toEqual({ error: "'foo' is not a valid field" });
		expect(results[51]).toEqual({ key: 'KEY2-1' });
		const [url, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
		expect(url).toBe('https://api.zotero.org/users/42/items');
		expect(init.method).toBe('POST');
		expect(init.headers['Zotero-Write-Token']).toMatch(/^[0-9a-f]{32}$/);
	});

	it('stops at a refusal, and keeps what was added before it', async () => {
		let calls = 0;
		globalThis.fetch = jest.fn(async () => {
			calls++;
			if (calls === 1) {
				return jsonResponse(200, {
					success: Object.fromEntries(
						Array.from({ length: 50 }, (_, i) => [i, `K${i}`]),
					),
				});
			}
			return {
				ok: false,
				status: 403,
				text: async () => 'Write access denied',
			} as unknown as Response;
		}) as unknown as typeof fetch;
		const items = Array.from({ length: 120 }, () => ({}));
		const results = await zoteroAPIService.createItems('k', 'group', '7', items);
		expect(calls).toBe(2);
		expect(results).toHaveLength(120);
		expect(results[49]).toEqual({ key: 'K49' });
		expect(results[50]).toEqual({ error: 'Write access denied', status: 403 });
		expect(results[119]).toEqual({ error: 'Write access denied', status: 403 });
	});

	it('says when Zotero cannot be reached', async () => {
		globalThis.fetch = jest.fn(async () => {
			throw new TypeError('Failed to fetch');
		}) as unknown as typeof fetch;
		await expect(
			zoteroAPIService.createItems('k', 'user', '42', [{}]),
		).resolves.toEqual([{ error: '', status: 0 }]);
	});
});

describe('ZoteroAPIService collections and updates', () => {
	afterEach(() => {
		if (originalFetch) {
			globalThis.fetch = originalFetch;
		} else {
			Reflect.deleteProperty(globalThis, 'fetch');
		}
	});

	const withHeaders = (
		response: Response,
		headers: Record<string, string>,
	): Response =>
		({
			...response,
			headers: { get: (name: string) => headers[name] ?? null },
		}) as unknown as Response;

	it('reads every page of collections, named with their parents', async () => {
		const collection = (key: string, name: string, parent: string | false) => ({
			key,
			data: { name, parentCollection: parent },
		});
		const first = Array.from({ length: 100 }, (_, i) =>
			collection(`K${i}`, `C${String(i).padStart(3, '0')}`, false),
		);
		const fetchMock = jest
			.fn()
			.mockResolvedValueOnce(
				withHeaders(jsonResponse(200, first), { 'Total-Results': '102' }),
			)
			.mockResolvedValueOnce(
				withHeaders(
					jsonResponse(200, [
						collection('CHILD', 'Thesis', 'K0'),
						collection('GRAND', 'Chapter 1', 'CHILD'),
					]),
					{ 'Total-Results': '102' },
				),
			);
		globalThis.fetch = fetchMock as unknown as typeof fetch;

		const list = await zoteroAPIService.listCollections('k', 'group', '99');
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(fetchMock.mock.calls[1][0]).toBe(
			'https://api.zotero.org/groups/99/collections?limit=100&start=100',
		);
		expect(list).toHaveLength(102);
		expect(list.slice(0, 3)).toEqual([
			{ key: 'K0', path: 'C000' },
			{ key: 'CHILD', path: 'C000 / Thesis' },
			{ key: 'GRAND', path: 'C000 / Thesis / Chapter 1' },
		]);
	});

	it('makes a collection at the top, and says why not', async () => {
		const fetchMock = jest
			.fn()
			.mockResolvedValueOnce(
				jsonResponse(200, { successful: { 0: { key: 'NEWCOLL' } } }),
			)
			.mockResolvedValueOnce({
				...jsonResponse(403, {}),
				text: async () => 'Write access denied',
			});
		globalThis.fetch = fetchMock as unknown as typeof fetch;

		await expect(
			zoteroAPIService.createCollection('k', 'user', '1', 'Paper'),
		).resolves.toEqual({ key: 'NEWCOLL' });
		const init = fetchMock.mock.calls[0][1] as RequestInit;
		expect(JSON.parse(init.body as string)).toEqual([
			{ name: 'Paper', parentCollection: false },
		]);
		await expect(
			zoteroAPIService.createCollection('k', 'user', '1', 'Paper'),
		).resolves.toEqual({ error: 'Write access denied', status: 403 });
	});

	it('writes an item over the version it was read at', async () => {
		const fetchMock = jest
			.fn()
			.mockResolvedValueOnce(jsonResponse(204, null))
			.mockResolvedValueOnce({
				...jsonResponse(412, {}),
				text: async () => 'Item has been modified since specified version',
			})
			.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		globalThis.fetch = fetchMock as unknown as typeof fetch;

		await expect(
			zoteroAPIService.updateItem('k', 'user', '1', 'ABCD', 7, { title: 'T' }),
		).resolves.toEqual({ ok: true });
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('https://api.zotero.org/users/1/items/ABCD');
		expect(init.method).toBe('PUT');
		expect(
			(init.headers as Record<string, string>)['If-Unmodified-Since-Version'],
		).toBe('7');

		await expect(
			zoteroAPIService.updateItem('k', 'user', '1', 'ABCD', 7, {}, 'PATCH'),
		).resolves.toEqual({
			error: 'Item has been modified since specified version',
			status: 412,
		});
		await expect(
			zoteroAPIService.updateItem('k', 'user', '1', 'ABCD', 7, {}),
		).resolves.toEqual({ error: '', status: 0 });
	});
});
