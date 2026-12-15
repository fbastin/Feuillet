// scripts/guideBuild.ts
// Feuillet's guide as web pages of the site (vite.config.ts), made from the
// Markdown of docs/fr and docs/en, which GitHub shows as well:
//
//   guide/index.html                    sends the reader to their language
//   guide/<fr|en>/index.html            the language's README.md
//   guide/<fr|en>/<page>.html           each of its other pages
//   assets/guide-<hash>.css, .js        their look, menu and search
//   assets/guide-search-<fr|en>-<hash>.js   what the search looks through
//   guide/<fr|en>/media/                the pictures and films of the pages
//
// The pages list the guide's pages, in the order of the README's contents,
// with the sections of the one being read. Links from page to page become
// links between the web pages, and links to the repository's other files go
// to GitHub. Headings get the ids GitHub gives them, so that a link to a
// section works in both places (src/guide.ts opens the guide at one).
// A film is written as a still that links to it, [![what it shows](media/
// x.jpg)](media/x.mp4): GitHub shows the still, the guide a player
// (scripts/guideClips.ts films them).
// The style and the script carry a hash of their content, as the build's
// other files, so that publishing and offline work treat them alike.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Marked, type Token, type Tokens } from 'marked';

export const GUIDE_LANGUAGES = ['fr', 'en'] as const;
export type GuideLanguage = (typeof GUIDE_LANGUAGES)[number];

/** Where the guide's pages are, from the site's root. */
export const GUIDE_DIR = 'guide';

const WORDS: Record<
	GuideLanguage,
	{
		guide: string;
		home: string;
		language: string;
		search: string;
		empty: string;
		app: string;
		contents: string;
		skip: string;
		previous: string;
		next: string;
		source: string;
		anchor: string;
	}
> = {
	fr: {
		guide: 'Guide de Feuillet',
		home: 'Accueil',
		language: 'Français',
		search: 'Rechercher dans le guide',
		empty: 'Aucun résultat',
		app: 'Ouvrir Feuillet',
		contents: 'Sommaire',
		skip: 'Aller au texte',
		previous: 'Page précédente',
		next: 'Page suivante',
		source: 'Cette page sur GitHub',
		anchor: 'Lien vers cette section',
	},
	en: {
		guide: 'Feuillet guide',
		home: 'Home',
		language: 'English',
		search: 'Search the guide',
		empty: 'No results',
		app: 'Open Feuillet',
		contents: 'Contents',
		skip: 'Skip to the text',
		previous: 'Previous page',
		next: 'Next page',
		source: 'This page on GitHub',
		anchor: 'Link to this section',
	},
};

/** A heading's id, as GitHub makes it (github-slugger), before numbering. */
export function slugOf(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
		.replace(/ /g, '-');
}

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	nbsp: ' ',
};

/** The text of some HTML. */
export function textOf(html: string): string {
	return html
		.replace(/<[^>]*>/g, '')
		.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, name: string) => {
			if (name[0] === '#') {
				const code =
					name[1] === 'x' || name[1] === 'X'
						? Number.parseInt(name.slice(2), 16)
						: Number.parseInt(name.slice(1), 10);
				return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
			}
			return ENTITIES[name] ?? entity;
		});
}

export function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/** The web page of a Markdown file of docs/<language>. */
export function pageFileOf(source: string): string {
	const name = source.replace(/\.md$/, '');
	return name === 'README' ? 'index.html' : `${name}.html`;
}

export interface GuideSection {
	id: string;
	depth: number;
	title: string;
	/** Its text, up to the next heading. */
	text: string;
}

/** A link of a page to a page of the guide, as `<language>/<file>#<id>`. */
export interface GuideLink {
	from: string;
	to: string;
	id: string;
}

export interface GuidePage {
	language: GuideLanguage;
	/** Its Markdown file, in docs/<language>. */
	source: string;
	/** Its web page, in guide/<language>. */
	file: string;
	title: string;
	/** The same page in the other language, from this one. */
	counterpart?: string;
	body: string;
	/** Its h2 and h3, and before them its introduction (depth 1). */
	sections: GuideSection[];
	ids: Set<string>;
	links: GuideLink[];
	/** The pictures and films it shows, from docs/<language>/media. */
	media: string[];
}

interface Target {
	href: string;
	external: boolean;
	/** For a page of the guide: `<language>/<file>`, and the section's id. */
	page?: string;
	id?: string;
	/** For a picture or a film of the guide: its path in the repository. */
	media?: string;
}

/** The pictures and films the guide serves, beside its pages. */
const MEDIA =
	/^docs\/(fr|en)\/media\/[\w.-]+\.(jpe?g|png|webp|svg|gif|mp4|webm)$/;
const FILM = /\.(mp4|webm)$/;

/** Where a link of docs/<language>/<source> goes, from its web page. */
export function targetOf(
	href: string,
	language: GuideLanguage,
	source: string,
	sourceUrl: string,
): Target {
	if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) {
		return { href, external: true };
	}
	const hashAt = href.indexOf('#');
	const file = hashAt < 0 ? href : href.slice(0, hashAt);
	const id = hashAt < 0 ? '' : decodeURIComponent(href.slice(hashAt + 1));
	const hash = hashAt < 0 ? '' : href.slice(hashAt);
	if (!file) {
		return {
			href,
			external: false,
			page: `${language}/${pageFileOf(source)}`,
			id,
		};
	}
	const repoPath = path.posix.normalize(
		path.posix.join('docs', language, file),
	);
	const page = repoPath.match(/^docs\/(fr|en)\/([^/]+\.md)$/);
	if (page) {
		const other = page[1] as GuideLanguage;
		const web = pageFileOf(page[2]);
		return {
			href: `${other === language ? web : `../${other}/${web}`}${hash}`,
			external: false,
			page: `${other}/${web}`,
			id,
		};
	}
	if (repoPath === 'docs/README.md') {
		return { href: '../index.html', external: false };
	}
	// guide/<language> is laid out as docs/<language>.
	if (MEDIA.test(repoPath)) {
		return { href: `${file}${hash}`, external: false, media: repoPath };
	}
	// The site serves public/ at its root.
	if (repoPath.startsWith('public/')) {
		return {
			href: `../../${repoPath.slice('public/'.length)}`,
			external: false,
		};
	}
	return {
		href: `${sourceUrl}/blob/main/${repoPath}${hash}`,
		external: true,
	};
}

/** The line under a page's title that links to it in the other language. */
const COUNTERPART_LINE = /^\*\[[^\]]+\]\(([^)\s]+\.md)\)\*$/;

/** A page of docs/<language>, made into HTML. */
export function renderPage(
	markdown: string,
	language: GuideLanguage,
	source: string,
	sourceUrl: string,
): GuidePage {
	const marked = new Marked({ gfm: true });
	const tokens = marked.lexer(markdown);

	let counterpart: string | undefined;
	const lineAt = tokens.findIndex((token) => token.type !== 'space');
	const titleToken = tokens[lineAt];
	const next = tokens.slice(lineAt + 1).find((token) => token.type !== 'space');
	const line =
		next?.type === 'paragraph' ? next.raw.trim().match(COUNTERPART_LINE) : null;
	if (line && next) {
		counterpart = targetOf(line[1], language, source, sourceUrl).href;
		tokens.splice(tokens.indexOf(next), 1);
	}

	const words = WORDS[language];
	const ids = new Set<string>();
	const idOf = new Map<Token, string>();
	const links: GuideLink[] = [];
	const media = new Set<string>();
	const from = `${language}/${pageFileOf(source)}`;
	const inline = new Marked({ gfm: true });
	const plainOf = (heading: Tokens.Heading) =>
		textOf(inline.parseInline(heading.text) as string).trim();

	// The ids, as GitHub numbers them when they repeat.
	const used = new Map<string, number>();
	marked.walkTokens(tokens, (token) => {
		if (token.type !== 'heading') return;
		const slug = slugOf(plainOf(token as Tokens.Heading));
		let id = slug;
		const count = used.get(slug) ?? 0;
		if (count > 0) id = `${slug}-${count}`;
		used.set(slug, count + 1);
		idOf.set(token, id);
		ids.add(id);
	});

	marked.use({
		renderer: {
			heading(token) {
				const inner = this.parser.parseInline(token.tokens);
				const id = idOf.get(token) ?? '';
				if (token.depth === 1)
					return `<h1 id="${escapeHtml(id)}">${inner}</h1>\n`;
				return `<h${token.depth} id="${escapeHtml(id)}">${inner}<a class="guide-anchor" href="#${escapeHtml(encodeURIComponent(id))}" aria-label="${escapeHtml(words.anchor)}">#</a></h${token.depth}>\n`;
			},
			link(token) {
				const target = targetOf(token.href, language, source, sourceUrl);
				if (target.media) media.add(target.media);
				// A film: its still, linked to it.
				const [still] = token.tokens;
				if (
					target.media &&
					FILM.test(target.media) &&
					token.tokens.length === 1 &&
					still.type === 'image'
				) {
					const poster = targetOf(still.href, language, source, sourceUrl);
					if (poster.media) media.add(poster.media);
					const label = escapeHtml((still as Tokens.Image).text);
					return `<video class="guide-film" src="${escapeHtml(target.href)}" poster="${escapeHtml(poster.href)}" aria-label="${label}" title="${label}" controls muted loop playsinline preload="none"></video>`;
				}
				if (target.page) {
					links.push({ from, to: target.page, id: target.id ?? '' });
				}
				const title = token.title ? ` title="${escapeHtml(token.title)}"` : '';
				const rel = target.external ? ' rel="noreferrer"' : '';
				return `<a href="${escapeHtml(target.href)}"${title}${rel}>${this.parser.parseInline(token.tokens)}</a>`;
			},
			image(token) {
				const target = targetOf(token.href, language, source, sourceUrl);
				if (target.media) media.add(target.media);
				return `<img src="${escapeHtml(target.href)}" alt="${escapeHtml(token.text)}" loading="lazy">`;
			},
			// Markup written in the text shows as text, as GitHub's filter
			// would mostly do.
			html(token) {
				return escapeHtml(token.text);
			},
		},
	});
	const body = marked.parser(tokens);

	// The sections, for the contents and the search.
	const sections: GuideSection[] = [];
	const titleOf = (token: Token | undefined) =>
		token?.type === 'heading' ? plainOf(token as Tokens.Heading) : source;
	const title = titleOf(titleToken);
	let current: GuideSection = {
		id: idOf.get(titleToken) ?? '',
		depth: 1,
		title,
		text: '',
	};
	const texts: string[] = [];
	const close = () => {
		current.text = texts.join(' ').replace(/\s+/g, ' ').trim();
		sections.push(current);
		texts.length = 0;
	};
	for (const token of tokens) {
		if (token === titleToken) continue;
		if (token.type === 'heading' && token.depth <= 3) {
			close();
			current = {
				id: idOf.get(token) ?? '',
				depth: token.depth,
				title: plainOf(token as Tokens.Heading),
				text: '',
			};
			continue;
		}
		if (token.type === 'space') continue;
		texts.push(textOf(inline.parser([token])));
	}
	close();

	return {
		language,
		source,
		file: pageFileOf(source),
		title,
		counterpart,
		body,
		sections,
		ids,
		links,
		media: [...media],
	};
}

/** The pages of docs/<language>, in the order of its README's contents. */
export function pagesOf(
	docsDir: string,
	language: GuideLanguage,
	sourceUrl: string,
): GuidePage[] {
	const dir = path.join(docsDir, language);
	const sources = readdirSync(dir)
		.filter((name) => name.endsWith('.md'))
		.sort();
	const pages = new Map(
		sources.map((source) => [
			source,
			renderPage(
				readFileSync(path.join(dir, source), 'utf8'),
				language,
				source,
				sourceUrl,
			),
		]),
	);

	const order = ['README.md'];
	const contents = new Marked()
		.lexer(readFileSync(path.join(dir, 'README.md'), 'utf8'))
		.find((token) => token.type === 'list' && (token as Tokens.List).ordered);
	if (contents) {
		new Marked().walkTokens([contents], (token) => {
			if (token.type !== 'link') return;
			const href = (token as Tokens.Link).href.split('#')[0];
			if (pages.has(href) && !order.includes(href)) order.push(href);
		});
	}
	for (const source of sources) {
		if (!order.includes(source)) order.push(source);
	}
	return order.flatMap((source) => {
		const page = pages.get(source);
		return page ? [page] : [];
	});
}

function hashOf(content: string): string {
	return createHash('sha256').update(content).digest('hex').slice(0, 8);
}

interface Assets {
	css: string;
	js: string;
	search: string;
}

/** The guide's pages, the one being read with its sections. */
function navOf(pages: GuidePage[], page: GuidePage, language: string): string {
	const words = WORDS[page.language];
	const items = pages.map((other) => {
		const label = other.file === 'index.html' ? words.home : other.title;
		const current = other === page ? ' aria-current="page"' : '';
		let toc = '';
		if (other === page) {
			// Its h2, each with its h3.
			const groups: { section: GuideSection; children: GuideSection[] }[] = [];
			for (const section of page.sections) {
				const last = groups[groups.length - 1];
				if (section.depth === 3 && last) last.children.push(section);
				else if (section.depth > 1) groups.push({ section, children: [] });
			}
			const linkOf = (section: GuideSection) =>
				`<a href="#${escapeHtml(encodeURIComponent(section.id))}">${escapeHtml(section.title)}</a>`;
			toc = groups.length
				? `<ol class="guide-toc">${groups
						.map(
							({ section, children }) =>
								`<li>${linkOf(section)}${
									children.length
										? `<ol>${children.map((child) => `<li>${linkOf(child)}</li>`).join('')}</ol>`
										: ''
								}</li>`,
						)
						.join('')}</ol>`
				: '';
		}
		return `<li><a href="${escapeHtml(other.file)}"${current}>${escapeHtml(label)}</a>${toc}</li>`;
	});
	return `<nav id="guide-nav" class="guide-nav" aria-label="${escapeHtml(words.contents)}"><ol>${items.join('')}</ol>${language}</nav>`;
}

function pageHtml(
	pages: GuidePage[],
	page: GuidePage,
	assets: Assets,
	sourceUrl: string,
): string {
	const words = WORDS[page.language];
	const other =
		GUIDE_LANGUAGES.find((language) => language !== page.language) ?? 'en';
	const counterpart = page.counterpart ?? `../${other}/index.html`;
	// In the bar, and in the contents on phones (guide.css).
	const languageLink = `<a class="guide-language" href="${escapeHtml(counterpart)}" hreflang="${other}" lang="${other}">${escapeHtml(WORDS[other].language)}</a>`;
	const at = pages.indexOf(page);
	const previous = pages[at - 1];
	const next = pages[at + 1];
	const pager = [
		previous
			? `<a rel="prev" href="${escapeHtml(previous.file)}"><span>${escapeHtml(words.previous)}</span>${escapeHtml(previous.file === 'index.html' ? words.home : previous.title)}</a>`
			: '<span></span>',
		next
			? `<a rel="next" href="${escapeHtml(next.file)}"><span>${escapeHtml(words.next)}</span>${escapeHtml(next.title)}</a>`
			: '',
	].join('');
	const title =
		page.file === 'index.html' ? words.guide : `${page.title} · ${words.guide}`;
	return `<!DOCTYPE html>
<html lang="${page.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="../../favicon.svg" type="image/svg+xml">
<link rel="alternate" hreflang="${other}" href="${escapeHtml(counterpart)}">
<link rel="stylesheet" href="../../${assets.css}">
<script src="../../${assets.js}"></script>
</head>
<body>
<a class="guide-skip" href="#guide-text">${escapeHtml(words.skip)}</a>
<header class="guide-top">
<button type="button" class="guide-menu" aria-controls="guide-nav" aria-expanded="false" aria-label="${escapeHtml(words.contents)}" title="${escapeHtml(words.contents)}"><span></span></button>
<a class="guide-brand" href="index.html"><img src="../../favicon.svg" alt="" width="28" height="28"><span>${escapeHtml(words.guide)}</span></a>
<div class="guide-search" role="search" data-index="../../${assets.search}" data-language="${page.language}" data-empty="${escapeHtml(words.empty)}">
<input type="search" id="guide-search" role="combobox" aria-controls="guide-results" aria-expanded="false" aria-autocomplete="list" aria-label="${escapeHtml(words.search)}" placeholder="${escapeHtml(words.search)}" autocomplete="off" spellcheck="false">
<ul id="guide-results" class="guide-results" role="listbox" aria-label="${escapeHtml(words.search)}" hidden></ul>
</div>
${languageLink}
<a class="guide-app" href="../../">${escapeHtml(words.app)}</a>
</header>
<div class="guide-layout">
${navOf(pages, page, languageLink)}
<main class="guide-main">
<article id="guide-text" class="guide-text">
${page.body}</article>
<nav class="guide-pager" aria-label="${escapeHtml(words.contents)}">${pager}</nav>
<footer class="guide-footer"><a href="${escapeHtml(`${sourceUrl}/blob/main/docs/${page.language}/${page.source}`)}" rel="noreferrer">${escapeHtml(words.source)}</a></footer>
</main>
</div>
</body>
</html>
`;
}

function chooserHtml(assets: Pick<Assets, 'css' | 'js'>): string {
	const links = GUIDE_LANGUAGES.map(
		(language) =>
			`<li><a href="${language}/index.html" hreflang="${language}" lang="${language}">${escapeHtml(WORDS[language].guide)}</a></li>`,
	).join('');
	return `<!DOCTYPE html>
<html lang="en" data-guide-choose="${GUIDE_LANGUAGES.join(' ')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(WORDS.fr.guide)} · ${escapeHtml(WORDS.en.guide)}</title>
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="../${assets.css}">
<script src="../${assets.js}"></script>
</head>
<body>
<main class="guide-chooser">
<img src="../favicon.svg" alt="" width="64" height="64">
<ul>${links}</ul>
</main>
</body>
</html>
`;
}

/** What the search looks through: [address, page, section, text]. */
function searchOf(pages: GuidePage[]): [string, string, string, string][] {
	return pages.flatMap((page) =>
		page.sections
			.filter((section) => section.text || section.depth > 1)
			.map((section): [string, string, string, string] => [
				section.depth === 1
					? page.file
					: `${page.file}#${encodeURIComponent(section.id)}`,
				page.file === 'index.html' ? WORDS[page.language].guide : page.title,
				section.title,
				section.text,
			]),
	);
}

export interface Guide {
	/** Its files, by path from the site's root. */
	files: Map<string, string | Uint8Array>;
	pages: GuidePage[];
}

/** The guide's files, from docs/ and the style and script in scriptDir. */
export function buildGuide(
	docsDir: string,
	sourceUrl: string,
	scriptDir: string = path.join(path.dirname(docsDir), 'scripts', 'guide'),
): Guide {
	const files = new Map<string, string | Uint8Array>();
	const css = readFileSync(path.join(scriptDir, 'guide.css'), 'utf8');
	const js = readFileSync(path.join(scriptDir, 'guide.js'), 'utf8');
	const shared = {
		css: `assets/guide-${hashOf(css)}.css`,
		js: `assets/guide-${hashOf(js)}.js`,
	};
	files.set(shared.css, css);
	files.set(shared.js, js);
	files.set(`${GUIDE_DIR}/index.html`, chooserHtml(shared));

	const all: GuidePage[] = [];
	for (const language of GUIDE_LANGUAGES) {
		const pages = pagesOf(docsDir, language, sourceUrl);
		const search = `window.feuilletGuideSearch=window.feuilletGuideSearch||{};window.feuilletGuideSearch.${language}=${JSON.stringify(searchOf(pages))};\n`;
		const assets = {
			...shared,
			search: `assets/guide-search-${language}-${hashOf(search)}.js`,
		};
		files.set(assets.search, search);
		for (const page of pages) {
			files.set(
				`${GUIDE_DIR}/${language}/${page.file}`,
				pageHtml(pages, page, assets, sourceUrl),
			);
			for (const media of page.media) {
				const relative = media.slice('docs/'.length);
				files.set(
					`${GUIDE_DIR}/${relative}`,
					readFileSync(path.join(docsDir, relative)),
				);
			}
		}
		all.push(...pages);
	}
	return { files, pages: all };
}
