// src/utils/citeInsertion.ts
// The citation the entries of a .bib write into a document (« Cite »), at
// its cursor, as its author would: in LaTeX, with the command the document
// cites with most, \cite by default, after a ~ when it follows a word; next
// to a citation, or in it, the key joins it (\cite{a,b}). In Typst, @key;
// in Markdown, Pandoc's [@key], or `; @key` in a citation in brackets.
import type { CitationFormat } from './citationFormats';
import { isCitationCommand, scanCitations } from './latexCitations';

export interface CiteInsertion {
	from: number;
	to: number;
	insert: string;
	/** Where the cursor goes: after the citation. */
	caret: number;
}

// The text read back from the cursor: a citation is shorter.
const BACK = 2000;

/** The command the document cites with most, \cite when it cites none. */
export function citeCommandOf(text: string): string {
	const counts = new Map<string, number>();
	for (const citation of scanCitations(text).citations) {
		const command = citation.command;
		if (!command || citation.commented || /^no/i.test(command)) continue;
		counts.set(command, (counts.get(command) ?? 0) + 1);
	}
	let best = 'cite';
	let most = 0;
	for (const [command, count] of counts) {
		if (count > most) {
			best = command;
			most = count;
		}
	}
	return best;
}

/** The keys of a list, as written between braces or brackets. */
const keysOf = (list: string, separator: RegExp) =>
	list
		.split(separator)
		.map((key) => key.trim().replace(/^-?@\{?|\}$/g, ''))
		.filter(Boolean);

/**
 * Where a key goes in a list that ends at `close`: after its last key,
 * with a separator; nothing when the list has it already.
 */
function joinList(
	key: string,
	list: string,
	close: number,
	separator: string,
	split: RegExp,
	written: string,
): CiteInsertion {
	if (keysOf(list, split).includes(key)) {
		return { from: close, to: close, insert: '', caret: close + 1 };
	}
	const empty = list.trim() === '' || /[,;]\s*$/.test(list);
	const insert = `${empty ? '' : separator}${written}`;
	return { from: close, to: close, insert, caret: close + insert.length + 1 };
}

// A LaTeX citation command and its options, up to its opening brace.
const LATEX_OPEN = /\\([a-zA-Z]+)\*?(?:\s*\[[^[\]{}]*\]){0,2}\s*\{([^{}]*)$/;
const LATEX_CLOSED =
	/\\([a-zA-Z]+)\*?(?:\s*\[[^[\]{}]*\]){0,2}\s*\{([^{}]*)\}$/;

function latexInsertion(text: string, at: number, key: string): CiteInsertion {
	const before = text.slice(Math.max(0, at - BACK), at);
	const after = text.slice(at, at + BACK);
	// In the braces of a citation: the key joins the others.
	const open = LATEX_OPEN.exec(before);
	if (open && isCitationCommand(open[1])) {
		const rest = /^[^{}]*\}/.exec(after);
		if (rest) {
			const close = at + rest[0].length - 1;
			return joinList(
				key,
				open[2] + rest[0].slice(0, -1),
				close,
				',',
				/,/,
				key,
			);
		}
	}
	// Just after a citation: the key joins it.
	const closed = LATEX_CLOSED.exec(before);
	if (closed && isCitationCommand(closed[1])) {
		return joinList(key, closed[2], at - 1, ',', /,/, key);
	}
	// After a word, a ~ keeps the citation on its line.
	const tie = /[\p{L}\p{N})\]}]$/u.test(before) ? '~' : '';
	const insert = `${tie}\\${citeCommandOf(text)}{${key}}`;
	return { from: at, to: at, insert, caret: at + insert.length };
}

/** A space before the citation when it would stick to a word. */
const spaceBefore = (text: string, at: number) =>
	at > 0 && !/[\s([{]/.test(text[at - 1]) ? ' ' : '';

function typstInsertion(text: string, at: number, key: string): CiteInsertion {
	// @key reads letters, digits, _ - . and :, but not a final . or :.
	const plain = /^[\p{L}\p{N}_](?:[\p{L}\p{N}_\-.:]*[\p{L}\p{N}_-])?$/u.test(
		key,
	);
	const citation = plain ? `@${key}` : `#cite(label(${JSON.stringify(key)}))`;
	const insert = `${spaceBefore(text, at)}${citation}`;
	return { from: at, to: at, insert, caret: at + insert.length };
}

const MARKDOWN_OPEN = /\[([^[\]]*@[^[\]]*)$/;
const MARKDOWN_CLOSED = /\[([^[\]]*@[^[\]]*)\]$/;

function markdownInsertion(
	text: string,
	at: number,
	key: string,
): CiteInsertion {
	const before = text.slice(Math.max(0, at - BACK), at);
	const after = text.slice(at, at + BACK);
	// Pandoc's keys: letters, digits and _, with punctuation inside them;
	// others in braces.
	const plain =
		/^[\p{L}\p{N}_](?:[\p{L}\p{N}_:.#$%&\-+?<>~/]*[\p{L}\p{N}_])?$/u.test(key);
	const written = plain ? `@${key}` : `@{${key}}`;
	// In a citation in brackets, or just after one: the key joins it.
	const open = MARKDOWN_OPEN.exec(before);
	if (open) {
		const rest = /^[^[\]]*\]/.exec(after);
		if (rest) {
			const close = at + rest[0].length - 1;
			return joinList(
				key,
				open[1] + rest[0].slice(0, -1),
				close,
				'; ',
				/;/,
				written,
			);
		}
	}
	const closed = MARKDOWN_CLOSED.exec(before);
	if (closed) return joinList(key, closed[1], at - 1, '; ', /;/, written);
	const insert = `${spaceBefore(text, at)}[${written}]`;
	return { from: at, to: at, insert, caret: at + insert.length };
}

/** What citing `key` at `at` writes in a document of `format`. */
export function citeInsertion(
	text: string,
	at: number,
	key: string,
	format: CitationFormat,
): CiteInsertion {
	const position = Math.max(0, Math.min(at, text.length));
	if (format === 'typst') return typstInsertion(text, position, key);
	if (format === 'markdown') return markdownInsertion(text, position, key);
	return latexInsertion(text, position, key);
}
