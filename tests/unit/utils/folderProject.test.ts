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

	it('keeps the figures compiled apart that the documents show', async () => {
		const made = await folderProjectFiles({
			files: Object.entries({
				'these/main.tex': `\\documentclass{book}
\\newcommand{\\fig}[1]{\\includegraphics{figures/#1}}
\\begin{document}
\\input{chapitres/un}
\\includegraphics[width=.8\\linewidth, trim={0 0 1cm 0}, clip]{figures/schema}
\\fig{réseau}
\\begin{overpic}[width=3cm]{carte}\\end{overpic}
\\bibliography{main}
\\end{document}`,
				'these/main.pdf': '',
				'these/chapitres/un.tex': 'Voir \\includepdf[pages=-]{annexes/plan.pdf}.',
				'these/chapitres/un.pdf': '',
				'these/figures/schema.tex': '\\documentclass{article}',
				'these/figures/schema.pdf': '',
				// As macOS gives names: the accent apart.
				'these/figures/re\u0301seau.tex': '\\documentclass{article}',
				'these/figures/re\u0301seau.pdf': '',
				'these/figures/carte.tex': '\\documentclass{article}',
				'these/figures/carte.pdf': '',
				'these/figures/etape-1.tex': '\\documentclass[tikz, border=2pt]{standalone}',
				'these/figures/etape-1.pdf': '',
				'these/figures/etape-1.log': '',
				'these/annexes/plan.tex': '\\documentclass{article}',
				'these/annexes/plan.pdf': '',
				'these/annexes/lettre.tex': '\\documentclass{letter}',
				'these/annexes/lettre.pdf': '',
			}).map(([path, text]) => ({
				path,
				file: file(path.split('/').pop() ?? path, text),
			})),
			directories: ['these', 'these/chapitres', 'these/figures', 'these/annexes'],
		});
		expect(made?.leftOut).toEqual([
			'main.pdf',
			'chapitres/un.pdf',
			'figures/etape-1.log',
			'annexes/lettre.pdf',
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
