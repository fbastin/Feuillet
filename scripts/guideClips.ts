// scripts/guideClips.ts
// The guide's films (docs/<fr|en>/media/<name>.mp4) and their stills
// (<name>.jpg, shown before a film plays, and on GitHub): Feuillet filmed in
// Chromium, from the local build, in each language, with a pointer drawn on
// the page, since a browser films none. A film is made as a guest, or, for
// what needs accounts (sharing, compiling on the server, versions), with
// accounts of a collaboration server and a TeX Live server of its own, run
// here with nothing kept (server/collab, server/texlive): the build is
// served as https://feuillet.exemple.org (feuillet.example.org in English),
// the address the guide gives as an example, and reaches only them.
//
//   npm run build && npm run guide:clips [name…]
//
// Needs Chromium for Playwright (`npx playwright-core install chromium`, or
// its path in CHROMIUM) and ffmpeg; for the films with accounts, the
// servers' packages (npm ci in server/collab and server/texlive) and TeX
// Live (latexmk). Film again after a change to what a film shows: the films
// then show Feuillet as it is. FILM_DEBUG=<file.png> prints the page's
// errors, and keeps what it showed when a film fails.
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
	type Browser,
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
		signUp: "S'inscrire",
		share: 'Partager',
		inviteName: 'Nom du compte ou adresse courriel',
		role: 'Rôle',
		invite: 'Inviter',
		versions: 'Versions',
		compare: 'Comparer',
		syncToPdf: "Aller à l'emplacement dans la sortie (SyncTeX)",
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
		signUp: 'Sign up',
		share: 'Share',
		inviteName: 'Account name or email address',
		role: 'Role',
		invite: 'Invite',
		versions: 'Versions',
		compare: 'Compare',
		syncToPdf: 'Jump to location in output (SyncTeX)',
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
	/** Filmed with these accounts, the first one's, on servers of its own,
	 * rather than as a guest. */
	accounts?: string[];
	/** What shows: the editor alone (the default), with the PDF, or the
	 * whole window, the file list and the menus too. */
	layout?: 'editor' | 'editor-pdf' | 'window';
}

/** Where the films with accounts show Feuillet: the guide's example. */
const ORIGINS: Record<Language, string> = {
	fr: 'https://feuillet.exemple.org/',
	en: 'https://feuillet.example.org/',
};

/** The films' accounts' password, on servers that keep nothing. */
const PASSWORD = 'Feuillet-film-2026';

/** Compiles the project, on the films' TeX Live server, until the PDF
 * shows `word`. */
async function compile(page: Page, word: string): Promise<void> {
	await page.locator('.cm-content').first().focus();
	await page.keyboard.press('Control+Enter');
	await page
		.locator('.textLayer span', { hasText: word })
		.first()
		.waitFor({ state: 'attached', timeout: 60_000 });
	await page.waitForTimeout(1500);
}

/** Writes `text` over the open document, as if typed. */
async function setText(page: Page, text: string): Promise<void> {
	await page.evaluate((value) => {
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
	}, text);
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

/** A short paper, to compile, share or change. */
const SYNC_TEXT = {
	fr: {
		title: 'Méthodes de décomposition',
		body: String.raw`\section{Introduction}

Les méthodes de décomposition sont connues depuis longtemps.
Elles restent utiles pour les grands problèmes.

\section{Résultats}

Nous les comparons ici sur trois familles d'instances.
La troisième est la plus difficile.
`,
		/** A word of the PDF, and a line of the text, to go to. */
		pdf: 'comparons',
		text: 'Elles restent',
	},
	en: {
		title: 'Decomposition methods',
		body: String.raw`\section{Introduction}

Decomposition methods have been known for a long time.
They remain useful for large problems.

\section{Results}

We compare them here on three families of instances.
The third one is the hardest.
`,
		pdf: 'compare',
		text: 'They remain',
	},
};

/** The paper's changes, one version each. */
const VERSION_CHANGES: Record<Language, [string, string][]> = {
	fr: [
		['trois familles', 'quatre familles'],
		['La troisième est', 'La dernière est'],
	],
	en: [
		['three families', 'four families'],
		['The third one is', 'The last one is'],
	],
};

/** The paper once its first `step` changes are made. */
function versionsText(language: Language, step: number): string {
	let body = SYNC_TEXT[language].body;
	for (const [from, to] of VERSION_CHANGES[language].slice(0, step)) {
		body = body.replace(from, to);
	}
	return String.raw`\documentclass{article}
${language === 'fr' ? '\\usepackage[french]{babel}\n' : ''}\begin{document}

${body}
\end{document}
`;
}

const CLIPS: Record<string, Clip> = {
	// docs/<language>/collaborer.md, collaborating.md: « Partager un projet ».
	share: {
		names: { fr: 'partager', en: 'share' },
		accounts: ['alex', 'camille'],
		layout: 'window',
		text: (language) => String.raw`\documentclass{article}
${language === 'fr' ? '\\usepackage[french]{babel}\n' : ''}\title{${SYNC_TEXT[language].title}}
\author{Alex}
\begin{document}
\maketitle

${SYNC_TEXT[language].body}
\end{document}
`,
		prepare: (page, language) => compile(page, SYNC_TEXT[language].pdf),
		async play(film, words) {
			const { page } = film;
			await film.pause(900);
			await film.moveTo(
				page.getByRole('button', { name: words.share, exact: true }),
			);
			await film.click();
			await film.pause(1300);
			// An account, by its name, as a reviewer.
			await film.moveTo(page.getByPlaceholder(words.inviteName));
			await film.click();
			await page.keyboard.type('camille', { delay: 90 });
			await film.pause(500);
			const role = page.locator(`select[aria-label="${words.role}"]`).first();
			await film.moveTo(role);
			await film.ring();
			await role.selectOption('reviewer');
			await film.pause(900);
			await film.moveTo(
				page.getByRole('button', { name: words.invite, exact: true }),
			);
			await film.click();
			await film.pause(1600);
			film.still();
			await film.pause(900);
			// Below, the links anyone may open.
			await page.mouse.wheel(0, 420);
			await film.pause(2400);
		},
	},
	// docs/<language>/compiler.md, compiling.md: « Du texte au PDF, et retour ».
	sync: {
		names: { fr: 'pdf-texte', en: 'pdf-text' },
		accounts: ['alex'],
		layout: 'editor-pdf',
		// A small page, whose text the PDF shows large at its width.
		text: (language) => String.raw`\documentclass[11pt]{article}
\usepackage[paperwidth=11cm,paperheight=12cm,margin=7mm]{geometry}
${language === 'fr' ? '\\usepackage[T1]{fontenc}\n\\usepackage[french]{babel}\n' : ''}\pagestyle{empty}
\begin{document}

${SYNC_TEXT[language].body}
\end{document}
`,
		async prepare(page, language) {
			await compile(page, SYNC_TEXT[language].pdf);
			await caretAfter(page, '\\begin{document}');
		},
		async play(film, words, language) {
			const { page } = film;
			await film.pause(1300);
			// A double-click in the PDF: the text, at that line.
			await film.moveTo(
				page.locator('.textLayer span', { hasText: SYNC_TEXT[language].pdf }),
			);
			await film.doubleClick();
			await film.pause(2300);
			film.still();
			await film.pause(500);
			// From the text, the sync button: the PDF, at the cursor.
			await film.moveTo(
				page.locator('.cm-line', { hasText: SYNC_TEXT[language].text }),
			);
			await film.click();
			await film.pause(700);
			await film.moveTo(page.locator(`button[title="${words.syncToPdf}"]`));
			await film.click();
			await film.pause(3000);
		},
	},
	// docs/<language>/versions.md: « Comparer ».
	versions: {
		names: { fr: 'versions', en: 'versions' },
		accounts: ['alex'],
		layout: 'window',
		text: (language) => versionsText(language, 0),
		// Two changes, each a version of its own.
		async prepare(page, language) {
			for (const step of [1, 2]) {
				await page.waitForTimeout(2500);
				await setText(page, versionsText(language, step));
			}
			await page.waitForTimeout(2500);
			await compile(page, SYNC_TEXT[language].pdf);
		},
		async play(film, words) {
			const { page } = film;
			await film.pause(800);
			await film.moveTo(page.locator(`button[title="${words.versions}"]`));
			await film.click();
			await film.pause(1300);
			// The version before the changes, and the last one.
			const compare = page.locator(
				`input[type=checkbox][title="${words.compare}"]`,
			);
			await film.moveTo(compare.nth(2));
			await film.click();
			await film.pause(900);
			await film.moveTo(compare.nth(0));
			await film.click();
			await film.pause(1000);
			await film.moveTo(
				page.locator('.versions-compare').getByText('/main.tex', {
					exact: true,
				}),
			);
			await film.click();
			await film.pause(2200);
			film.still();
			await film.pause(1200);
		},
	},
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
		const ring = (x, y) => {
			const ring = document.createElement('div');
			Object.assign(ring.style, {
				position: 'fixed', left: (x - 18) + 'px',
				top: (y - 18) + 'px', width: '36px', height: '36px',
				borderRadius: '50%', border: '3px solid rgb(39 119 74 / 85%)',
				zIndex: '2147483646', pointerEvents: 'none',
			});
			document.documentElement.append(ring);
			ring.animate(
				[{ transform: 'scale(0.3)', opacity: 1 }, { transform: 'scale(1)', opacity: 0 }],
				{ duration: 450, easing: 'ease-out' },
			).finished.then(() => ring.remove());
		};
		window.__filmRing = ring;
		document.addEventListener('mousedown', (event) => ring(event.clientX, event.clientY), true);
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

	async doubleClick(): Promise<void> {
		await this.page.mouse.dblclick(this.x, this.y, { delay: 60 });
	}

	/** A click's ring alone: on a list whose menu the browser draws apart,
	 * which no film shows, the choice is made without it. */
	async ring(): Promise<void> {
		await this.page.evaluate(
			([x, y]) =>
				(
					window as unknown as { __filmRing(x: number, y: number): void }
				).__filmRing(x, y),
			[this.x, this.y],
		);
		await this.pause(120);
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

/** An account of the films' collaboration server, signed up in `page`,
 * which then shows its projects. */
async function signUp(
	page: Page,
	site: string,
	words: Words,
	name: string,
): Promise<void> {
	await page.goto(site);
	await page.getByRole('button', { name: words.signUp }).first().click();
	await page.locator('#username').fill(name);
	await page.locator('#password').fill(PASSWORD);
	await page.locator('#confirmPassword').fill(PASSWORD);
	for (const box of await page.locator('input[type=checkbox]:visible').all()) {
		await box.check();
	}
	await page.getByRole('button', { name: words.signUp }).last().click();
	await page
		.locator(`button[title*="${words.newProject}"]`)
		.first()
		.waitFor({ timeout: 20_000 });
}

/** Feuillet, as a guest or as the clip's first account, on the project
 * main.tex holds the clip's text, laid out as the clip shows it. */
async function openProject(
	context: BrowserContext,
	site: string,
	words: Words,
	clip: Clip,
	language: Language,
): Promise<Page> {
	const page = await context.newPage();
	if (clip.accounts) {
		await signUp(page, site, words, clip.accounts[0]);
	} else {
		await page.goto(site);
		await page.getByText(words.guest).first().click();
		for (const box of await page
			.locator('input[type=checkbox]:visible')
			.all()) {
			await box.check();
		}
		await page.getByRole('button', { name: words.startGuest }).click();
	}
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
	await setText(page, clip.text(language));
	await page.waitForTimeout(1500);
	const layout = clip.layout ?? 'editor';
	if (!clip.accounts) await page.getByTitle(words.closeBanner).click();
	if (layout !== 'window') {
		await page.getByTitle(new RegExp(words.focus)).first().click();
	}
	if (layout !== 'editor-pdf') {
		// The output folded, if it shows (with nothing compiled, it may not).
		await page.mouse.move(WIDTH - 50, HEIGHT / 2);
		await page.waitForTimeout(300);
		const collapse = page
			.locator(`button[title="${words.collapse}"]:visible`)
			.last();
		if (await collapse.count()) await collapse.click();
	}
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

/** What stops the servers a run started, even when the run is stopped. */
const cleanups = new Set<() => void>();
process.once('exit', () => {
	for (const cleanup of cleanups) cleanup();
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
	process.once(signal, () => process.exit(1));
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
	cleanups.add(() => server.kill());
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

interface Servers {
	/** The collaboration server's address, and the TeX Live server's. */
	collab: string;
	texlive: string;
	stop(): void;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A collaboration server and a TeX Live server of their own for a film,
 * keeping nothing, for the films' origins; a version is saved a moment
 * after a change, not after 30 seconds. */
async function startServers(): Promise<Servers> {
	const dir = mkdtempSync(path.join(tmpdir(), 'feuillet-film-servers-'));
	mkdirSync(path.join(dir, 'collab'));
	const [collabPort, texlivePort] = [await freePort(), await freePort()];
	const env = {
		PATH: process.env.PATH ?? '',
		HOME: process.env.HOME ?? dir,
		HOST: '127.0.0.1',
	};
	const texlive = spawn(
		process.execPath,
		[path.join(ROOT, 'server', 'texlive', 'server.js')],
		{
			cwd: dir,
			stdio: 'ignore',
			env: {
				...env,
				PORT: String(texlivePort),
				WORK_DIR: path.join(dir, 'texlive'),
			},
		},
	);
	const collab = spawn(
		process.execPath,
		[path.join(ROOT, 'server', 'collab', 'server.js')],
		{
			cwd: path.join(dir, 'collab'),
			stdio: 'ignore',
			env: {
				...env,
				PORT: String(collabPort),
				ALLOWED_ORIGINS: Object.values(ORIGINS)
					.map((origin) => origin.slice(0, -1))
					.join(','),
				HISTORY_IDLE_MS: '1500',
			},
		},
	);
	const stop = () => {
		collab.kill();
		texlive.kill();
		rmSync(dir, { recursive: true, force: true });
		cleanups.delete(stop);
	};
	cleanups.add(stop);
	for (const url of [
		`http://127.0.0.1:${texlivePort}/health`,
		`http://127.0.0.1:${collabPort}/`,
	]) {
		for (let attempt = 0; ; attempt++) {
			try {
				await fetch(url);
				break;
			} catch {
				if (attempt === 60) {
					stop();
					throw new Error(`${url} did not start.`);
				}
				await sleep(500);
			}
		}
	}
	return {
		collab: `ws://127.0.0.1:${collabPort}`,
		texlive: `ws://127.0.0.1:${texlivePort}`,
		stop,
	};
}

/** A film's browser, that reaches nothing the build is set up for: as a
 * guest, the build alone; with accounts, the build at the film's origin,
 * set up for the film's servers. */
async function newContext(
	browser: Browser,
	site: string,
	words: Words,
	servers: Servers | null,
	origin: string,
): Promise<BrowserContext> {
	const context = await browser.newContext({
		locale: words.locale,
		viewport: null,
		colorScheme: 'light',
		serviceWorkers: servers ? 'block' : 'allow',
	});
	await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
	await context.addInitScript({ content: DRAW_POINTER });
	if (process.env.FILM_DEBUG) {
		context.on('console', (message) => {
			if (message.type() === 'error') console.log('console:', message.text());
		});
	}
	if (!servers) {
		await context.routeWebSocket(/.*/, (socket) => socket.close());
		return context;
	}
	await context.route(`${origin}**`, async (route) => {
		const url = site + route.request().url().slice(origin.length);
		const response = await fetch(url);
		let body = Buffer.from(await response.arrayBuffer());
		if (/\/userdata(\.mobile)?\.json$/.test(new URL(url).pathname)) {
			body = Buffer.from(
				body
					.toString('utf8')
					.replace(
						/("collab-websocket-server":\s*)"[^"]*"/g,
						`$1"${servers.collab}"`,
					)
					.replace(/("texlive-server":\s*)"[^"]*"/g, `$1"${servers.texlive}"`),
			);
		}
		const headers = Object.fromEntries(
			[...response.headers].filter(
				([name]) =>
					!/^(content-encoding|content-length|transfer-encoding)$/i.test(name),
			),
		);
		await route.fulfill({ status: response.status, headers, body });
	});
	return context;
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
			// The films' origin reaches their servers here, as Feuillet's
			// reaches its own.
			'--disable-features=LocalNetworkAccessChecks',
		],
	});
	try {
		for (const name of clips) {
			const clip = CLIPS[name];
			for (const language of LANGUAGES) {
				const words = WORDS[language];
				const servers = clip.accounts ? await startServers() : null;
				const origin = servers ? ORIGINS[language] : site;
				// The other accounts first, each in a browser of its own.
				for (const name of clip.accounts?.slice(1) ?? []) {
					const other = await newContext(browser, site, words, servers, origin);
					await signUp(await other.newPage(), origin, words, name);
					await other.close();
				}
				const context = await newContext(browser, site, words, servers, origin);
				const dir = mkdtempSync(path.join(tmpdir(), 'feuillet-film-'));
				const removeFrames = () =>
					rmSync(dir, { recursive: true, force: true });
				cleanups.add(removeFrames);
				try {
					const page = await openProject(
						context,
						origin,
						words,
						clip,
						language,
					);
					await clip.prepare?.(page, language);
					// The film ends where the editor does, or the window.
					const editor = await page.locator('.cm-editor').first().boundingBox();
					const bottom =
						editor && clip.layout !== 'window'
							? editor.y + editor.height
							: HEIGHT;
					const cropHeight = Math.min(HEIGHT, Math.ceil(bottom)) * SCALE;

					const film = new Film(page, dir);
					await film.start();
					await clip.play(film, words, language).catch(async (error) => {
						// What the page showed, to see why.
						if (process.env.FILM_DEBUG) {
							await page.screenshot({ path: process.env.FILM_DEBUG });
						}
						throw error;
					});
					await film.stop();
					const media = path.join(ROOT, 'docs', language, 'media');
					mkdirSync(media, { recursive: true });
					const base = path.join(media, clip.names[language]);
					film.write(`${base}.mp4`, `${base}.jpg`, cropHeight);
					console.log(`${path.relative(ROOT, base)}.mp4, .jpg`);
				} finally {
					removeFrames();
					cleanups.delete(removeFrames);
					await context.close();
					servers?.stop();
				}
			}
		}
	} finally {
		await browser.close();
		server.kill();
	}
}

await main();
