/**
 * @jest-environment node
 */
// Markdown with Pandoc on the TeX Live server (server/texlive/server.js), as
// Overleaf's export and import: a project's LaTeX, its included files and
// its citations, to GitHub Markdown; a Markdown file to a LaTeX document.
// And Word, as ColTex's export (server/texlive/docx.lua).
// And what assistants are told of a compile (server/collab/compile.js):
// the warnings of LaTeX's last pass, not those latexmk's earlier passes
// printed. The real server, run here, with this machine's Pandoc; skipped without,
// or without the server's own packages (npm install in server/texlive),
// as in the continuous integration, which installs only the application's.
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const { summarizeLog } = require('../../../server/collab/compile.js');

const SERVER = path.join(__dirname, '../../../server/texlive');
const SERVER_WS = path.join(SERVER, 'node_modules/ws');

const hasPandoc = (() => {
	try {
		execFileSync('pandoc', ['--version'], { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
})();
const hasServer = fs.existsSync(path.join(SERVER_WS, 'package.json'));
const maybe = hasPandoc && hasServer ? describe : describe.skip;
const WebSocket = hasServer ? require(SERVER_WS) : null;

const freePort = () =>
	new Promise<number>((resolve) => {
		const probe = net.createServer();
		probe.listen(0, '127.0.0.1', () => {
			const { port } = probe.address() as net.AddressInfo;
			probe.close(() => resolve(port));
		});
	});

const file = (filePath: string, text: string) => ({
	path: filePath,
	content: Buffer.from(text, 'utf8').toString('base64'),
});

const PROJECT = [
	file(
		'main.tex',
		String.raw`\documentclass{article}
\usepackage[english,french]{babel}
\usepackage{graphicx}
\usepackage{biblatex}
\addbibresource{refs.bib}
\begin{document}
\section{Introduction}
Comme le montre \textcite{knuth}, l'équation $e^{i\pi} + 1 = 0$ est belle.
\include{chapters/two}
\printbibliography
\end{document}
`,
	),
	file(
		'chapters/two.tex',
		String.raw`\section{Résultats}
\begin{figure}
  \includegraphics{images/plot.png}
  \caption{Une courbe.}
\end{figure}
\begin{tabular}{lr}
Essai & Valeur \\
1 & 0,5 \\
\end{tabular}
`,
	),
	file(
		'refs.bib',
		'@book{knuth, author = {Donald E. Knuth}, title = {The TeXbook}, publisher = {Addison-Wesley}, year = {1984}}\n',
	),
];

maybe('Pandoc on the TeX Live server', () => {
	let server: ChildProcess;
	let url: string;
	let work: string;

	beforeAll(async () => {
		work = fs.mkdtempSync(path.join(os.tmpdir(), 'feuillet-pandoc-'));
		const port = await freePort();
		server = spawn(process.execPath, ['server.js'], {
			cwd: SERVER,
			env: {
				...process.env,
				HOST: '127.0.0.1',
				PORT: String(port),
				WORK_DIR: path.join(work, 'work'),
				TEXLIVE_YEAR: '2026',
				ALLOWED_ORIGINS: '',
				COMPILE_TICKET_PUBLIC_KEY: '',
			},
			stdio: 'ignore',
		});
		url = `ws://127.0.0.1:${port}/`;
		const end = Date.now() + 15_000;
		while (Date.now() < end) {
			const ok = await fetch(`http://127.0.0.1:${port}/health`)
				.then((response) => response.ok)
				.catch(() => false);
			if (ok) return;
			await new Promise((resolve) => setTimeout(resolve, 200));
		}
		throw new Error('The TeX Live server did not start');
	}, 20_000);

	afterAll(() => {
		server?.kill();
		fs.rmSync(work, { recursive: true, force: true });
	});

	const ask = (request: Record<string, unknown>) =>
		new Promise<Record<string, any>>((resolve, reject) => {
			const socket = new WebSocket(url, ['feuillet']);
			socket.on('open', () =>
				socket.send(JSON.stringify({ requestId: 'r1', ...request })),
			);
			socket.on('message', (data: Buffer) => {
				resolve(JSON.parse(data.toString('utf8')));
				socket.close();
			});
			socket.on('error', reject);
		});
	// Requests one after the other on one connection, and their replies.
	const askInTurn = (requests: Array<Record<string, unknown>>) =>
		new Promise<Array<Record<string, any>>>((resolve, reject) => {
			const socket = new WebSocket(url, ['feuillet']);
			const replies: Array<Record<string, any>> = [];
			const send = () =>
				socket.send(
					JSON.stringify({
						requestId: `r${replies.length + 1}`,
						...requests[replies.length],
					}),
				);
			socket.on('open', send);
			socket.on('message', (data: Buffer) => {
				replies.push(JSON.parse(data.toString('utf8')));
				if (replies.length === requests.length) {
					resolve(replies);
					socket.close();
				} else {
					send();
				}
			});
			socket.on('error', reject);
		});
	const text = (reply: Record<string, any>) =>
		Buffer.from(reply.output ?? '', 'base64').toString('utf8');

	it('converts a project to GitHub Markdown, its parts and citations included', async () => {
		const reply = await ask({
			mainFile: 'main.tex',
			format: 'markdown',
			files: PROJECT,
			options: { action: 'pandoc', to: 'markdown', lang: 'fr' },
		});
		expect(reply.status).toBe(0);
		expect(reply.mimeType).toBe('text/markdown');
		const markdown = text(reply);
		expect(markdown).toContain('# Introduction');
		// The included file.
		expect(markdown).toContain('# Résultats');
		expect(markdown).toContain('![');
		expect(markdown).toContain('images/plot.png');
		expect(markdown).toMatch(/\| Essai +\| Valeur \|/);
		// Math as GitHub writes it, citations from the bibliography, in French.
		expect(markdown).toContain('$e^{i\\pi} + 1 = 0$');
		expect(markdown).toContain('Knuth (1984)');
		expect(markdown).toContain('# Références');
		expect(markdown).toContain('*The TeXbook*');
		// No HTML for what Markdown cannot say.
		expect(markdown).not.toMatch(/<(div|figure|img|a)\b/);
	}, 60_000);

	it('keeps the citations as keys when the bibliography is missing', async () => {
		const reply = await ask({
			mainFile: 'main.tex',
			format: 'markdown',
			files: PROJECT.filter((entry) => entry.path !== 'refs.bib'),
			options: { action: 'pandoc', to: 'markdown' },
		});
		expect(reply.status).toBe(0);
		expect(text(reply)).toContain('# Introduction');
	}, 60_000);

	it('converts a Markdown file to a LaTeX document, in its language', async () => {
		const reply = await ask({
			mainFile: 'notes.md',
			format: 'latex',
			files: [
				file(
					'notes.md',
					'---\ntitle: Mes notes\n---\n\n# Partie\n\nUn *texte* et $x^2$, voir https://example.org.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n',
				),
			],
			options: { action: 'pandoc', to: 'latex', lang: 'fr' },
		});
		expect(reply.status).toBe(0);
		const latex = text(reply);
		expect(latex).toMatch(/\\documentclass\{article\}/);
		expect(latex).toContain('\\title{Mes notes}');
		expect(latex).toMatch(/\\section\{Partie\}/);
		expect(latex).toContain('\\emph{texte}');
		expect(latex).toContain('\\(x^2\\)');
		expect(latex).toContain('\\url{https://example.org}');
		expect(latex).toMatch(/french/);
		expect(latex).toContain('\\end{document}');
	}, 60_000);

	const PAPER = [
		file(
			'paper.md',
			'---\ntitle: A paper\nauthor: Ann Smith\nbibliography: refs.bib\n---\n\n# Introduction\n\nAs @knuth shows [see @knuth, p. 3], $e^{i\\pi} + 1 = 0$.\n\n# References\n',
		),
		file(
			'refs.bib',
			'@book{knuth, author = {Donald E. Knuth}, title = {The TeXbook}, publisher = {Addison-Wesley}, year = {1984}}\n',
		),
	];

	it('compiles a Markdown paper to PDF, its citations formatted', async () => {
		const reply = await ask({ mainFile: 'paper.md', format: 'pdf', files: PAPER });
		expect(reply.status).toBe(0);
		expect(reply.mimeType).toBe('application/pdf');
		expect(Buffer.from(reply.output, 'base64').subarray(0, 5).toString()).toBe(
			'%PDF-',
		);
		expect(reply.log).toContain('paper.md (pandoc)');
		// SyncTeX would point into the LaTeX Pandoc made.
		const ids = (reply.artifacts ?? []).map((artifact: { id: string }) => artifact.id);
		expect(ids).not.toContain('synctex');
		// That LaTeX is among the files the compile wrote, with the citation.
		const listed = JSON.parse(
			Buffer.from(
				reply.artifacts.find((artifact: { id: string }) => artifact.id === 'output-files')
					.data,
				'base64',
			).toString('utf8'),
		);
		expect(JSON.stringify(listed)).toContain('paper.pandoc.tex');
		// Asked on the same connection, which keeps its working tree.
		const [, latex] = await askInTurn([
			{ mainFile: 'paper.md', format: 'pdf', files: PAPER },
			{ options: { action: 'output-file', path: 'paper.pandoc.tex' } },
		]);
		const written = Buffer.from(latex.output ?? '', 'base64').toString('utf8');
		expect(written).toContain('Knuth');
		expect(written).toContain('1984');
	}, 120_000);

	it('tells a citation not found as a warning, and still makes the PDF', async () => {
		const reply = await ask({
			mainFile: 'paper.md',
			format: 'pdf',
			files: [
				file(
					'paper.md',
					'---\ntitle: A paper\nbibliography: refs.bib\n---\n\nAs @nobody2020 says.\n',
				),
				PAPER[1],
			],
		});
		expect(reply.mimeType).toBe('application/pdf');
		expect(reply.log).toMatch(/Package Pandoc Warning: .*nobody2020/);
		// Assistants are told too.
		expect(summarizeLog(reply.log).warnings.map((w: { message: string }) => w.message)).toEqual(
			expect.arrayContaining([expect.stringMatching(/Package Pandoc Warning: .*nobody2020/)]),
		);
	}, 120_000);

	it('tells assistants the warnings of the last pass, not of the first ones', async () => {
		const reply = await ask({
			mainFile: 'main.tex',
			format: 'pdf',
			files: [
				file(
					'main.tex',
					String.raw`\documentclass{article}
\usepackage{biblatex}
\addbibresource{refs.bib}
\begin{document}
\section{Intro}\label{sec:intro}
As \textcite{knuth} shows in section~\ref{sec:intro}, and \ref{sec:none}.
\printbibliography
\end{document}
`,
				),
				PROJECT[2],
			],
		});
		expect(reply.status).toBe(0);
		// latexmk's output holds the first pass's.
		expect(reply.log).toMatch(/Please \(re\)run Biber/);
		const summary = summarizeLog(reply.log);
		const messages = summary.warnings.map((w: { message: string }) => w.message).join('\n');
		expect(messages).not.toMatch(/Biber|Rerun|knuth/);
		// What is still wrong at the end is told.
		expect(messages).toMatch(/Reference `sec:none' on page 1 undefined/);
		expect(summary.errors).toEqual([]);
		expect(summary.pages).toBe(1);
	}, 120_000);

	it('says why Pandoc cannot make LaTeX of a Markdown file', async () => {
		const reply = await ask({
			mainFile: 'paper.md',
			format: 'pdf',
			files: [
				file('paper.md', '---\ntitle: [unclosed\nbibliography: refs.bib\n---\n\nText.\n'),
			],
		});
		expect(reply.status).not.toBe(0);
		expect(reply.output).toBeUndefined();
		expect(reply.log).toContain('Pandoc could not make LaTeX of paper.md');
	}, 120_000);

	// As ColTex's Word export: numbers from the compile's .aux, the
	// bibliography as the document's style writes it, PDF figures drawn.
	const WORD = [
		file(
			'paper.tex',
			String.raw`\documentclass{article}
\usepackage[french]{babel}
\usepackage{graphicx,amsmath,hyperref,cleveref}
\usepackage{natbib}
\graphicspath{{figures/}}
\title{Méthodes de combinaison}
\author{Marie Curie}
\begin{document}
\maketitle
\begin{abstract}Un résumé.\end{abstract}
\section{Introduction}\label{sec:intro}
Voir la figure~\ref{fig:courbe}, l'équation~\eqref{eq:somme}, \cref{sec:res}
et \Cref{tab:res}. Selon \citet{knuth}, et d'autres \citep[voir][p.~3]{lamport}.
\begin{equation}\label{eq:somme}
  x = \sum_{i=1}^n a_i
\end{equation}
\begin{figure}[ht]
  \centering
  \includegraphics[width=0.5\textwidth]{courbe}
  \caption{Une courbe.}\label{fig:courbe}
\end{figure}
\section{Résultats}\label{sec:res}
\begin{table}[ht]
  \centering
  \caption{Des résultats.}\label{tab:res}
  \begin{tabular}{lr} A & 1 \\ B & 2 \end{tabular}
\end{table}
\begin{figure}[ht]
  \centering
  \rule{1cm}{1cm}
  \caption{Un dessin.}
\end{figure}
\bibliographystyle{plainnat}
\bibliography{refs}
\end{document}
`,
		),
		file(
			'refs.bib',
			'@book{knuth, author = {Donald E. Knuth}, title = {The TeXbook}, publisher = {Addison-Wesley}, year = {1984}}\n@book{lamport, author = {Leslie Lamport}, title = {LaTeX}, publisher = {Addison-Wesley}, year = {1994}}\n',
		),
		file(
			'figures/courbe.tex',
			String.raw`\documentclass{standalone}\begin{document}\rule{2cm}{1cm}\end{document}`,
		),
	];

	// The text of a Word document's paragraphs, and its pictures.
	const wordOf = async (reply: Record<string, any>) => {
		const JSZip = require('jszip');
		const zip = await JSZip.loadAsync(Buffer.from(reply.output, 'base64'));
		const xml: string = await zip.file('word/document.xml').async('string');
		const paragraphs = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((match) =>
			[...match[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((t) => t[1]).join(''),
		);
		const pictures = Object.keys(zip.files).filter((name) => name.startsWith('word/media/'));
		return { text: paragraphs.join('\n'), xml, pictures };
	};

	it('makes a Word document of a project, numbered and cited as its PDF', async () => {
		// The figure as a PDF, as projects hold them.
		const [figure] = await askInTurn([
			{ mainFile: 'figures/courbe.tex', format: 'pdf', files: [WORD[2]] },
		]);
		expect(figure.status).toBe(0);
		const files = [
			...WORD.slice(0, 2),
			{ path: 'figures/courbe.pdf', content: figure.output },
		];
		const [compiled, word] = await askInTurn([
			{ mainFile: 'paper.tex', format: 'pdf', files },
			// As the editor asks: the files it holds listed, so that the
			// working tree keeps what the compile wrote.
			{
				mainFile: 'paper.tex',
				format: 'docx',
				files: [],
				manifest: files.map((entry) => ({ path: entry.path })),
				options: { action: 'pandoc', to: 'docx', lang: 'fr' },
			},
		]);
		expect(compiled.mimeType).toBe('application/pdf');
		expect(word.status).toBe(0);
		expect(word.mimeType).toBe(
			'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		);
		const { text, xml, pictures } = await wordOf(word);
		expect(text).toContain('Méthodes de combinaison');
		expect(text).toContain('Un résumé.');
		// Numbers as LaTeX gave them, cleveref's names in French.
		expect(text).toContain('Voir la figure\u00a01, l’équation\u00a0(1), section\u00a02');
		expect(text).toContain('Tableau\u00a01');
		// natbib's author-year citations, the list as plainnat wrote it.
		expect(text).toContain('Selon Knuth (1984), et d’autres (voir Lamport, 1994, p.\u00a03).');
		expect(text).toContain('Références');
		expect(text).toMatch(/Donald\u00a0E\. Knuth\. The TeXbook/);
		expect(text).toContain('Figure\u00a01 – Une courbe.');
		// The PDF figure as a picture Word shows; the drawing said not converted.
		expect(pictures.some((name) => name.endsWith('.png'))).toBe(true);
		expect(text).toContain('Cette figure n’a pas pu être convertie');
		expect(word.log).toMatch(/\[WARNING\] A figure could not be converted: Figure\u00a02 – Un dessin/);
		// The labelled equation, numbered, as a Word equation.
		expect(xml).toContain('<m:oMath');
	}, 180_000);

	it('draws TikZ figures as pictures, each above its subcaption', async () => {
		// The preamble and the figure in files of their own, as in projects.
		const files = [
			file(
				'main.tex',
				String.raw`\documentclass{article}
\input{preamble}
\begin{document}
Voir la figure~\ref{fig:drapeaux}.
\input{figures/drapeaux}
\end{document}
`,
			),
			file(
				'preamble.tex',
				String.raw`\usepackage[french]{babel}
\usepackage{tikz}
\definecolor{sapin}{RGB}{0,122,61}
\tikzset{cadre/.style={draw=black!70}}
`,
			),
			file(
				'figures/drapeaux.tex',
				String.raw`\begin{figure}
\centering
\begin{minipage}{0.48\textwidth}\centering
\begin{tikzpicture}\fill[sapin] (0,0) rectangle (5.4,3);\draw[cadre] (0,0) rectangle (5.4,3);\end{tikzpicture}
\par (a) Le vert.
\end{minipage}\hfill
\begin{minipage}{0.48\textwidth}\centering
\begin{tikzpicture}[scale=2]\fill[red] (0,0) rectangle (2.7,1.5); % rouge
\end{tikzpicture}
\par (b) Le rouge.
\end{minipage}
\begin{minipage}{0.48\textwidth}\centering
\begin{tikzpicture}\draw (0,0) circle (1); \inconnue\end{tikzpicture}
\par (c) En erreur.
\end{minipage}
\caption{Des drapeaux.}\label{fig:drapeaux}
\end{figure}
`,
			),
		];
		const [, word] = await askInTurn([
			{ mainFile: 'main.tex', format: 'pdf', files },
			{
				mainFile: 'main.tex',
				format: 'docx',
				files: [],
				manifest: files.map((entry) => ({ path: entry.path })),
				options: { action: 'pandoc', to: 'docx', lang: 'fr' },
			},
		]);
		expect(word.status).toBe(0);
		const { text, xml, pictures } = await wordOf(word);
		// Two drawn, in the PDF's order, each above its subcaption; the
		// third, which LaTeX could not draw, said so in its place.
		expect(pictures.filter((name) => name.endsWith('.png'))).toHaveLength(2);
		expect(text).toMatch(
			/\(a\) Le vert\.\n[\s\S]*\(b\) Le rouge\.\n[\s\S]*Ce dessin n’a pas pu être converti[\s\S]*\(c\) En erreur\./,
		);
		expect(text).not.toContain('Cette figure n’a pas pu');
		expect(text).toContain('Figure\u00a01 – Des drapeaux.');
		expect(word.log).toMatch(
			/\[WARNING\] A drawing could not be converted: .*Des drapeaux\. \(! Undefined control sequence\.\)/,
		);
		// Two by row, as the minipages: a table of two columns in the
		// figure's own (Pandoc's, of one column).
		expect(xml.match(/<w:tbl>/g)).toHaveLength(2);
		expect(xml.match(/<w:gridCol /g)).toHaveLength(3);
	}, 180_000);

	it('cites and lists as biblatex numbers in the PDF, quotes as csquotes', async () => {
		const files = [
			file(
				'main.tex',
				String.raw`\documentclass{article}
\usepackage[french]{babel}
\usepackage{csquotes}
\usepackage[style=numeric-comp,sorting=nyt,defernumbers=true]{biblatex}
\addbibresource{refs.bib}
\begin{document}
Selon \textcite{aubin}, \cite[p.~12]{aubin}; voir \cite[voir][p.~3]{bernard,aubin}
et \parencite{bernard,cliche,dupont}. \enquote{Il dit \enquote{oui}}.
\printbibliography
\end{document}
`,
			),
			file(
				'refs.bib',
				[
					'@book{aubin, author = {Aubin, Paul}, title = {Les drapeaux}, publisher = {Boréal}, location = {Montréal}, year = {1997}}',
					'@article{bernard, author = {Bernard, Jean-Paul and Cliche, Pierre}, title = {Les rébellions}, journaltitle = {Revue d’histoire}, volume = {12}, number = {3}, pages = {45--67}, year = {1983}}',
					'@incollection{cliche, author = {Cliche, Pierre}, title = {Symboles}, booktitle = {Histoire du Québec}, editor = {Dupont, Marie}, publisher = {PUM}, location = {Montréal}, pages = {10--20}, year = {2000}}',
					'@online{dupont, author = {Dupont, Marie}, title = {Les sources}, year = {2020}, url = {https://example.org/sources}, urldate = {2024-05-01}}',
				].join('\n'),
			),
		];
		const [compiled, word] = await askInTurn([
			{ mainFile: 'main.tex', format: 'pdf', files },
			{
				mainFile: 'main.tex',
				format: 'docx',
				files: [],
				manifest: files.map((entry) => ({ path: entry.path })),
				options: { action: 'pandoc', to: 'docx', lang: 'fr' },
			},
		]);
		expect(compiled.mimeType).toBe('application/pdf');
		expect(word.status).toBe(0);
		const { text, xml } = await wordOf(word);
		// The numbers the PDF has (sorted by name, year, title), compressed
		// as numeric-comp does, the page prefixed.
		expect(text).toContain(
			'Selon Aubin\u00a0[1], [1, p.\u00a012]; voir [voir 1, 2, p.\u00a03] et [2-4].',
		);
		// csquotes' French marks, inner ones English.
		expect(text).toContain('«\u00a0Il dit “oui”\u00a0»');
		// The list as biblatex's standard style writes it, in French.
		expect(text).toContain('Références');
		expect(text).toContain('[1] Paul Aubin. Les drapeaux. Montréal\u00a0: Boréal, 1997.');
		expect(text).toContain(
			'[2] Jean-Paul Bernard et Pierre Cliche. «\u00a0Les rébellions\u00a0». In\u00a0: Revue d’histoire 12.3 (1983), p.\u00a045-67.',
		);
		expect(text).toContain(
			'[3] Pierre Cliche. «\u00a0Symboles\u00a0». In\u00a0: Histoire du Québec. Sous la dir. de Marie Dupont. Montréal\u00a0: PUM, 2000, p.\u00a010-20.',
		);
		expect(text).toMatch(/\[4\] Marie Dupont\. Les sources\. 2020\. url\u00a0: https:\/\/example\.org\/sources \(visité le 01\/05\/2024\)\./);
		// Titles of books in italics, the url's word in small capitals.
		expect(xml).toMatch(/<w:i \/>[\s\S]*?Les drapeaux/);
		expect(xml).toContain('<w:smallCaps />');
	}, 180_000);

	it('finds Ghostscript by the names it has on Windows', async () => {
		const which = (name: string) => execFileSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).trim();
		const folder = fs.mkdtempSync(path.join(work, 'gs-'));
		execFileSync('gs', [
			'-q', '-sDEVICE=pdfwrite', '-o', path.join(folder, 'courbe.pdf'),
			'-c', '0 0 100 50 rectfill showpage',
		]);
		fs.writeFileSync(
			path.join(folder, 'paper.tex'),
			'\\documentclass{article}\\begin{document}\\includegraphics{courbe.pdf}\\end{document}',
		);
		const pandoc = which('pandoc');
		const convert = (names: string[]) => {
			const bin = fs.mkdtempSync(path.join(folder, 'bin-'));
			for (const name of names) fs.symlinkSync(which('gs'), path.join(bin, name));
			execFileSync(
				pandoc,
				['paper.tex', '--lua-filter', path.join(SERVER, 'docx.lua'), '-o', 'paper.docx'],
				{ cwd: folder, env: { ...process.env, PATH: bin }, stdio: 'ignore' },
			);
			return wordOf({ output: fs.readFileSync(path.join(folder, 'paper.docx')).toString('base64') });
		};
		for (const name of ['gswin64c', 'rungs', 'mgs']) {
			expect((await convert([name])).pictures).toEqual([expect.stringMatching(/\.png$/)]);
		}
		expect((await convert([])).pictures.some((name) => name.endsWith('.png'))).toBe(false);
	}, 60_000);

	it('makes a Word document even before any compile, citations as keys', async () => {
		const reply = await ask({
			mainFile: 'paper.tex',
			format: 'docx',
			files: WORD.slice(0, 2),
			options: { action: 'pandoc', to: 'docx', lang: 'fr' },
		});
		expect(reply.status).toBe(0);
		const { text } = await wordOf(reply);
		expect(text).toContain('Introduction');
		// citeproc from the .bib, as there is no .bbl yet.
		expect(text).toContain('Knuth');
	}, 60_000);

	it('writes the title page of journal classes: authors, affiliations, emails, keywords', async () => {
		const [elsevier, ieee] = await askInTurn([
			{
				mainFile: 'paper.tex',
				format: 'docx',
				files: [
					file(
						'paper.tex',
						String.raw`\documentclass[preprint]{elsarticle}
\usepackage[french]{babel}
\begin{document}
\begin{frontmatter}
\title{Une étude}
\author[uni]{Anne Martin\corref{cor1}\fnref{fn1}}
\ead{anne@example.org}
\author[hec,uni]{Jean Roy}
\cortext[cor1]{Autrice correspondante}
\fntext[fn1]{Avec l'appui d'une subvention.}
\affiliation[uni]{organization={Universit\'e de Montr\'eal},city={Montr\'eal},country={Canada}}
\affiliation[hec]{organization={HEC Montr\'eal},city={Montr\'eal},country={Canada}}
\begin{abstract}Un résumé.\end{abstract}
\begin{keyword}drapeaux \sep histoire\end{keyword}
\end{frontmatter}
\section{Introduction}
Du texte.
\end{document}
`,
					),
				],
				options: { action: 'pandoc', to: 'docx', lang: 'fr' },
			},
			{
				mainFile: 'paper.tex',
				format: 'docx',
				files: [
					file(
						'paper.tex',
						String.raw`\documentclass[conference]{IEEEtran}
\begin{document}
\title{A study}
\author{\IEEEauthorblockN{Anne Martin}
\IEEEauthorblockA{Universit\'e de Montr\'eal\\ Montr\'eal, Canada}
\and
\IEEEauthorblockN{Jean Roy}
\IEEEauthorblockA{HEC Montr\'eal\\ Montr\'eal, Canada}}
\maketitle
\begin{abstract}An abstract.\end{abstract}
\begin{IEEEkeywords}flags, history\end{IEEEkeywords}
\section{Introduction}
Some text.
\end{document}
`,
					),
				],
				options: { action: 'pandoc', to: 'docx', lang: 'en' },
			},
		]);
		expect(elsevier.status).toBe(0);
		const french = await wordOf(elsevier);
		// elsarticle's marks: letters in the order of the affiliations.
		const lines = french.text.split('\n');
		expect(lines).toContain('Anne Martina,*');
		expect(lines).toContain('Jean Royb,a');
		expect(lines).toContain('aUniversité de Montréal, Montréal, Canada');
		expect(lines).toContain('bHEC Montréal, Montréal, Canada');
		expect(lines).toContain('*Autrice correspondante');
		expect(lines).toContain('Courriel : anne@example.org (Anne Martin)');
		// The abstract after them, then the keywords.
		const abstract = lines.indexOf('Un résumé.');
		expect(abstract).toBeGreaterThan(lines.indexOf('Résumé'));
		expect(lines.indexOf('Résumé')).toBeGreaterThan(lines.indexOf('*Autrice correspondante'));
		expect(lines[abstract + 1]).toBe('Mots-clés : drapeaux, histoire');
		expect(french.text).not.toContain(' ,histoire');
		// The note on the author, as LaTeX's footnote; the marks out of the
		// file's author property.
		expect(french.xml).toContain('w:footnoteReference');
		const JSZip = require('jszip');
		const zip = await JSZip.loadAsync(Buffer.from(elsevier.output, 'base64'));
		expect(await zip.file('word/footnotes.xml').async('string')).toContain('subvention');
		expect(await zip.file('docProps/core.xml').async('string')).toContain(
			'<dc:creator>Anne Martin; Jean Roy</dc:creator>',
		);

		expect(ieee.status).toBe(0);
		const english = (await wordOf(ieee)).text.split('\n');
		// IEEEtran's blocks, which Pandoc reads as no one.
		expect(english).toContain('Anne Martin1');
		expect(english).toContain('Jean Roy2');
		expect(english).toContain('1Université de Montréal, Montréal, Canada');
		expect(english).toContain('2HEC Montréal, Montréal, Canada');
		expect(english).toContain('Keywords: flags, history');
	}, 120_000);

	// A Word document as Word writes one: its parts, by path.
	const wordDocument = async (parts: Record<string, string | Buffer>) => {
		const JSZip = require('jszip');
		const zip = new JSZip();
		for (const [name, content] of Object.entries(parts)) zip.file(name, content);
		return (await zip.generateAsync({ type: 'nodebuffer' })) as Buffer;
	};
	const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
	const run = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
	const styled = (style: string, inner: string) =>
		`<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${inner}</w:p>`;
	const field = (instruction: string, result: string) =>
		`<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">${instruction}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${result}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
	const picture = (id: string, name: string) =>
		`<w:p><w:r><w:drawing><wp:inline><wp:extent cx="1800000" cy="1200000"/><wp:docPr id="${id.slice(3)}" name="${name}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1800000" cy="1200000"/></a:xfrm><a:prstGeom prst="rect"/></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
	const zotero = (citation: object) =>
		` ADDIN ZOTERO_ITEM CSL_CITATION ${JSON.stringify(citation).replace(/&/g, '&amp;').replace(/</g, '&lt;')} `;
	const AUBIN = {
		id: 7,
		type: 'book',
		title: 'Les drapeaux',
		author: [{ family: 'Aubin', given: 'Paul' }],
		issued: { 'date-parts': [['1997']] },
		publisher: 'Boréal',
		'publisher-place': 'Montréal',
	};
	// A red rectangle, as Word keeps drawings (EMF).
	const EMF =
		'AQAAAFgAAAAAAAAAAAAAAMgAAABkAAAAAAAAAAAAAACsFAAAVgoAACBFTUYAAAEAqAAAAAUAAAACAAAAAAAAAAAAAAAAAAAAAAQAAAADAAAOAQAAywAAACcAAAAYAAAAAQAAAAAAAAD/AAAAAAAAACUAAAAMAAAAAQAAACsAAAAYAAAACgAAAAoAAAC+AAAAWgAAAA4AAAAUAAAAAAAAABAAAAAUAAAA';
	const PNG =
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

	it('imports a Word document: pictures, captions, citations, comments and changes', async () => {
		const body = [
			styled('Title', run('Les drapeaux')),
			styled('Heading1', run('Introduction')),
			`<w:p>${run('Selon ')}${field(
				zotero({
					citationID: 'a',
					properties: { formattedCitation: '(Aubin, 1997, p. 112)' },
					citationItems: [{ id: 7, itemData: AUBIN, locator: '112', label: 'page' }],
				}),
				run('(Aubin, 1997, p. 112)'),
			)}${run(', il date de 1832. ')}<w:commentRangeStart w:id="0"/><w:commentRangeStart w:id="1"/>${run('Texte commenté.')}<w:commentRangeEnd w:id="0"/><w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="0"/></w:r><w:r><w:commentReference w:id="1"/></w:r>${run(' ')}<w:ins w:id="5" w:author="Jean Roy" w:date="2024-05-02T10:00:00Z">${run('Phrase ajoutée.')}</w:ins><w:del w:id="6" w:author="Jean Roy" w:date="2024-05-02T10:01:00Z"><w:r><w:delText>Phrase retirée.</w:delText></w:r></w:del></w:p>`,
			picture('rId10', 'image1.png'),
			styled(
				'Caption',
				`${run('Figure ')}${field(' SEQ Figure \\* ARABIC ', run('1'))}${run(' : Le drapeau tricolore')}`,
			),
			picture('rId11', 'image2.emf'),
			styled('Heading1', run('Références')),
			styled(
				'Bibliography',
				field(
					' ADDIN ZOTERO_BIBL {"uncited":[],"omitted":[],"custom":[]} CSL_BIBLIOGRAPHY ',
					run('Aubin, P. (1997). Les drapeaux. Boréal.'),
				),
			),
			'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr>',
		].join('');
		const docx = await wordDocument({
			'[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="emf" ContentType="image/x-emf"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/><Override PartName="/word/commentsExtended.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml"/><Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/></Types>`,
			'_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties" Target="docProps/custom.xml"/></Relationships>`,
			'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/><Relationship Id="rId3" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/><Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/><Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.emf"/></Relationships>`,
			'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}</w:body></w:document>`,
			'word/styles.xml': `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:lang w:val="fr-CA"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/></w:style><w:style w:type="paragraph" w:styleId="Bibliography"><w:name w:val="Bibliography"/></w:style></w:styles>`,
			'word/comments.xml': `<?xml version="1.0" encoding="UTF-8"?><w:comments xmlns:w="${W}" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w:comment w:id="0" w:author="Jean Roy" w:date="2024-05-02T09:00:00Z"><w:p w14:paraId="1A2B3C4D">${run('Vérifier cette date.')}</w:p></w:comment><w:comment w:id="1" w:author="Anne Martin" w:date="2024-05-03T09:00:00Z"><w:p w14:paraId="5E6F7A8B">${run('C’est vérifié.')}</w:p></w:comment></w:comments>`,
			'word/commentsExtended.xml': `<?xml version="1.0" encoding="UTF-8"?><w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"><w15:commentEx w15:paraId="1A2B3C4D" w15:done="1"/><w15:commentEx w15:paraId="5E6F7A8B" w15:paraIdParent="1A2B3C4D" w15:done="0"/></w15:commentsEx>`,
			'docProps/custom.xml': `<?xml version="1.0" encoding="UTF-8"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2" name="ZOTERO_PREF_1"><vt:lpwstr>&lt;data&gt;&lt;style id="http://www.zotero.org/styles/apa" locale="fr-CA"/&gt;&lt;/data&gt;</vt:lpwstr></property></Properties>`,
			'word/media/image1.png': Buffer.from(PNG, 'base64'),
			'word/media/image2.emf': Buffer.from(EMF, 'base64'),
		});
		const reply = await ask({
			mainFile: 'Article.docx',
			format: 'latex',
			files: [{ path: 'Article.docx', content: docx.toString('base64') }],
			options: { action: 'pandoc', to: 'latex' },
		});
		expect(reply.status).toBe(0);
		const latex = text(reply);
		const files = Object.fromEntries(
			(reply.artifacts ?? []).map((artifact: Record<string, string>) => [
				artifact.name,
				Buffer.from(artifact.data, 'base64'),
			]),
		);
		// Word's language (fr-CA, as babel has French), its title.
		expect(latex).toMatch(/\{french\}/);
		expect(latex).toContain('\\title{Les drapeaux}');
		expect(latex).toMatch(/\\section\{Introduction\}/);
		// The picture beside the document, at its width in the text (5 cm
		// of 16), as a figure with its caption, which LaTeX numbers.
		expect(latex).toMatch(
			/\\begin\{figure\}[\s\S]*\\includegraphics\[width=0\.31\\(text|line)width[^\]]*\]\{images\/image1\.png\}[\s\S]*\\caption\{Le drapeau tricolore\}/,
		);
		expect(files['images/image1.png']?.subarray(1, 4).toString()).toBe('PNG');
		// Word's drawing, made PDF.
		expect(latex).toContain('{images/image2.pdf}');
		expect(files['images/image2.pdf']?.subarray(0, 5).toString()).toBe('%PDF-');
		// Zotero's citation and references, in biblatex's APA style, the
		// list where Word had it.
		expect(latex).toContain('\\usepackage[style=apa]{biblatex}');
		expect(latex).toContain('\\addbibresource{references.bib}');
		expect(latex).toContain('Selon \\autocite[112]{Aubin1997}, il date de 1832.');
		expect(latex).toContain('\\printbibliography[title={Références}]');
		expect(latex).not.toContain('Aubin, P. (1997)');
		const bib = files['references.bib']?.toString('utf8') ?? '';
		expect(bib).toMatch(/@book\{Aubin1997,/);
		expect(bib).toContain('title = {Les drapeaux}');
		// The comment, done, its reply as a response; the changes as
		// suggestions.
		const encode = (value: string) => Buffer.from(value, 'utf8').toString('base64');
		expect(latex).toMatch(
			new RegExp(
				`\`<### comment id: [\\w-]+, user: Jean Roy, time: 1714640400000, content64: '${encode('Vérifier cette date.').replace(/[+/=]/g, '\\$&')}', responses: \\[<#### response id: '[\\w-]+', user: Anne Martin, time: 1714726800000, content64: '${encode('C’est vérifié.').replace(/[+/=]/g, '\\$&')}' ####/>\\], resolved: true ###>\`Texte\\s+commenté\\.\`</### comment id: [\\w-]+ ###>\``,
			),
		);
		expect(latex).toMatch(
			/`<### review id: ([\w-]+), user: Jean Roy, time: 1714644000000, original: '', responses: \[\], resolved: false ###>`Phrase\s+ajoutée\.`<\/### review id: \1 ###>`/,
		);
		expect(latex).toContain(
			`original: '${encode('Phrase retirée.')}', responses: [], resolved: false ###>\``,
		);
		expect(latex).not.toContain('Phrase retirée');
	}, 120_000);

	it('takes the captions of a Word document, not the sentences about its figures', async () => {
		const plain = (words: string) => `<w:p>${run(words)}</w:p>`;
		const caption = (words: string) => styled('Caption', run(words));
		const table = (cell: string) =>
			`<w:tbl><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc>${plain(cell)}</w:tc></w:tr></w:tbl>`;
		const body = [
			// A sentence above, the caption below.
			plain('Figure 1 montre le drapeau.'),
			picture('rId10', 'image1.png'),
			caption('Figure 1 : Le drapeau'),
			plain('Tableau 1 donne les dates.'),
			table('1832'),
			caption('Tableau 1 : Les dates'),
			// Without a caption, its sentence stays below.
			picture('rId10', 'image1.png'),
			plain('Figure 2 montre la hampe.'),
			// A caption typed without the style, and the label alone.
			picture('rId10', 'image1.png'),
			plain('Figure 3 – La frange'),
			plain('Tableau 2.'),
			table('1997'),
			// Typed above, the real one below.
			plain('Figure 4. Voir aussi l’annexe.'),
			picture('rId10', 'image1.png'),
			caption('Figure 4 Le mât'),
		].join('');
		const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
		const docx = await wordDocument({
			'[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
			'_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="word/document.xml"/></Relationships>`,
			'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relationships}/styles" Target="styles.xml"/><Relationship Id="rId10" Type="${relationships}/image" Target="media/image1.png"/></Relationships>`,
			'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${W}" xmlns:r="${relationships}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}</w:body></w:document>`,
			'word/styles.xml': `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/></w:style></w:styles>`,
			'word/media/image1.png': Buffer.from(PNG, 'base64'),
		});
		const reply = await ask({
			mainFile: 'Article.docx',
			format: 'latex',
			files: [{ path: 'Article.docx', content: docx.toString('base64') }],
			options: { action: 'pandoc', to: 'latex' },
		});
		expect(reply.status).toBe(0);
		const latex = text(reply).replace(/\s+/g, ' ').split('\\begin{document}')[1];
		const captions = [...latex.matchAll(/\\caption\{([^}]*)\}/g)].map((match) => match[1]);
		expect(captions).toEqual(['Le drapeau', 'Les dates', 'La frange', 'Le mât']);
		const pictureAt = (index: number) =>
			[...latex.matchAll(/\\includegraphics/g)][index]?.index ?? -1;
		expect(latex.indexOf('Figure 1 montre le drapeau.')).toBeLessThan(pictureAt(0));
		expect(latex.indexOf('Figure 1 montre le drapeau.')).toBeGreaterThan(-1);
		expect(latex).toContain('Tableau 1 donne les dates.');
		expect(latex.indexOf('Figure 2 montre la hampe.')).toBeGreaterThan(pictureAt(1));
		expect(latex).not.toContain('Tableau 2.');
		expect(latex).toMatch(/Figure 4\. Voir aussi l[’']annexe\./);
	}, 60_000);

	it('says why it cannot convert', async () => {
		const missing = await ask({
			mainFile: 'absent.tex',
			format: 'markdown',
			files: PROJECT,
			options: { action: 'pandoc', to: 'markdown' },
		});
		expect(missing.status).toBe(1);
		expect(missing.log).toContain('Main file not found');
		const outside = await ask({
			mainFile: '../etc/passwd',
			format: 'markdown',
			files: PROJECT,
			options: { action: 'pandoc', to: 'markdown' },
		});
		expect(outside.status).toBe(1);
	}, 60_000);
});
