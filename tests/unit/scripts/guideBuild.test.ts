/**
 * @jest-environment node
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
	GUIDE_LANGUAGES,
	buildGuide,
	renderPage,
	slugOf,
} from '../../../scripts/guideBuild';
import { GUIDE_TOPICS, guideLanguageOf, guideUrl } from '../../../src/guide';

const ROOT = path.resolve(__dirname, '../../..');
const SOURCE = 'https://github.com/fbastin/Feuillet';
const guide = buildGuide(path.join(ROOT, 'docs'), SOURCE);
const pageAt = new Map(
	guide.pages.map((page) => [`${page.language}/${page.file}`, page]),
);

describe('guide pages', () => {
	it('gives headings the ids GitHub gives them', () => {
		expect(slugOf('Partager un projet')).toBe('partager-un-projet');
		expect(slugOf("Demander à Claude depuis l'éditeur")).toBe(
			'demander-à-claude-depuis-léditeur',
		);
		expect(slugOf('An "Open in Feuillet" badge')).toBe(
			'an-open-in-feuillet-badge',
		);
		expect(slugOf('Un badge « Ouvrir dans Feuillet »')).toBe(
			'un-badge--ouvrir-dans-feuillet-',
		);
		expect(slugOf('Et l’historique Git?')).toBe('et-lhistorique-git');
		expect(slugOf('snake_case & C++')).toBe('snake_case--c');
	});

	it('makes a page of the Markdown, its links going where they should', () => {
		const page = renderPage(
			[
				'# Collaborer',
				'',
				'*[English](../en/collaborating.md)*',
				'',
				'Voir [Relecture](relecture.md#commenter), [le guide](README.md),',
				"[en anglais](../en/review.md), [l'installation](../../deploy/README.md#backups),",
				'[TeXlyre](https://texlyre.org) et [plus bas](#exemple).',
				'',
				'## Exemple',
				'',
				'Un <b>texte</b> et `<code>`.',
				'',
				'### Exemple',
				'',
				'![Badge](../../public/badges/ouvrir-dans-feuillet.svg)',
			].join('\n'),
			'fr',
			'collaborer.md',
			SOURCE,
		);
		expect(page.title).toBe('Collaborer');
		expect(page.file).toBe('collaborer.html');
		expect(page.counterpart).toBe('../en/collaborating.html');
		expect(page.body).not.toContain('English');
		expect(page.body).toContain('<a href="relecture.html#commenter">Relecture</a>');
		expect(page.body).toContain('<a href="index.html">le guide</a>');
		expect(page.body).toContain('<a href="../en/review.html">en anglais</a>');
		expect(page.body).toContain(
			`<a href="${SOURCE}/blob/main/deploy/README.md#backups" rel="noreferrer">`,
		);
		expect(page.body).toContain(
			'<a href="https://texlyre.org" rel="noreferrer">TeXlyre</a>',
		);
		expect(page.body).toContain('<a href="#exemple">plus bas</a>');
		expect(page.body).toContain('src="../../badges/ouvrir-dans-feuillet.svg"');
		// Markup in the text shows as text.
		expect(page.body).toContain('Un &lt;b&gt;texte&lt;/b&gt;');
		expect(page.body).not.toContain('<b>');
		// Repeated headings numbered as on GitHub.
		expect(page.body).toContain('<h2 id="exemple">');
		expect(page.body).toContain('<h3 id="exemple-1">');
		expect(page.sections.map((section) => [section.depth, section.id])).toEqual(
			[
				[1, 'collaborer'],
				[2, 'exemple'],
				[3, 'exemple-1'],
			],
		);
		expect(page.sections[0].text).toContain('Voir Relecture, le guide');
		expect(page.links).toEqual([
			{ from: 'fr/collaborer.html', to: 'fr/relecture.html', id: 'commenter' },
			{ from: 'fr/collaborer.html', to: 'fr/index.html', id: '' },
			{ from: 'fr/collaborer.html', to: 'en/review.html', id: '' },
			{ from: 'fr/collaborer.html', to: 'fr/collaborer.html', id: 'exemple' },
		]);
	});
});

describe('a film of the guide', () => {
	it('plays its film, with its still, and both go with the page', () => {
		const page = renderPage(
			[
				'# Relecture',
				'',
				'[![Une modification acceptée](media/relecture.jpg)](media/relecture.mp4)',
				'',
				'![Un tableau](media/tableau.png) et [le film](media/relecture.mp4).',
			].join('\n'),
			'fr',
			'relecture.md',
			SOURCE,
		);
		expect(page.body).toContain(
			'<video class="guide-film" src="media/relecture.mp4" poster="media/relecture.jpg" aria-label="Une modification acceptée" title="Une modification acceptée" controls muted loop playsinline preload="none"></video>',
		);
		expect(page.body).toContain('<img src="media/tableau.png" alt="Un tableau"');
		expect(page.body).toContain('<a href="media/relecture.mp4">le film</a>');
		expect([...page.media].sort()).toEqual([
			'docs/fr/media/relecture.jpg',
			'docs/fr/media/relecture.mp4',
			'docs/fr/media/tableau.png',
		]);
	});

	it("serves the guide's films and stills beside its pages", () => {
		const films = guide.pages.flatMap((page) => page.media);
		expect(films).toContain('docs/fr/media/relecture-accepter.mp4');
		expect(films).toContain('docs/en/media/review-accept.jpg');
		for (const media of films) {
			const file = guide.files.get(`guide/${media.slice('docs/'.length)}`);
			expect(file).toBeInstanceOf(Uint8Array);
			expect((file as Uint8Array).length).toBeGreaterThan(1000);
		}
	});
});

describe("Feuillet's guide", () => {
	it('has each page in both languages, each linked to the other', () => {
		const counts = GUIDE_LANGUAGES.map(
			(language) => guide.pages.filter((page) => page.language === language).length,
		);
		expect(counts[0]).toBeGreaterThan(5);
		expect(new Set(counts).size).toBe(1);
		for (const page of guide.pages) {
			expect(page.counterpart).toBeDefined();
			const other = path.posix.normalize(
				path.posix.join(page.language, page.counterpart ?? ''),
			);
			expect(pageAt.get(other)?.counterpart).toBe(`../${page.language}/${page.file}`);
		}
	});

	it('lists every page in the contents of its README', () => {
		for (const language of GUIDE_LANGUAGES) {
			const readme = readFileSync(
				path.join(ROOT, 'docs', language, 'README.md'),
				'utf8',
			);
			for (const page of guide.pages.filter(
				(page) => page.language === language && page.file !== 'index.html',
			)) {
				expect(readme).toContain(`](${page.source})`);
			}
		}
	});

	it('has no link to a page or a section that is not there', () => {
		const broken = guide.pages.flatMap((page) =>
			page.links.filter((link) => {
				const target = pageAt.get(link.to);
				return !target || (link.id !== '' && !target.ids.has(link.id));
			}),
		);
		expect(broken).toEqual([]);
	});

	it("opens at sections that are there, from each of Feuillet's places", () => {
		const missing: string[] = [];
		for (const [topic, targets] of Object.entries(GUIDE_TOPICS)) {
			for (const language of GUIDE_LANGUAGES) {
				const [file, id = ''] = targets[language].split('#');
				const page = pageAt.get(`${language}/${file}`);
				if (!page || (id && !page.ids.has(id))) {
					missing.push(`${topic}: ${language}/${targets[language]}`);
				}
			}
		}
		expect(missing).toEqual([]);
	});

	it('writes the pages, their style, script and search', () => {
		const files = [...guide.files.keys()];
		expect(files).toContain('guide/index.html');
		expect(files).toContain('guide/fr/index.html');
		expect(files).toContain('guide/en/collaborating.html');
		const page = guide.files.get('guide/fr/collaborer.html') ?? '';
		const assets = [...page.matchAll(/(?:href|src|data-index)="\.\.\/\.\.\/(assets\/[^"]+)"/g)].map(
			(match) => match[1],
		);
		expect(assets).toHaveLength(3);
		for (const asset of assets) {
			expect(asset).toMatch(/^assets\/[^/]+-[A-Za-z0-9_-]{8}\.(css|js)$/);
			expect(guide.files.has(asset)).toBe(true);
		}
		expect(page).toContain('href="../en/collaborating.html"');
		expect(page).toContain('<a href="collaborer.html" aria-current="page">');
		expect(page).toContain('<a href="#partager-un-projet">Partager un projet</a>');

		const search = guide.files.get(assets.find((asset) => asset.includes('search')) ?? '') ?? '';
		const entries = JSON.parse(search.slice(search.indexOf('=[') + 1, search.lastIndexOf(';')));
		expect(entries).toContainEqual([
			'collaborer.html#partager-un-projet',
			'Collaborer',
			'Partager un projet',
			expect.stringContaining('Partager le projet'),
		]);
	});

	it('opens in the language of the interface', () => {
		expect(guideLanguageOf('fr-CA')).toBe('fr');
		expect(guideLanguageOf('de')).toBe('en');
		expect(guideLanguageOf(undefined)).toBe('en');
		expect(guideUrl('share', 'fr')).toBe(
			'/texlyre/guide/fr/collaborer.html#partager-un-projet',
		);
		expect(guideUrl('home', 'en')).toBe('/texlyre/guide/en/index.html');
	});
});
