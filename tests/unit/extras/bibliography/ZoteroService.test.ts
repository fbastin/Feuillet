// What each project chose in Zotero: its library and its collection.
import type { PropertiesContextType } from '@src/contexts/PropertiesContext';
import type { SecretsContextType } from '@src/contexts/SecretsContext';
import { zoteroService } from '@extras/bibliography/zotero/ZoteroService';

type Options = { scope?: string; projectId?: string };

describe("ZoteroService, each project's choices", () => {
	let stored: Record<string, unknown>;
	const idOf = (id: string, options?: Options) =>
		options?.scope === 'project' && options.projectId
			? `${id}:project:${options.projectId}`
			: `${id}:global`;

	beforeEach(() => {
		stored = {};
		zoteroService.setPropertiesContext({
			getProperty: (id: string, options?: Options) => stored[idOf(id, options)],
			setProperty: (id: string, value: unknown, options?: Options) => {
				stored[idOf(id, options)] = value;
			},
		} as unknown as PropertiesContextType);
		zoteroService.setSecretsContext({
			setSecret: async () => {},
			removeSecret: async () => {},
		} as unknown as SecretsContextType);
	});

	it("keeps one project's library and collection from the others", async () => {
		await zoteroService.connect('key', '1', '10', 'user', 'thesis');
		zoteroService.setSendCollection('THESIS', 'thesis');
		await zoteroService.connect('key', '1', '20', 'group', 'article');
		zoteroService.setSendCollection('ARTICLE', 'article');

		expect(zoteroService.getStoredLibrary('thesis')).toEqual({
			libraryId: '10',
			libraryType: 'user',
		});
		expect(zoteroService.getSendCollection('thesis')).toBe('THESIS');
		expect(zoteroService.getStoredLibrary('article')).toEqual({
			libraryId: '20',
			libraryType: 'group',
		});
		expect(zoteroService.getStoredLibrary('new')).toBeNull();
	});

	it('goes on with what was chosen for all projects at once, until one chooses', async () => {
		stored['zotero-library-id:global'] = '10';
		stored['zotero-library-type:global'] = 'user';
		stored['zotero-send-collection:global'] = 'SHARED';
		expect(zoteroService.getStoredLibrary('thesis')).toEqual({
			libraryId: '10',
			libraryType: 'user',
		});
		expect(zoteroService.getSendCollection('thesis')).toBe('SHARED');

		// The library's top is a choice too.
		zoteroService.setSendCollection('', 'thesis');
		expect(zoteroService.getSendCollection('thesis')).toBe('');
		expect(zoteroService.getSendCollection('article')).toBe('SHARED');

		// Another library: its collections are others.
		await zoteroService.connect('key', '1', '20', 'group', 'article');
		expect(zoteroService.getSendCollection('article')).toBe('');
		expect(zoteroService.getStoredLibrary('thesis')?.libraryId).toBe('10');
	});

	it('forgets both when it disconnects', async () => {
		stored['zotero-library-id:global'] = '10';
		await zoteroService.connect('key', '1', '20', 'group', 'article');
		await zoteroService.disconnect('article');
		expect(zoteroService.getStoredLibrary('article')).toBeNull();
		expect(zoteroService.getStoredLibrary('thesis')).toBeNull();
	});
});
