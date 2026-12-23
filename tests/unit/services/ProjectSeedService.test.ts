// The files of a project made from an address: the site's own templates, or
// an archive elsewhere, which the collaboration server downloads.
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';

import JSZip from 'jszip';

import { FileImportError, fileImportService } from '@src/services/FileImportService';
import { projectSeedService } from '@src/services/ProjectSeedService';

const zip = async (files: Record<string, string>) => {
	const archive = new JSZip();
	for (const [name, text] of Object.entries(files)) archive.file(name, text);
	return archive.generateAsync({ type: 'uint8array' });
};
const paths = async (address: string) =>
	(await projectSeedService.filesFromAddress(address))
		.filter((node) => node.type === 'file')
		.map((node) => node.path);

describe('filesFromAddress', () => {
	// jsdom's have no arrayBuffer().
	const { Blob: jsdomBlob, File: jsdomFile } = globalThis;
	beforeAll(() => Object.assign(globalThis, { Blob: NodeBlob, File: NodeFile }));
	afterAll(() => Object.assign(globalThis, { Blob: jsdomBlob, File: jsdomFile }));
	afterEach(() => jest.restoreAllMocks());

	it("takes the site's own templates itself", async () => {
		const bytes = await zip({ 'main.tex': 'x', 'images/a.png': 'y' });
		const direct = jest.fn(async () => ({
			ok: true,
			blob: async () => new Blob([bytes as BlobPart]),
		}));
		global.fetch = direct as never;
		const server = jest.spyOn(fileImportService, 'fetchUrl');
		expect((await paths('templates/letters/a.zip')).sort()).toEqual([
			'/images/a.png',
			'/main.tex',
		]);
		expect(direct).toHaveBeenCalled();
		expect(server).not.toHaveBeenCalled();
	});

	it('has the others downloaded by the server, out of their single folder', async () => {
		const bytes = await zip({ 'repo-main/main.tex': 'x', 'repo-main/README.md': 'y' });
		jest
			.spyOn(fileImportService, 'fetchUrl')
			.mockResolvedValue(bytes.buffer as ArrayBuffer);
		expect((await paths('https://codeberg.org/a/b/archive/main.zip')).sort()).toEqual([
			'/README.md',
			'/main.tex',
		]);
	});

	it('fails when the files do not come, or are no archive', async () => {
		global.fetch = jest.fn(async () => ({ ok: false, status: 404 })) as never;
		await expect(paths('templates/gone.zip')).rejects.toThrow('404');

		const server = jest.spyOn(fileImportService, 'fetchUrl');
		server.mockRejectedValue(new FileImportError('Sign in'));
		await expect(paths('https://gitlab.com/x.zip')).rejects.toThrow('Sign in');
		server.mockResolvedValue(new TextEncoder().encode('<html>Sign in</html>').buffer as ArrayBuffer);
		await expect(paths('https://example.org/x.zip')).rejects.toThrow();
	});
});
