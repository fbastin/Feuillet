// scripts/guideClips.ts
// The guide's films (docs/<fr|en>/media/<name>.mp4) and their stills
// (<name>.jpg, shown before a film plays, and on GitHub): Feuillet filmed in
// Chromium, as a guest of the local build, in each language, with a pointer
// drawn on the page, since a browser films none.
//
//   npm run build && npm run guide:clips [name…]
//
// Needs Chromium for Playwright (`npx playwright-core install chromium`, or
// its path in CHROMIUM) and ffmpeg. Film again after a change to what a film
// shows: the films then show Feuillet as it is.
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
	type BrowserContext,
	type CDPSession,
	type Locator,
	type Page,
	chromium,
} from 'playwright-core';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');

type Language = 'fr' | 'en';
const LANGUAGES: Language[] = ['fr', 'en'];

/** The page, in CSS pixels, filmed at twice that. */
const WIDTH = 1000;
const HEIGHT = 560;
const SCALE = 2;
/** The film's width: the guide shows it at about 770 pixels. */
const FILM_WIDTH = 1600;

/** What the films click, as Feuillet names it in each language. */
const WORDS = {
	fr: {
		locale: 'fr-CA',
		guest: "Essayer en tant qu'invité",
		startGuest: 'Démarrer une session invité',
		newProject: 'Nouveau projet',
		projectName: 'Nom du projet',
		createProject: 'Créer le projet',
		closeBanner: 'Fermer la bannière de mise à niveau',
		focus: 'Mode concentration',
		collapse: 'Replier',
		accept: 'Accepter',
		reject: 'Rejeter',
		cite: 'Citer',
	},
	en: {
		locale: 'en-US',
		guest: 'Try as Guest',
		startGuest: 'Start Guest Session',
		newProject: 'New Project',
		projectName: 'Project Name',
		createProject: 'Create Project',
		closeBanner: 'Dismiss upgrade banner',
		focus: 'Focus mode',
		collapse: 'Collapse',
		accept: 'Accept',
		reject: 'Reject',
		cite: 'Cite',
	},
} satisfies Record<Language, Record<string, string>>;
type Words = (typeof WORDS)[Language];

const base64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

/** A change Camille suggested: `original` replaced by `text`. */
const suggestion = (id: string, original: string, text: string) =>
	`\`<### review id: ${id}, user: Camille, time: ${Date.now() - 2 * 86_400_000}, original: '${base64(original)}', responses: [], resolved: false ###>\`${text}\`</### review id: ${id} ###>\``;

interface Clip {
	/** Its file in docs/<language>/media, without extension. */
	names: Record<Language, string>;
	/** main.tex of the project it shows. */
	text: (language: Language) => string;
	/** The project's other files, each opened once (a tab). */
	files?: Record<string, string>;
	/** Before the film starts: where the caret is, for instance. */
	prepare?: (page: Page, language: Language) => Promise<void>;
	play: (film: Film, words: Words, language: Language) => Promise<void>;
}

/** Puts the caret of the open document just after `text`. */
async function caretAfter(page: Page, text: string): Promise<void> {
	await page.evaluate((after) => {
		const content = document.querySelector('.cm-content') as unknown as {
			cmTile: {
				root: {
					view: {
						state: { doc: { toString(): string } };
						dispatch(spec: unknown): void;
						focus(): void;
					};
				};
			};
		};
		const view = content.cmTile.root.view;
		const at = view.state.doc.toString().indexOf(after);
		if (at < 0) throw new Error(`Not in the document: ${after}`);
		view.dispatch({ selection: { anchor: at + after.length } });
		view.focus();
	}, text);
	await page.waitForTimeout(300);
}

/** A few references, as a project's refs.bib holds them. */
const REFERENCES = String.raw`@article{einstein1935,
  author  = {Einstein, Albert and Podolsky, Boris and Rosen, Nathan},
  title   = {Can Quantum-Mechanical Description of Physical Reality Be Considered Complete?},
  journal = {Physical Review},
  volume  = {47},
  number  = {10},
  pages   = {777--780},
  year    = {1935},
  doi     = {10.1103/PhysRev.47.777}
}

@article{schrodinger1935,
  author  = {Schr{\"o}dinger, Erwin},
  title   = {Die gegenw{\"a}rtige Situation in der Quantenmechanik},
  journal = {Naturwissenschaften},
  volume  = {23},
  number  = {48},
  pages   = {807--812},
  year    = {1935},
  doi     = {10.1007/BF01491891}
}

@article{bell1964,
  author  = {Bell, John S.},
  title   = {On the {Einstein} {Podolsky} {Rosen} Paradox},
  journal = {Physics Physique Fizika},
  volume  = {1},
  number  = {3},
  pages   = {195--200},
  year    = {1964},
  doi     = {10.1103/PhysicsPhysiqueFizika.1.195}
}

@article{aspect1982,
  author  = {Aspect, Alain and Dalibard, Jean and Roger, G{\'e}rard},
  title   = {Experimental Test of {Bell's} Inequalities Using Time-Varying Analyzers},
  journal = {Physical Review Letters},
  volume  = {49},
  number  = {25},
  pages   = {1804--1807},
  year    = {1982},
  doi     = {10.1103/PhysRevLett.49.1804}
}
`;

const CITE_TEXT = {
	fr: {
		before: 'Le paradoxe EPR',
		sentence: "Le paradoxe EPR a lancé le débat sur l'intrication.",
	},
	en: {
		before: 'The EPR paradox',
		sentence: 'The EPR paradox started the debate on entanglement.',
	},
};

const REVIEW_TEXT = {
	fr: {
		added: 'connues depuis longtemps',
		removed: 'même si elles sont lentes',
	},
	en: { added: 'well known', removed: 'even if they are slow' },
};

const CLIPS: Record<string, Clip> = {
	// docs/<language>/editeur.md, editor.md: « Citer ».
	cite: {
		names: { fr: 'citer', en: 'cite' },
		text: (language) => String.raw`\documentclass{article}
${language === 'fr' ? '\\usepackage[french]{babel}\n' : ''}\begin{document}

\section{Introduction}

${CITE_TEXT[language].sentence}

\bibliographystyle{plain}
\bibliography{refs}

\end{document}
`,
		files: { 'refs.bib': REFERENCES },
		prepare: (page, language) => caretAfter(page, CITE_TEXT[language].before),
		async play(film, words) {
			const { page } = film;
			const list = page.locator('.cm-tooltip-autocomplete');
			const type = (text: string) => page.keyboard.type(text, { delay: 80 });

			await film.pause(800);
			// Any words of an entry: its author, its year.
			await type('~\\cite{einstein 1935');
			await list.waitFor();
			await film.pause(900);
			film.still();
			await film.pause(700);
			await page.keyboard.press('Enter');
			await film.pause(1100);
			// The entries of the .bib, searched without the accents.
			await film.moveTo(
				page.locator('.editor-tabs .tab-title', { hasText: 'refs.bib' }),
			);
			await film.click();
			await film.pause(1200);
			await film.moveTo(page.locator('.bib-search input'));
			await film.click();
			await type('schrodinger');
			await film.pause(700);
			await film.moveTo(
				page
					.locator('.bib-entry-table tr', { hasText: 'schrodinger1935' })
					.locator('td')
					.nth(2),
			);
			await film.click();
			await film.pause(900);
			// Cited where the cursor was: in the same \cite.
			await film.moveTo(
				page.locator('.bib-detail-actions button', { hasText: words.cite }),
			);
			await film.click();
			await film.pause(2600);
		},
	},
	// docs/<language>/relecture.md, review.md: « Accepter ou rejeter ».
	review: {
		names: { fr: 'relecture-accepter', en: 'review-accept' },
		text: (language) =>
			language === 'fr'
				? String.raw`\documentclass{article}
\usepackage[french]{babel}
\begin{document}

\section{Introduction}

Les méthodes de décomposition sont ${suggestion('r1', 'anciennes', 'connues depuis longtemps')}.
Elles restent utiles${suggestion('r2', ', même si elles sont lentes', '')}.
Nous les comparons ici sur trois familles d'instances.

\section{Résultats}

Le tableau~\ref{tab:temps} donne les temps de calcul.

\end{document}
`
				: String.raw`\documentclass{article}
\begin{document}

\section{Introduction}

Decomposition methods are ${suggestion('r1', 'old', 'well known')}.
They remain useful${suggestion('r2', ', even if they are slow', '')}.
We compare them here on three families of instances.

\section{Results}

Table~\ref{tab:times} gives the computing times.

\end{document}
`,
		async play(film, words, language) {
			const { page } = film;
			const text = page.locator('.cm-content');
			const bar = (word: string) =>
				page.locator('.cm-review-tooltip-button', { hasText: word });

			await film.pause(1000);
			// A change: click it, and its bar shows above it.
			await film.moveTo(text.getByText(REVIEW_TEXT[language].added));
			await film.click();
			await film.pause(700);
			film.still();
			await film.pause(500);
			await film.moveTo(bar(words.accept), 500);
			await film.click();
			await film.pause(1400);
			await film.moveTo(text.getByText(REVIEW_TEXT[language].removed));
			await film.click();
			await film.pause(1000);
			await film.moveTo(bar(words.reject), 450);
			await film.click();
			await film.pause(1800);
		},
	},
};

/** A pointer, drawn on the page where the mouse is, and a ring at a click:
 * plain JavaScript, as tsx's helpers are not in the page. */
const DRAW_POINTER = `(() => {
	const install = () => {
		if (document.getElementById('film-pointer')) return;
		const pointer = document.createElement('div');
		pointer.id = 'film-pointer';
		pointer.innerHTML = '<svg width="22" height="30" viewBox="0 0 22 30"><path d="M2 2 L2 24 L8 18.5 L12 28 L16 26.3 L12 17 L20 17 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
		Object.assign(pointer.style, {
			position: 'fixed', left: '0', top: '0', zIndex: '2147483647',
			pointerEvents: 'none', transform: 'translate(-100px, -100px)',
			filter: 'drop-shadow(0 1px 2px rgb(0 0 0 / 35%))',
		});
		document.documentElement.append(pointer);
		document.addEventListener('mousemove', (event) => {
			pointer.style.transform = 'translate(' + (event.clientX - 2) + 'px, ' + (event.clientY - 2) + 'px)';
		}, true);
		document.addEventListener('mousedown', (event) => {
			const ring = document.createElement('div');
			Object.assign(ring.style, {
				position: 'fixed', left: (event.clientX - 18) + 'px',
				top: (event.clientY - 18) + 'px', width: '36px', height: '36px',
				borderRadius: '50%', border: '3px solid rgb(39 119 74 / 85%)',
				zIndex: '2147483646', pointerEvents: 'none',
			});
			document.documentElement.append(ring);
			ring.animate(
				[{ transform: 'scale(0.3)', opacity: 1 }, { transform: 'scale(1)', opacity: 0 }],
				{ duration: 450, easing: 'ease-out' },
			).finished.then(() => ring.remove());
		}, true);
	};
	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', install);
	} else {
		install();
	}
})();`;

interface Frame {
	file: string;
	/** When it showed, in milliseconds. */
	at: number;
}

/** What Chromium paints, frame by frame, while a clip plays. */
class Film {
	private x = WIDTH / 2;
	private y = HEIGHT - 60;
	private frames: Frame[] = [];
	private stillAt = 0;
	private ended = 0;
	private session?: CDPSession;

	constructor(
		readonly page: Page,
		private readonly dir: string,
	) {}

	async start(): Promise<void> {
		await this.page.mouse.move(this.x, this.y);
		const session = await this.page.context().newCDPSession(this.page);
		this.session = session;
		session.on('Page.screencastFrame', ({ data, sessionId }) => {
			// A frame on its way when the film stopped is not part of it.
			if (this.ended) return;
			const file = path.join(
				this.dir,
				`frame-${String(this.frames.length).padStart(5, '0')}.png`,
			);
			writeFileSync(file, Buffer.from(data, 'base64'));
			this.frames.push({ file, at: Date.now() });
			session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
		});
		await session.send('Page.startScreencast', {
			format: 'png',
			maxWidth: WIDTH * SCALE,
			maxHeight: HEIGHT * SCALE,
			everyNthFrame: 1,
		});
	}

	async stop(): Promise<void> {
		this.ended = Date.now();
		await this.session?.send('Page.stopScreencast');
		await this.session?.detach();
	}

	pause(ms: number): Promise<void> {
		return this.page.waitForTimeout(ms);
	}

	/** The still: the frame showing now. */
	still(): void {
		this.stillAt = Date.now();
	}

	/** Moves the pointer to the middle of what `target` shows first (a
	 * text may run on two lines). */
	async moveTo(target: Locator, ms = 650): Promise<void> {
		const [toX, toY] = await target.first().evaluate((element) => {
			const box =
				element.getClientRects()[0] ?? element.getBoundingClientRect();
			return [box.x + box.width / 2, box.y + box.height / 2];
		});
		const [fromX, fromY] = [this.x, this.y];
		const steps = Math.max(8, Math.round(ms / 16));
		for (let step = 1; step <= steps; step++) {
			const t = step / steps;
			const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
			this.x = fromX + (toX - fromX) * eased;
			this.y = fromY + (toY - fromY) * eased;
			await this.page.mouse.move(this.x, this.y);
			await this.page.waitForTimeout(ms / steps);
		}
		await this.pause(200);
	}

	async click(): Promise<void> {
		await this.page.mouse.down();
		await this.pause(90);
		await this.page.mouse.up();
	}

	/** The film, as H.264 (every browser plays it), and its still. */
	write(film: string, still: string, cropHeight: number): void {
		if (this.frames.length === 0) throw new Error('No frame was filmed.');
		const list = this.frames.flatMap((frame, index) => {
			const next = this.frames[index + 1]?.at ?? this.ended;
			return [
				`file '${frame.file}'`,
				`duration ${((next - frame.at) / 1000).toFixed(3)}`,
			];
		});
		// The last frame once more, or ffmpeg leaves out its duration.
		list.push(`file '${this.frames[this.frames.length - 1].file}'`);
		const listFile = path.join(this.dir, 'frames.txt');
		writeFileSync(listFile, `${list.join('\n')}\n`);
		const frame = `crop=iw:${cropHeight}:0:0,scale=${FILM_WIDTH}:-2:flags=lanczos`;
		execFileSync('ffmpeg', [
			...['-y', '-loglevel', 'error'],
			...['-f', 'concat', '-safe', '0', '-i', listFile],
			...['-vf', `fps=30,${frame},format=yuv420p`],
			...['-c:v', 'libx264', '-preset', 'veryslow', '-crf', '25'],
			...['-movflags', '+faststart', '-an', film],
		]);
		const shown =
			[...this.frames].reverse().find((f) => f.at <= this.stillAt) ??
			this.frames[0];
		execFileSync('ffmpeg', [
			...['-y', '-loglevel', 'error', '-i', shown.file],
			...['-vf', frame, '-q:v', '6', still],
		]);
	}
}

/** Feuillet, as a guest, on the project main.tex holds `text`. */
async function openProject(
	context: BrowserContext,
	site: string,
	words: Words,
	clip: Clip,
	language: Language,
): Promise<Page> {
	const page = await context.newPage();
	await page.goto(site);
	await page.getByText(words.guest).first().click();
	for (const box of await page.locator('input[type=checkbox]:visible').all()) {
		await box.check();
	}
	await page.getByRole('button', { name: words.startGuest }).click();
	await page.waitForTimeout(1500);
	await page
		.locator(
			`button[title*="${words.newProject}"], button[aria-label*="${words.newProject}"]`,
		)
		.first()
		.click();
	await page.waitForTimeout(500);
	await page.getByLabel(words.projectName).fill('Article');
	await page.getByRole('button', { name: words.createProject }).last().click();
	await page.waitForSelector('.cm-content', { timeout: 20_000 });
	await page.waitForTimeout(1500);
	if (clip.files) {
		await page
			.locator('input[type=file]')
			.first()
			.setInputFiles(
				Object.entries(clip.files).map(([name, content]) => ({
					name,
					mimeType: 'text/plain',
					buffer: Buffer.from(content, 'utf8'),
				})),
			);
		await page.waitForTimeout(2000);
		for (const name of [...Object.keys(clip.files), 'main.tex']) {
			await page.getByText(name, { exact: true }).first().click();
			await page.waitForTimeout(1500);
		}
	}
	await page.evaluate((value) => {
		// CodeMirror's view, as its element holds it.
		const content = document.querySelector('.cm-content') as unknown as {
			cmTile: {
				root: {
					view: {
						state: { doc: { length: number } };
						dispatch(spec: unknown): void;
					};
				};
			};
		};
		const view = content.cmTile.root.view;
		view.dispatch({
			changes: { from: 0, to: view.state.doc.length, insert: value },
		});
	}, clip.text(language));
	await page.waitForTimeout(1500);
	// The editor alone: no banner, no file list, no PDF.
	await page.getByTitle(words.closeBanner).click();
	await page.getByTitle(new RegExp(words.focus)).first().click();
	await page.mouse.move(WIDTH - 50, HEIGHT / 2);
	await page.waitForTimeout(300);
	await page
		.locator(`button[title="${words.collapse}"]:visible`)
		.last()
		.click();
	await page.waitForTimeout(800);
	return page;
}

async function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.once('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			server.close(() =>
				typeof address === 'object' && address
					? resolve(address.port)
					: reject(new Error('No port')),
			);
		});
	});
}

async function serveBuild(): Promise<{ site: string; server: ChildProcess }> {
	const port = await freePort();
	const server = spawn(
		process.execPath,
		[
			path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'),
			'preview',
			...['--host', '127.0.0.1', '--port', String(port), '--strictPort'],
		],
		{ cwd: ROOT, stdio: 'ignore' },
	);
	const site = `http://127.0.0.1:${port}/`;
	for (let attempt = 0; attempt < 60; attempt++) {
		try {
			if ((await fetch(site)).ok) return { site, server };
		} catch {
			// Not up yet.
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	server.kill();
	throw new Error('vite preview did not start.');
}

async function main(): Promise<void> {
	const names = process.argv.slice(2);
	const clips = names.length ? names : Object.keys(CLIPS);
	for (const name of clips) {
		if (!CLIPS[name]) throw new Error(`No clip named ${name}.`);
	}
	if (!existsSync(path.join(DIST, 'index.html'))) {
		throw new Error('Build Feuillet first: npm run build.');
	}
	execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });

	const { site, server } = await serveBuild();
	// Chromium's own scale: its screencast ignores an emulated one.
	const browser = await chromium.launch({
		executablePath: process.env.CHROMIUM || undefined,
		args: [
			`--force-device-scale-factor=${SCALE}`,
			`--window-size=${WIDTH},${HEIGHT}`,
		],
	});
	try {
		for (const name of clips) {
			const clip = CLIPS[name];
			for (const language of LANGUAGES) {
				const words = WORDS[language];
				const context = await browser.newContext({
					locale: words.locale,
					viewport: null,
					colorScheme: 'light',
				});
				// Nothing reaches the servers the build is set up for.
				await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) =>
					route.abort(),
				);
				await context.routeWebSocket(/.*/, (socket) => socket.close());
				await context.addInitScript({ content: DRAW_POINTER });
				const page = await openProject(context, site, words, clip, language);
				await clip.prepare?.(page, language);
				// The film ends where the editor does.
				const editor = await page.locator('.cm-editor').first().boundingBox();
				const bottom = editor ? editor.y + editor.height : HEIGHT;
				const cropHeight = Math.min(HEIGHT, Math.ceil(bottom)) * SCALE;

				const dir = mkdtempSync(path.join(tmpdir(), 'feuillet-film-'));
				try {
					const film = new Film(page, dir);
					await film.start();
					await clip.play(film, words, language);
					await film.stop();
					const media = path.join(ROOT, 'docs', language, 'media');
					mkdirSync(media, { recursive: true });
					const base = path.join(media, clip.names[language]);
					film.write(`${base}.mp4`, `${base}.jpg`, cropHeight);
					console.log(`${path.relative(ROOT, base)}.mp4, .jpg`);
				} finally {
					rmSync(dir, { recursive: true, force: true });
					await context.close();
				}
			}
		}
	} finally {
		await browser.close();
		server.kill();
	}
}

await main();
