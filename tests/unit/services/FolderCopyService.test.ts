// « Changes for <folder> »: what each download gives, and how to have it
// again when it did not reach the folder.
import { webcrypto } from 'node:crypto';

import { folderCopyService } from '@src/services/FolderCopyService';

let files: Record<string, string> = {};
jest.mock('@src/services/FileStoreService', () => ({
	fileStoreService: {
		initialize: async () => {},
		getAllFiles: async () =>
			Object.entries(files).map(([path, content]) => ({
				path: `/${path}`,
				name: path,
				type: 'file',
				content,
				isBinary: false,
			})),
	},
}));
jest.mock('@src/utils/autoCompile', () => ({ saveOpenDocuments: async () => {} }));
jest.mock('@src/utils/archiveUtils', () => ({
	createArchiveBlob: async () => new Blob(),
	downloadArchiveFile: jest.fn(),
	downloadFile: jest.fn(),
}));

const PROJECT = 'thesis';
const KEY = `feuillet-folder-copy-${PROJECT}`;

describe('FolderCopyService', () => {
	beforeAll(() => {
		Object.defineProperty(globalThis.crypto, 'subtle', {
			value: webcrypto.subtle,
			configurable: true,
		});
	});

	beforeEach(async () => {
		localStorage.clear();
		files = { 'main.tex': 'one', 'refs.bib': 'one', 'old.tex': 'one' };
		await folderCopyService.remember(PROJECT, 'thèse');
	});

	it('gives the files changed since the last download', async () => {
		expect(await folderCopyService.downloadChanges(PROJECT)).toBeNull();
		files['main.tex'] = 'two';
		expect((await folderCopyService.downloadChanges(PROJECT))?.downloaded).toEqual(['main.tex']);
		expect(await folderCopyService.downloadChanges(PROJECT)).toBeNull();
		files['refs.bib'] = 'two';
		expect((await folderCopyService.downloadChanges(PROJECT))?.downloaded).toEqual(['refs.bib']);
	});

	it('gives all those since the import again', async () => {
		expect(folderCopyService.get(PROJECT)?.imported).toBeUndefined();
		files['main.tex'] = 'two';
		await folderCopyService.downloadChanges(PROJECT);
		delete files['old.tex'];
		files['new.tex'] = 'one';
		await folderCopyService.downloadChanges(PROJECT);

		const again = await folderCopyService.downloadChanges(PROJECT, 'import');
		expect(again).toEqual({
			downloaded: ['main.tex', 'new.tex'],
			removed: ['old.tex'],
			archive: 'thèse-modifications.zip',
		});
		// As many times as needed.
		expect(await folderCopyService.downloadChanges(PROJECT, 'import')).toEqual(again);
		expect(await folderCopyService.downloadChanges(PROJECT)).toBeNull();
	});

	it('starts from the last download for a folder remembered before', async () => {
		const { imported: _, ...before } = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		localStorage.setItem(KEY, JSON.stringify(before));
		files['main.tex'] = 'two';
		await folderCopyService.downloadChanges(PROJECT);
		expect(
			(await folderCopyService.downloadChanges(PROJECT, 'import'))?.downloaded,
		).toEqual(['main.tex']);
	});
});
