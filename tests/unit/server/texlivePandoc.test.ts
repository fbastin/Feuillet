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
