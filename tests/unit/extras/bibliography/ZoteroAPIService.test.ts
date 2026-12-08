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
