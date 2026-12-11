import { folderProjectFiles, writtenByCompile } from '@src/utils/folderProject';
import type { UploadTree } from '@src/utils/folderUpload';

const file = (name: string, text = 'x') => new File([text], name);

// A folder as « Téléverser un dossier » or a drop gives it.
const tree = (paths: string[], directories: string[] = []): UploadTree => ({
	files: paths.map((path) => ({ path, file: file(path.split('/').pop()!) })),
	directories,
});

describe('folderProjectFiles', () => {
	it('names the project after the folder and puts its contents at the root', async () => {
		const made = await folderProjectFiles(
			tree(
				['mon-article/main.tex', 'mon-article/refs.bib', 'mon-article/sections/intro.tex'],
				['mon-article', 'mon-article/sections'],
			),
		);
		expect(made?.name).toBe('mon-article');
		expect(made?.files.map((node) => [node.path, node.type])).toEqual([
			['/sections', 'directory'],
			['/main.tex', 'file'],
			['/refs.bib', 'file'],
			['/sections/intro.tex', 'file'],
		]);
		expect(made?.leftOut).toEqual([]);
	});

	it('leaves behind what a compile wrote beside a .tex file, not the rest', async () => {
		const made = await folderProjectFiles(
			tree(
				[
					'article/main.tex',
					'article/main.aux',
					'article/main.log',
					'article/main.pdf',
					'article/main.synctex.gz',
					'article/main.fdb_latexmk',
					'article/main.bbl',
					'article/figure.pdf',
					'article/chapitres/un.tex',
					'article/chapitres/un.aux',
					'article/notes.log',
				],
				['article', 'article/chapitres'],
			),
		);
		expect(made?.leftOut).toEqual([
			'main.aux',
			'main.log',
			'main.pdf',
			'main.synctex.gz',
			'main.fdb_latexmk',
			'chapitres/un.aux',
		]);
		expect(
			made?.files.filter((node) => node.type === 'file').map((node) => node.path),
		).toEqual([
			'/main.tex',
			'/main.bbl',
			'/figure.pdf',
			'/chapitres/un.tex',
			'/notes.log',
		]);
	});

	it('reads each file', async () => {
		const made = await folderProjectFiles({
			files: [{ path: 'd/main.tex', file: file('main.tex', '\\documentclass{article}') }],
			directories: ['d'],
		});
		const main = made?.files.find((node) => node.path === '/main.tex');
		expect(main?.size).toBe(23);
		expect(main?.isBinary).toBe(false);
		expect((main?.content as ArrayBuffer).byteLength).toBe(23);
	});

	it('is null for what is not one folder', async () => {
		expect(await folderProjectFiles(tree(['a/main.tex', 'b/main.tex'], ['a', 'b']))).toBeNull();
		expect(await folderProjectFiles(tree(['main.tex']))).toBeNull();
	});

	it('keeps an empty folder as an empty project', async () => {
		const made = await folderProjectFiles(tree([], ['vide']));
		expect(made).toEqual({ name: 'vide', files: [], leftOut: [] });
	});
});

describe('writtenByCompile', () => {
	it('needs the .tex file of the same name in the same folder', () => {
		const paths = new Set(['main.tex', 'sub/main.pdf']);
		expect(writtenByCompile('main.pdf', paths)).toBe(true);
		expect(writtenByCompile('sub/main.pdf', paths)).toBe(false);
		expect(writtenByCompile('main.bbl', paths)).toBe(false);
	});
});
