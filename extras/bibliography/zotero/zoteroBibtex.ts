// extras/bibliography/zotero/zoteroBibtex.ts
// BibTeX entries as Zotero items, and Zotero items as BibTeX entries, so that
// an entry sent to Zotero and later updated from it says what it said: its
// key (Zotero's citationKey field), its type, and its fields. Fields Zotero
// has no place for ride in Extra as « tex.field: value » lines, Better
// BibTeX's convention, and come back from there.
import { toLatex } from '@/utils/bibFromMetadata';
import { cleanPages } from '@/utils/bibCleanup';
import { splitNames } from '@/utils/bibPreview';
import { ACCENTS, LETTERS, LOGOS } from '@/utils/referenceSearch';

// ---------------------------------------------------------------------------
// LaTeX → Zotero's text.

const SYMBOLS: Record<string, string> = {
	textendash: '–',
	textemdash: '—',
	ldots: '…',
	dots: '…',
	textellipsis: '…',
	textquoteleft: '‘',
	textquoteright: '’',
	textquotedblleft: '“',
	textquotedblright: '”',
	guillemotleft: '«',
	guillemotright: '»',
	textregistered: '®',
	texttrademark: '™',
	copyright: '©',
	textcopyright: '©',
	S: '§',
	P: '¶',
	textdegree: '°',
	euro: '€',
	texteuro: '€',
	textbackslash: '\\',
	textasciitilde: '~',
	textasciicircum: '^',
	textunderscore: '_',
	textbar: '|',
	textless: '<',
	textgreater: '>',
	nobreakspace: ' ',
	quad: ' ',
	qquad: ' ',
	relax: '',
	protect: '',
	noopsort: '',
};

// Commands with one argument that Zotero writes as rich text.
const STYLES: Record<string, [string, string]> = {
	emph: ['<i>', '</i>'],
	textit: ['<i>', '</i>'],
	textsl: ['<i>', '</i>'],
	mkbibemph: ['<i>', '</i>'],
	mkbibitalic: ['<i>', '</i>'],
	textbf: ['<b>', '</b>'],
	mkbibbold: ['<b>', '</b>'],
	textsc: ['<span style="font-variant:small-caps;">', '</span>'],
	textsuperscript: ['<sup>', '</sup>'],
	mkbibsuperscript: ['<sup>', '</sup>'],
	textsubscript: ['<sub>', '</sub>'],
};

// Declarations, as {\em text}: the rest of their group.
const DECLARATIONS: Record<string, [string, string]> = {
	em: STYLES.emph,
	it: STYLES.emph,
	itshape: STYLES.emph,
	sl: STYLES.emph,
	slshape: STYLES.emph,
	bf: STYLES.textbf,
	bfseries: STYLES.textbf,
	sc: STYLES.textsc,
	scshape: STYLES.textsc,
};

const VERBATIM_COMMANDS = new Set(['url', 'path', 'nolinkurl']);

/**
 * BibTeX text as Zotero keeps it: accents and commands as the characters
 * they make, math left as written. With `rich` (titles), \emph{…} and its
 * kin become Zotero's tags, and a group of braces that keeps a word's case,
 * as {DNA}, becomes <span class="nocase">DNA</span>.
 */
export function latexToZoteroText(value: string, rich = false): string {
	const text = value;
	let i = 0;

	const skipSpaces = () => {
		while (i < text.length && /\s/.test(text[i])) i++;
	};

	// The letter an accent goes on: « e », « {e} », « \i », « {\i} ».
	const accentBase = (): string => {
		skipSpaces();
		let raw = '';
		if (text[i] === '{') {
			const end = closingBrace(text, i);
			raw = text.slice(i + 1, end).trim();
			i = end + 1;
		} else if (text[i] === '\\' && /[ij]/.test(text[i + 1] ?? '')) {
			raw = text.slice(i, i + 2);
			i += 2;
		} else if (i < text.length) {
			raw = text[i];
			i++;
		}
		if (raw === '\\i') return 'i';
		if (raw === '\\j') return 'j';
		return convertPiece(raw);
	};

	// A command's argument: a group, a command or one character.
	const argument = (depth: number): string => {
		skipSpaces();
		if (text[i] === '{') {
			i++;
			const inner = group(depth + 1);
			if (text[i] === '}') i++;
			return inner;
		}
		if (text[i] === '\\') return command(depth);
		if (i < text.length) return text[i++];
		return '';
	};

	const rawArgument = (): string => {
		skipSpaces();
		if (text[i] !== '{') return '';
		const end = closingBrace(text, i);
		const raw = text.slice(i + 1, end);
		i = end + 1;
		return raw;
	};

	const command = (depth: number): string => {
		const next = text[i + 1];
		if (next === undefined) {
			i++;
			return '';
		}
		if ('&%$#_{}'.includes(next)) {
			i += 2;
			return next;
		}
		if (next === '\\' || next === ' ') {
			i += 2;
			return ' ';
		}
		if (next in ACCENTS && !/[a-zA-Z]/.test(next)) {
			i += 2;
			const base = accentBase();
			return base ? `${base}${ACCENTS[next]}` : next; // \~{} is a tilde
		}
		const name = /^[a-zA-Z]+/.exec(text.slice(i + 1))?.[0];
		if (!name) {
			i += 2; // \, \; \- \/ and the like
			return next === ',' || next === ';' ? ' ' : '';
		}
		i += 1 + name.length;
		if (name.length === 1 && name in ACCENTS) {
			return `${accentBase()}${ACCENTS[name]}`;
		}
		if (text[i] === '*') i++;
		const symbol = LETTERS[name] ?? LOGOS[name] ?? SYMBOLS[name];
		if (symbol !== undefined) {
			if (text.startsWith('{}', i)) i += 2;
			else if (/[a-zA-Z]/.test(name) && text[i] === ' ') skipSpaces();
			return symbol;
		}
		if (STYLES[name]) {
			const inner = argument(depth);
			return rich ? `${STYLES[name][0]}${inner}${STYLES[name][1]}` : inner;
		}
		if (DECLARATIONS[name]) {
			skipSpaces(); // TeX's: a control word ends at the space after it
			const rest = group(depth);
			return rich
				? `${DECLARATIONS[name][0]}${rest}${DECLARATIONS[name][1]}`
				: rest;
		}
		if (VERBATIM_COMMANDS.has(name)) return rawArgument();
		if (name === 'href') {
			rawArgument();
			return argument(depth);
		}
		// Another command: its argument's text, if it has one.
		const before = i;
		skipSpaces();
		if (text[i] === '{') return argument(depth);
		i = before;
		return '';
	};

	// Text up to the end, or to the « } » closing the group (not read).
	const group = (depth: number): string => {
		let out = '';
		while (i < text.length) {
			const char = text[i];
			if (char === '}') {
				if (depth > 0) return out;
				i++;
				continue;
			}
			if (char === '{') {
				const start = i + 1;
				i++;
				const inner = group(depth + 1);
				if (text[i] === '}') i++;
				const special = text.slice(start).trimStart().startsWith('\\');
				out +=
					rich && depth === 0 && !special && /\p{L}/u.test(inner)
						? `<span class="nocase">${inner}</span>`
						: inner;
				continue;
			}
			if (char === '$') {
				const end = mathEnd(text, i);
				out += text.slice(i, end);
				i = end;
				continue;
			}
			if (char === '\\') {
				out += command(depth);
				continue;
			}
			if (char === '~') {
				out += ' ';
				i++;
				continue;
			}
			if (text.startsWith('---', i)) {
				out += '—';
				i += 3;
				continue;
			}
			if (text.startsWith('--', i)) {
				out += '–';
				i += 2;
				continue;
			}
			if (text.startsWith('``', i)) {
				out += '“';
				i += 2;
				continue;
			}
			if (text.startsWith("''", i)) {
				out += '”';
				i += 2;
				continue;
			}
			if (/\s/.test(char)) {
				out += ' ';
				skipSpaces();
				continue;
			}
			out += char;
			i++;
		}
		return out;
	};

	return group(0).normalize('NFC').replace(/ {2,}/g, ' ').trim();
}

const convertPiece = (raw: string): string => latexToZoteroText(raw);

/** Where the group opened at `open` closes (or the text's end). */
function closingBrace(text: string, open: number): number {
	let depth = 0;
	for (let j = open; j < text.length; j++) {
		if (text[j] === '\\') {
			j++;
			continue;
		}
		if (text[j] === '{') depth++;
		else if (text[j] === '}' && --depth === 0) return j;
	}
	return text.length;
}

/** Past the « $ » (or « $$ ») closing the math opened at `start`. */
function mathEnd(text: string, start: number): number {
	const fence = text.startsWith('$$', start) ? '$$' : '$';
	let j = start + fence.length;
	while (j < text.length) {
		if (text[j] === '\\') {
			j += 2;
			continue;
		}
		if (text.startsWith(fence, j)) return j + fence.length;
		j++;
	}
	return text.length;
}

// ---------------------------------------------------------------------------
// Names.

/** Pieces of `value` cut at `separator`, outside braces. */
function splitOutsideBraces(value: string, separator: RegExp): string[] {
	const parts: string[] = [];
	let depth = 0;
	let start = 0;
	for (let j = 0; j < value.length; j++) {
		const char = value[j];
		if (char === '\\') {
			j++;
			continue;
		}
		if (char === '{') depth++;
		else if (char === '}') depth--;
		else if (depth === 0 && separator.test(char)) {
			parts.push(value.slice(start, j));
			start = j + 1;
		}
	}
	parts.push(value.slice(start));
	return parts.map((part) => part.trim()).filter(Boolean);
}

export type ZoteroCreatorName =
	| { firstName: string; lastName: string }
	| { name: string };

/** A BibTeX name: « Last, First », « Last, Jr, First », « First von Last »,
 * or « {World Health Organization} », which is one name. */
export function zoteroName(raw: string): ZoteroCreatorName {
	const trimmed = raw.trim();
	if (
		trimmed.startsWith('{') &&
		closingBrace(trimmed, 0) === trimmed.length - 1
	) {
		return { name: latexToZoteroText(trimmed.slice(1, -1)) };
	}
	const parts = splitOutsideBraces(trimmed, /,/);
	if (parts.length >= 2) {
		const last = parts.length >= 3 ? `${parts[0]}, ${parts[1]}` : parts[0];
		const first = parts.length >= 3 ? parts.slice(2).join(', ') : parts[1];
		return {
			lastName: latexToZoteroText(last),
			firstName: latexToZoteroText(first),
		};
	}
	const words = splitOutsideBraces(trimmed, /\s/);
	if (words.length <= 1) {
		return { lastName: latexToZoteroText(trimmed), firstName: '' };
	}
	// « von », « de la »: the last name starts at the first word in lower case.
	const particle = words.findIndex(
		(word, index) =>
			index > 0 && index < words.length - 1 && /^[a-z]/.test(word),
	);
	const lastStart = particle > 0 ? particle : words.length - 1;
	return {
		firstName: latexToZoteroText(words.slice(0, lastStart).join(' ')),
		lastName: latexToZoteroText(words.slice(lastStart).join(' ')),
	};
}

// ---------------------------------------------------------------------------
// BibTeX → Zotero.

const BIBTEX_TO_ZOTERO: Record<string, string> = {
	article: 'journalArticle',
	book: 'book',
	mvbook: 'book',
	booklet: 'book',
	manual: 'book',
	proceedings: 'book',
	mvproceedings: 'book',
	collection: 'book',
	mvcollection: 'book',
	reference: 'book',
	inbook: 'bookSection',
	incollection: 'bookSection',
	bookinbook: 'bookSection',
	inreference: 'bookSection',
	suppbook: 'bookSection',
	inproceedings: 'conferencePaper',
	conference: 'conferencePaper',
	phdthesis: 'thesis',
	mastersthesis: 'thesis',
	thesis: 'thesis',
	techreport: 'report',
	report: 'report',
	online: 'webpage',
	electronic: 'webpage',
	www: 'webpage',
	unpublished: 'manuscript',
	patent: 'patent',
	software: 'computerProgram',
	dataset: 'dataset',
	misc: 'document',
};

const ZOTERO_TO_BIBTEX: Record<string, string> = {
	journalArticle: 'article',
	magazineArticle: 'article',
	newspaperArticle: 'article',
	book: 'book',
	bookSection: 'incollection',
	conferencePaper: 'inproceedings',
	thesis: 'phdthesis',
	report: 'techreport',
	webpage: 'online',
	manuscript: 'unpublished',
	patent: 'patent',
	computerProgram: 'software',
	dataset: 'dataset',
	document: 'misc',
};

/** The Zotero item type for a BibTeX entry type. */
export function zoteroItemType(bibType: string): string {
	return BIBTEX_TO_ZOTERO[bibType.toLowerCase()] ?? 'document';
}

/** The BibTeX type Zotero's `itemType` comes back as. */
function bibtexType(itemType: string, thesisType?: string): string {
	if (
		itemType === 'thesis' &&
		/master|mémoire|maîtrise/i.test(thesisType ?? '')
	)
		return 'mastersthesis';
	return ZOTERO_TO_BIBTEX[itemType] ?? 'misc';
}

const THESIS_TYPES: Record<string, string> = {
	phdthesis: 'PhD thesis',
	mastersthesis: "Master's thesis",
};

// Fields of no use outside this file, or Feuillet's own links.
const IGNORED_FIELDS = new Set([
	'remote-id',
	'external-id',
	'file',
	'groups',
	'owner',
	'timestamp',
	'creationdate',
	'modificationdate',
	'citationkey',
]);

const MONTHS = [
	'jan',
	'feb',
	'mar',
	'apr',
	'may',
	'jun',
	'jul',
	'aug',
	'sep',
	'oct',
	'nov',
	'dec',
];

// How month names start, in English and in French.
const MONTH_PREFIXES: Array<[string, number]> = [
	['jan', 1],
	['fe', 2],
	['fé', 2],
	['mar', 3],
	['apr', 4],
	['avr', 4],
	['may', 5],
	['mai', 5],
	['jun', 6],
	['juin', 6],
	['jul', 7],
	['juil', 7],
	['aug', 8],
	['ao', 8],
	['sep', 9],
	['oct', 10],
	['nov', 11],
	['dec', 12],
	['déc', 12],
];

/** 1 to 12 for « 3 », « mar », « March », « juillet »; null otherwise. */
function monthNumber(value: string): number | null {
	const trimmed = value.trim().toLowerCase().replace(/\.$/, '');
	if (/^\d{1,2}$/.test(trimmed)) {
		const number = Number(trimmed);
		return number >= 1 && number <= 12 ? number : null;
	}
	if (trimmed.length < 3) return null;
	return (
		MONTH_PREFIXES.find(([prefix]) => trimmed.startsWith(prefix))?.[1] ?? null
	);
}

const pad = (number: number) => String(number).padStart(2, '0');

/** What Zotero needs to know of an item type to receive an item. */
export interface ZoteroItemSchema {
	itemType: string;
	/** The fields the type has (Zotero refuses others). */
	fields: Set<string>;
	/** Its creator types, the primary one first. */
	creatorTypes: string[];
}

/** An entry as read from its .bib file: field names in lower case, values
 * as written (LaTeX), @string macros replaced. */
export interface BibtexEntryData {
	key: string;
	type: string;
	fields: Record<string, string>;
}

export interface ZoteroCreator {
	creatorType: string;
	firstName?: string;
	lastName?: string;
	name?: string;
}

/**
 * The Zotero item for a BibTeX entry, fitted to `schema`. `origins`, if
 * given, learns which BibTeX field gave each Zotero field.
 */
export function bibtexToZotero(
	entry: BibtexEntryData,
	schema: ZoteroItemSchema,
	origins?: Map<string, string>,
): Record<string, unknown> {
	const type = entry.type.toLowerCase();
	const fields = entry.fields;
	const item: Record<string, unknown> = { itemType: schema.itemType };
	const used = new Set<string>();
	const extra: string[] = [];

	const has = (name: string) => (fields[name] ?? '').trim() !== '';
	const text = (name: string) => latexToZoteroText(fields[name] ?? '');
	/** Puts `value` in the first of `targets` the type has and is still empty. */
	const put = (bibField: string, targets: string[], value: string) => {
		used.add(bibField);
		if (!value) return;
		const target = targets.find(
			(name) => schema.fields.has(name) && !item[name],
		);
		if (target) {
			item[target] = value;
			origins?.set(target, bibField);
		} else used.delete(bibField); // goes to Extra
	};

	// Title.
	if (has('title')) {
		let title = latexToZoteroText(fields.title, true);
		if (has('subtitle')) {
			title += `: ${latexToZoteroText(fields.subtitle, true)}`;
			used.add('subtitle');
		}
		put('title', ['title', 'caseName', 'nameOfAct', 'subject'], title);
	}
	if (has('shorttitle')) put('shorttitle', ['shortTitle'], text('shorttitle'));

	// Creators.
	const creators: ZoteroCreator[] = [];
	const primary = schema.creatorTypes[0] ?? 'author';
	const allowed = (wanted: string) =>
		schema.creatorTypes.includes(wanted)
			? wanted
			: schema.creatorTypes.includes('contributor')
				? 'contributor'
				: primary;
	const addCreators = (bibField: string, creatorType: string) => {
		if (!has(bibField)) return;
		used.add(bibField);
		for (const raw of splitNames(fields[bibField])) {
			if (raw.toLowerCase() === 'others') continue;
			creators.push({ creatorType, ...zoteroName(raw) });
		}
	};
	addCreators(
		'author',
		schema.creatorTypes.includes('author') ? 'author' : primary,
	);
	addCreators('editor', allowed('editor'));
	addCreators('translator', allowed('translator'));
	if (schema.creatorTypes.includes('bookAuthor')) {
		addCreators('bookauthor', 'bookAuthor');
	}
	if (creators.length > 0) item.creators = creators;

	// Date.
	if (has('date')) {
		put(
			'date',
			['date', 'dateEnacted', 'dateDecided', 'issueDate'],
			text('date'),
		);
	} else if (has('year')) {
		const year = text('year');
		const month = has('month') ? monthNumber(text('month')) : null;
		const day = has('day') ? Number.parseInt(text('day'), 10) : Number.NaN;
		let date = year;
		if (month && /^\d{4}$/.test(year)) {
			date = `${year}-${pad(month)}`;
			if (day >= 1 && day <= 31) {
				date += `-${pad(day)}`;
				used.add('day');
			}
			used.add('month');
		} else if (has('month')) {
			date = `${text('month')} ${year}`;
			used.add('month');
		}
		put('year', ['date', 'dateEnacted', 'dateDecided', 'issueDate'], date);
	}

	// Where it was published.
	const journal = has('journal') ? 'journal' : 'journaltitle';
	if (has(journal)) {
		put(journal, ['publicationTitle'], text(journal));
	}
	if (has('booktitle')) {
		put(
			'booktitle',
			['proceedingsTitle', 'bookTitle', 'publicationTitle'],
			latexToZoteroText(fields.booktitle, true),
		);
	}
	if (has('shortjournal')) {
		put('shortjournal', ['journalAbbreviation'], text('shortjournal'));
	}
	if (has('volume')) put('volume', ['volume', 'codeVolume'], text('volume'));
	if (has('number')) {
		put(
			'number',
			['issue', 'reportNumber', 'patentNumber', 'seriesNumber', 'number'],
			text('number'),
		);
	}
	if (has('pages')) {
		put(
			'pages',
			['pages', 'numPages'],
			text('pages').replace(/\s*[–—-]+\s*/g, '-'),
		);
	}
	if (has('pagetotal')) put('pagetotal', ['numPages'], text('pagetotal'));
	if (has('publisher')) {
		put(
			'publisher',
			['publisher', 'institution', 'university'],
			text('publisher'),
		);
	}
	if (has('school')) {
		put('school', ['university', 'institution', 'publisher'], text('school'));
	}
	if (has('institution')) {
		put(
			'institution',
			['institution', 'university', 'publisher'],
			text('institution'),
		);
	}
	if (has('organization')) {
		put('organization', ['publisher', 'institution'], text('organization'));
	}
	const place = has('address') ? 'address' : 'location';
	if (has(place)) put(place, ['place'], text(place));
	if (has('edition')) put('edition', ['edition'], text('edition'));
	if (has('series')) put('series', ['series', 'seriesTitle'], text('series'));

	// Identifiers and the rest.
	if (has('isbn')) put('isbn', ['ISBN'], text('isbn'));
	if (has('issn')) put('issn', ['ISSN'], text('issn'));
	if (has('doi')) {
		put(
			'doi',
			['DOI'],
			text('doi').replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, ''),
		);
	}
	const url = has('url')
		? fields.url.trim()
		: /\\url\s*\{([^}]*)\}/.exec(fields.howpublished ?? '')?.[1];
	if (url) {
		put(has('url') ? 'url' : 'howpublished', ['url'], url.replace(/[{}]/g, ''));
	}
	if (has('urldate')) put('urldate', ['accessDate'], text('urldate'));
	if (has('abstract')) put('abstract', ['abstractNote'], text('abstract'));
	const language = has('language') ? 'language' : 'langid';
	if (has(language)) put(language, ['language'], text(language));

	// The kind of thesis or report.
	const kind = has('type') ? text('type') : (THESIS_TYPES[type] ?? '');
	if (kind) {
		const targets = ['thesisType', 'reportType', 'genre', 'websiteType'];
		const target = targets.find((name) => schema.fields.has(name));
		if (target) {
			item[target] = kind;
			origins?.set(target, 'type');
			used.add('type');
		}
	}

	if (has('keywords')) {
		used.add('keywords');
		item.tags = splitOutsideBraces(fields.keywords, /[,;]/).map((tag) => ({
			tag: latexToZoteroText(tag),
		}));
	}

	// Its key, and what Zotero has no field for.
	if (schema.fields.has('citationKey')) item.citationKey = entry.key;
	else extra.push(`Citation Key: ${entry.key}`);
	if (bibtexType(schema.itemType, item.thesisType as string) !== type) {
		extra.push(`tex.entrytype: ${type}`);
	}
	for (const [name, value] of Object.entries(fields)) {
		if (used.has(name) || IGNORED_FIELDS.has(name) || !value.trim()) continue;
		extra.push(`tex.${name}: ${value.replace(/\s+/g, ' ').trim()}`);
	}
	if (extra.length > 0) item.extra = extra.join('\n');
	return item;
}

// ---------------------------------------------------------------------------
// Zotero → BibTeX.

export interface ZoteroItemData {
	itemType: string;
	title?: string;
	creators?: Array<{
		creatorType: string;
		firstName?: string;
		lastName?: string;
		name?: string;
	}>;
	date?: string;
	extra?: string;
	citationKey?: string;
	tags?: Array<{ tag: string; type?: number }>;
	collections?: string[];
	[key: string]: unknown;
}

/** Zotero's text in LaTeX, math written as LaTeX left as it is. */
function latexOf(value: string): string {
	return value
		.split(/(\$[^$]+\$)/)
		.map((piece, index) =>
			index % 2 === 1 && /[\\^_{]/.test(piece) ? piece : toLatex(piece),
		)
		.join('');
}

const nameOf = (creator: {
	firstName?: string;
	lastName?: string;
	name?: string;
}): string => {
	if (creator.name) return `{${latexOf(creator.name)}}`;
	const last = latexOf(creator.lastName ?? '');
	const first = latexOf(creator.firstName ?? '');
	if (!first) return /\s/.test(last) ? `{${last}}` : last;
	return `${last}, ${first}`;
};

// Creators that are the work's authors, whatever Zotero calls them.
const AUTHORS = new Set([
	'author',
	'programmer',
	'artist',
	'director',
	'inventor',
	'presenter',
	'podcaster',
	'cartographer',
	'interviewee',
	'performer',
	'composer',
	'sponsor',
]);

/** What a Zotero item's Extra says: its key, and « tex.field: value ». */
export function readExtra(extra: string | undefined): {
	citationKey?: string;
	fields: Record<string, string>;
} {
	const fields: Record<string, string> = {};
	let citationKey: string | undefined;
	for (const line of (extra ?? '').split(/\r?\n/)) {
		const key = /^\s*citation key\s*:\s*(\S+)\s*$/i.exec(line);
		if (key) {
			citationKey = key[1];
			continue;
		}
		const field = /^\s*(?:tex|bibtex|biblatex)\.([\w-]+)\s*:\s*(.*)$/i.exec(
			line,
		);
		if (field) fields[field[1].toLowerCase()] = field[2].trim();
	}
	return { citationKey, fields };
}

/** A Zotero item as a BibTeX entry: its key (null when Zotero has none for
 * it), its type and its fields, in LaTeX. */
export function zoteroToBibtex(
	data: ZoteroItemData,
	collectionNames: string[] = [],
): { key: string | null; type: string; fields: Record<string, string> } {
	const extra = readExtra(data.extra);
	const value = (name: string): string => {
		const raw = data[name];
		return typeof raw === 'string' ? raw.trim() : '';
	};
	const fields: Record<string, string> = {};
	const set = (name: string, text: string) => {
		if (text && !fields[name]) fields[name] = text;
	};

	const thesisType = value('thesisType');
	const type = (
		extra.fields.entrytype || bibtexType(data.itemType, thesisType)
	).toLowerCase();
	delete extra.fields.entrytype;

	set('title', latexOf(value('title')));
	const creators = data.creators ?? [];
	const names = (wanted: (type: string) => boolean) =>
		creators
			.filter((creator) => wanted(creator.creatorType))
			.map(nameOf)
			.join(' and ');
	set(
		'author',
		names((creatorType) => AUTHORS.has(creatorType)),
	);
	set(
		'editor',
		names((creatorType) => creatorType === 'editor'),
	);
	set(
		'translator',
		names((creatorType) => creatorType === 'translator'),
	);
	set(
		'bookauthor',
		names((creatorType) => creatorType === 'bookAuthor'),
	);

	const date = value('date');
	const year = /\d{4}/.exec(date)?.[0];
	if (year) {
		set('year', year);
		const iso = /^\d{4}-(\d{2})/.exec(date);
		const month = iso
			? Number(iso[1])
			: monthNumber(date.replace(/\d+/g, ' ').trim().split(/\s+/)[0] ?? '');
		if (month && month >= 1 && month <= 12) set('month', MONTHS[month - 1]);
	} else if (date) {
		set('date', latexOf(date));
	}

	const container =
		value('publicationTitle') ||
		value('proceedingsTitle') ||
		value('bookTitle');
	if (container) {
		set(
			['article', 'periodical'].includes(type) ? 'journal' : 'booktitle',
			latexOf(container),
		);
	}
	set('shortjournal', latexOf(value('journalAbbreviation')));
	set('volume', latexOf(value('volume')));
	set(
		'number',
		latexOf(
			value('issue') ||
				value('reportNumber') ||
				value('patentNumber') ||
				value('seriesNumber'),
		),
	);
	if (value('pages')) set('pages', cleanPages(latexOf(value('pages'))));
	set('pagetotal', latexOf(value('numPages')));
	set('publisher', latexOf(value('publisher')));
	set('institution', latexOf(value('institution')));
	set('school', latexOf(value('university')));
	set('address', latexOf(value('place')));
	set('edition', latexOf(value('edition')));
	set('series', latexOf(value('series') || value('seriesTitle')));
	set('isbn', value('ISBN'));
	set('issn', value('ISSN'));
	set('doi', value('DOI'));
	set('url', value('url'));
	set('urldate', /^\d{4}-\d{2}-\d{2}/.exec(value('accessDate'))?.[0] ?? '');
	set('abstract', latexOf(value('abstractNote')));
	set('language', latexOf(value('language')));
	set('shorttitle', latexOf(value('shortTitle')));
	const kind = thesisType || value('reportType') || value('genre');
	if (kind && kind !== THESIS_TYPES[type]) set('type', latexOf(kind));

	const keywords = (data.tags ?? [])
		.filter((tag) => tag.type !== 1) // not Zotero's automatic tags
		.map((tag) => latexOf(tag.tag));
	if (keywords.length > 0) set('keywords', keywords.join(', '));
	if (collectionNames.length > 0) set('groups', collectionNames.join(', '));

	for (const [name, text] of Object.entries(extra.fields)) set(name, text);

	const key = value('citationKey') || extra.citationKey || null;
	return { key, type, fields };
}

/** A month field is written as BibTeX's macro: « month = mar ». */
export function formatBibtexField(name: string, text: string): string {
	if (name === 'month' && MONTHS.includes(text)) return `  ${name} = ${text}`;
	return `  ${name} = {${text}}`;
}

// ---------------------------------------------------------------------------
// A linked entry against its copy in Zotero.

/** Item keys that are not fields of the item's type. */
const STRUCTURAL = new Set([
	'key',
	'version',
	'itemType',
	'creators',
	'tags',
	'collections',
	'relations',
	'dateAdded',
	'dateModified',
	'extra',
	'citationKey',
	'parentItem',
	'deleted',
]);

const DATE_FIELDS = new Set([
	'date',
	'accessDate',
	'dateEnacted',
	'dateDecided',
	'issueDate',
]);

const normal = (value: unknown): string =>
	String(value ?? '')
		.normalize('NFC')
		.replace(/\s+/g, ' ')
		.trim();

/** Year, month and day of a date, as far as it says them. */
function dateParts(value: string): number[] | null {
	const iso = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/.exec(value);
	if (iso) return iso.slice(1).filter(Boolean).map(Number);
	const year = /\b(\d{4})\b/.exec(value);
	if (!year) return null;
	const words = value
		.replace(/[\d,.]+/g, ' ')
		.trim()
		.split(/\s+/);
	const month = words.map(monthNumber).find((number) => number !== null);
	if (!month) return [Number(year[1])];
	const day = /\b(\d{1,2})\b/.exec(value.replace(year[1], ''));
	return day
		? [Number(year[1]), month, Number(day[1])]
		: [Number(year[1]), month];
}

/** Whether Zotero's `remote` says what the entry's `local` says. */
function sameValue(field: string, local: unknown, remote: unknown): boolean {
	const a = normal(local);
	const b = normal(remote);
	if (a === b) return true;
	if (DATE_FIELDS.has(field)) {
		const mine = dateParts(a);
		const theirs = dateParts(b);
		// As precise as the entry: « 1843 » is « March 1843 ».
		if (mine && theirs) return mine.every((part, i) => part === theirs[i]);
	}
	if (field === 'pages' || field === 'numPages') {
		const dashes = (text: string) => text.replace(/\s*[–—-]+\s*/g, '-');
		return dashes(a) === dashes(b);
	}
	if (field === 'DOI') return a.toLowerCase() === b.toLowerCase();
	return false;
}

// The creators the entry has a field for: authors, whatever Zotero calls
// them, editors, translators, book authors.
const CREATOR_FIELDS: Record<string, string> = {
	author: 'author',
	editor: 'editor',
	translator: 'translator',
	bookAuthor: 'bookauthor',
};
const creatorClass = (creatorType: string): string | null =>
	AUTHORS.has(creatorType)
		? 'author'
		: creatorType in CREATOR_FIELDS
			? creatorType
			: null;
const creatorText = (creator: ZoteroCreator): string =>
	creator.name
		? normal(creator.name)
		: `${normal(creator.lastName)}, ${normal(creator.firstName)}`;

// Extra's lines that are Feuillet's (and Better BibTeX's).
const OURS = /^\s*(?:citation key\s*:|(?:tex|bibtex|biblatex)\.)/i;
const CITATION_KEY_LINE = /^\s*citation key\s*:/i;
const lineField = (line: string): string =>
	/^\s*(?:tex|bibtex|biblatex)\.([\w-]+)/i.exec(line)?.[1].toLowerCase() ??
	'key';

export interface ZoteroUpdate {
	/** The BibTeX fields whose values Zotero does not have (empty: none). */
	changed: string[];
	/** The BibTeX fields Zotero's copy has and the entry has not. */
	missing: string[];
	/** The item as Zotero should keep it: its own data, with the entry's. */
	item: Record<string, unknown>;
}

/** The Zotero item type a linked entry should have: its copy's, unless the
 * entry's type is not the one that copy comes back as. */
export function linkedItemType(
	entry: BibtexEntryData,
	current: ZoteroItemData,
): string {
	return zoteroToBibtex(current).type === entry.type.toLowerCase()
		? current.itemType
		: zoteroItemType(entry.type);
}

/**
 * What sending a linked entry would change in its Zotero copy, and the
 * copy with those changes. The entry adds and replaces; it never empties a
 * field Zotero has and it has not, nor shortens a list of names it ends by
 * « and others » (Zotero may know more), and Zotero's own creators,
 * automatic tags, Extra lines and collections stay.
 */
export function zoteroUpdate(
	entry: BibtexEntryData,
	current: ZoteroItemData,
	schema: ZoteroItemSchema,
): ZoteroUpdate {
	const origins = new Map<string, string>();
	const converted = bibtexToZotero(entry, schema, origins);
	const changed = new Set<string>();
	// Lists of names that Zotero's copy has in full, and the entry has not.
	const longer: string[] = [];
	const has = (name: string) => (entry.fields[name] ?? '').trim() !== '';
	const says = (name: string) => has(name) || (SAME_AS[name] ?? []).some(has);
	const goesOn = (field: string) =>
		splitNames(entry.fields[field] ?? '').some(
			(name) => name.toLowerCase() === 'others',
		);
	const typeChanges = schema.itemType !== current.itemType;

	const item: Record<string, unknown> = {};
	for (const [name, value] of Object.entries(current)) {
		if (name === 'dateAdded' || name === 'dateModified') continue;
		// Fields the new type does not have go.
		if (typeChanges && !STRUCTURAL.has(name) && !schema.fields.has(name)) {
			continue;
		}
		item[name] = value;
	}
	if (typeChanges) {
		item.itemType = schema.itemType;
		changed.add('type');
	}

	for (const [name, value] of Object.entries(converted)) {
		if (STRUCTURAL.has(name) || sameValue(name, value, current[name])) continue;
		item[name] = value;
		changed.add(origins.get(name) ?? name);
	}

	// The key: written where Zotero has none, a change where it has another.
	if (typeof converted.citationKey === 'string') {
		const theirs = normal(current.citationKey);
		if (theirs !== converted.citationKey) {
			item.citationKey = converted.citationKey;
			if (theirs) changed.add('key');
		}
	}

	// Creators, class by class: those the entry has replace Zotero's, whose
	// next ones stay behind « and others ».
	const mine = (
		(converted.creators as ZoteroCreator[] | undefined) ?? []
	).filter((creator) => creatorClass(creator.creatorType));
	const theirs = current.creators ?? [];
	const ofClass = (list: ZoteroCreator[], name: string) =>
		list.filter((creator) => creatorClass(creator.creatorType) === name);
	let creatorsChange = false;
	for (const [name, field] of Object.entries(CREATOR_FIELDS)) {
		const local = ofClass(mine, name).map(creatorText);
		if (local.length === 0) continue;
		const remote = ofClass(theirs, name).map(creatorText);
		const compared = goesOn(field) ? remote.slice(0, local.length) : remote;
		if (local.join('\n') !== compared.join('\n')) {
			creatorsChange = true;
			changed.add(field);
		} else if (remote.length > local.length) {
			longer.push(field);
		}
	}
	if (creatorsChange) {
		item.creators = [
			...Object.entries(CREATOR_FIELDS).flatMap(([name, field]) => {
				const local = ofClass(mine, name);
				const remote = ofClass(theirs, name);
				if (local.length === 0) return remote;
				return goesOn(field)
					? [...local, ...remote.slice(local.length)]
					: local;
			}),
			...theirs.filter((creator) => !creatorClass(creator.creatorType)),
		];
	}
	if (typeChanges && Array.isArray(item.creators)) {
		// Roles the new type does not have: Zotero would refuse the item.
		item.creators = (item.creators as ZoteroCreator[]).filter((creator) =>
			schema.creatorTypes.includes(creator.creatorType),
		);
	}

	// Keywords are Zotero's own tags; its automatic ones stay.
	const tags = converted.tags as Array<{ tag: string }> | undefined;
	if (tags) {
		const own = (current.tags ?? []).filter((tag) => tag.type !== 1);
		const sorted = (list: Array<{ tag: string }>) =>
			list
				.map((tag) => normal(tag.tag))
				.sort()
				.join('\n');
		if (sorted(tags) !== sorted(own)) {
			item.tags = [
				...(current.tags ?? []).filter((tag) => tag.type === 1),
				...tags,
			];
			changed.add('keywords');
		}
	}

	// Extra: the entry's lines replace those of its fields; Zotero's of
	// other fields stay, as the user's own do.
	const replaced = (line: string) => {
		if (!OURS.test(line)) return false;
		const field = lineField(line);
		return (
			field === 'key' ||
			field === 'entrytype' ||
			(says(field) && !IGNORED_FIELDS.has(field))
		);
	};
	const lines = (text: unknown) =>
		String(text ?? '')
			.split(/\r?\n/)
			.filter((line) => line.trim());
	const currentLines = lines(current.extra);
	const myLines = lines(converted.extra);
	const theirLines = currentLines.filter(replaced);
	const keyed = theirLines.some((line) => CITATION_KEY_LINE.test(line));
	const compared = (list: string[]) =>
		new Set(
			list.filter((line) => keyed || !CITATION_KEY_LINE.test(line)).map(normal),
		);
	const mySet = compared(myLines);
	const theirSet = compared(theirLines);
	const differing = [
		...[...mySet].filter((line) => !theirSet.has(line)),
		...[...theirSet].filter((line) => !mySet.has(line)),
	];
	for (const line of differing) changed.add(lineField(line));
	const pinsKey =
		!keyed && myLines.some((line) => CITATION_KEY_LINE.test(line));
	if (differing.length > 0 || pinsKey) {
		const extra = [
			...currentLines.filter((line) => !replaced(line)),
			...myLines,
		].join('\n');
		item.extra = extra;
	}

	// What Zotero's copy says that the entry does not.
	const theirFields = zoteroToBibtex(current).fields;
	const missing = Object.keys(theirFields).filter(
		(name) => name !== 'groups' && !says(name), // groups: its collections
	);
	missing.push(...longer);

	return { changed: [...changed], missing, item };
}

// Fields Zotero's copy comes back as, and the entry's fields they were.
const SAME_AS: Record<string, string[]> = {
	journal: ['journaltitle'],
	address: ['location'],
	year: ['date'],
	month: ['date'],
	language: ['langid'],
	pagetotal: ['pages'],
	publisher: ['organization', 'institution', 'school'],
	url: ['howpublished'],
};
