// src/utils/pdfToLatex.ts
// The LaTeX of a PDF MinerU has read (server/pdfimport): it gives titles,
// paragraphs with their formulas, tables, figures and references, page by
// page, and this writes them as one would by hand: numbered sections and
// equations rather than their numbers as text, \ref, \eqref and \cite where
// the text names them, a bibliography, footnotes at their marks. What a PDF
// does not say (its macros, its theorem environments) stays as text.
import type { SpellingLanguage } from '../types/spelling';
import { guessLanguage } from './spellingUtils';

export interface PdfCaption {
	content: string;
}

export interface PdfBlock {
	type: string;
	content?: string;
	/** Shares of the page: left, top, right, bottom. */
	bbox?: number[];
	level?: number;
	sub_type?: string;
	captions?: PdfCaption[];
	footnotes?: PdfCaption[];
	/** Goes on with the paragraph before, from another column or page. */
	continues_prev?: boolean;
	/** The figure's file, and its share of the page's width. */
	figure?: string;
	width?: number;
}

export interface PdfDocument {
	pages: { page_idx: number; blocks: PdfBlock[] }[];
}

export interface PdfLatexOptions {
	/** Lines of comment at the top. */
	notes?: string[];
	/** The comment before each page's text, to read it beside the PDF. */
	pageNote?: (page: number) => string;
}

export interface PdfLatex {
	latex: string;
	/** The title, as plain text. */
	title?: string;
	/** Formulas MinerU did not give whole, left as text. */
	unreadFormulas: number;
}

const BABEL: Record<SpellingLanguage, string> = {
	fr: 'french',
	'en-US': 'english',
	'en-GB': 'british',
	de: 'ngerman',
	es: 'spanish',
	it: 'italian',
	'pt-BR': 'brazilian',
	'pt-PT': 'portuguese',
	nl: 'dutch',
	ca: 'catalan',
	pl: 'polish',
	ru: 'russian',
	sv: 'swedish',
	da: 'danish',
	ro: 'romanian',
};

const SPECIALS = new Map<string, string>([
	['\\', '\\textbackslash{}'],
	['~', '\\textasciitilde{}'],
	['^', '\\textasciicircum{}'],
	['<', '\\textless{}'],
	['>', '\\textgreater{}'],
	['|', '\\textbar{}'],
	['\u00a0', '~'],
	['\u202f', '~'],
	['\u2009', '\\,'],
	['\u200b', ''],
	['\u00ad', ''],
	['ﬀ', 'ff'],
	['ﬁ', 'fi'],
	['ﬂ', 'fl'],
	['ﬃ', 'ffi'],
	['ﬄ', 'ffl'],
]);

// Symbols of mathematics alone in the text, which fonts of text lack.
const SYMBOLS = new Map<string, string>([
	['α', '\\alpha'],
	['β', '\\beta'],
	['γ', '\\gamma'],
	['δ', '\\delta'],
	['ε', '\\varepsilon'],
	['ϵ', '\\epsilon'],
	['ζ', '\\zeta'],
	['η', '\\eta'],
	['θ', '\\theta'],
	['ϑ', '\\vartheta'],
	['ι', '\\iota'],
	['κ', '\\kappa'],
	['λ', '\\lambda'],
	['μ', '\\mu'],
	['ν', '\\nu'],
	['ξ', '\\xi'],
	['ο', 'o'],
	['π', '\\pi'],
	['ρ', '\\rho'],
	['ϱ', '\\varrho'],
	['σ', '\\sigma'],
	['ς', '\\varsigma'],
	['τ', '\\tau'],
	['υ', '\\upsilon'],
	['φ', '\\varphi'],
	['ϕ', '\\phi'],
	['χ', '\\chi'],
	['ψ', '\\psi'],
	['ω', '\\omega'],
	['Γ', '\\Gamma'],
	['Δ', '\\Delta'],
	['Θ', '\\Theta'],
	['Λ', '\\Lambda'],
	['Ξ', '\\Xi'],
	['Π', '\\Pi'],
	['Σ', '\\Sigma'],
	['Υ', '\\Upsilon'],
	['Φ', '\\Phi'],
	['Ψ', '\\Psi'],
	['Ω', '\\Omega'],
	['∗', '*'],
	['⋆', '\\star'],
	['★', '\\star'],
	['−', '-'],
	['≤', '\\leq'],
	['≥', '\\geq'],
	['≠', '\\neq'],
	['≈', '\\approx'],
	['≡', '\\equiv'],
	['∼', '\\sim'],
	['≃', '\\simeq'],
	['≪', '\\ll'],
	['≫', '\\gg'],
	['∈', '\\in'],
	['∉', '\\notin'],
	['⊂', '\\subset'],
	['⊆', '\\subseteq'],
	['∪', '\\cup'],
	['∩', '\\cap'],
	['∅', '\\emptyset'],
	['∞', '\\infty'],
	['∂', '\\partial'],
	['∇', '\\nabla'],
	['∑', '\\sum'],
	['∏', '\\prod'],
	['∫', '\\int'],
	['√', '\\surd'],
	['∀', '\\forall'],
	['∃', '\\exists'],
	['→', '\\rightarrow'],
	['←', '\\leftarrow'],
	['↔', '\\leftrightarrow'],
	['⇒', '\\Rightarrow'],
	['⇐', '\\Leftarrow'],
	['⇔', '\\Leftrightarrow'],
	['↦', '\\mapsto'],
	['↑', '\\uparrow'],
	['↓', '\\downarrow'],
	['⊕', '\\oplus'],
	['⊗', '\\otimes'],
	['⊥', '\\perp'],
	['∥', '\\|'],
	['⟨', '\\langle'],
	['⟩', '\\rangle'],
	['⌊', '\\lfloor'],
	['⌋', '\\rfloor'],
	['⌈', '\\lceil'],
	['⌉', '\\rceil'],
	['∧', '\\wedge'],
	['∨', '\\vee'],
	['∘', '\\circ'],
	['⋅', '\\cdot'],
	['∙', '\\bullet'],
	['●', '\\bullet'],
	['⋯', '\\cdots'],
	['′', "'"],
	['□', '\\square'],
	['■', '\\blacksquare'],
	['✓', '\\checkmark'],
	['✗', '\\times'],
	['ℓ', '\\ell'],
	['ℝ', '\\mathbb{R}'],
	['ℕ', '\\mathbb{N}'],
	['ℤ', '\\mathbb{Z}'],
	['ℚ', '\\mathbb{Q}'],
	['ℂ', '\\mathbb{C}'],
	['†', '\\dagger'],
	['‡', '\\ddagger'],
]);

const SYMBOL_RUN = new RegExp(`[${[...SYMBOLS.keys()].join('')}]+`, 'gu');

const decodeEntities = (text: string): string =>
	text
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&(?:#39|apos);/g, "'")
		.replace(/&nbsp;/g, '\u00a0')
		.replace(/&amp;/g, '&');

/** Plain text as LaTeX prints it. */
export const escapeText = (text: string): string => {
	// Greek words (rather than symbols) stay: they are text.
	let out = '';
	let last = 0;
	const plain = (part: string) =>
		part.replace(
			/[\\{}$&#%_^~<>|\u00a0\u202f\u2009\u200b\u00adﬀﬁﬂﬃﬄ]/g,
			(char) => SPECIALS.get(char) ?? `\\${char}`,
		);
	for (const match of text.matchAll(SYMBOL_RUN)) {
		out += plain(text.slice(last, match.index));
		const run = [...match[0]].map((char) => SYMBOLS.get(char));
		out += `$${run.join(' ')}$`;
		last = match.index + match[0].length;
	}
	return out + plain(text.slice(last));
};

const urlArgument = (url: string): string =>
	url.replace(/[\\{}^\s]/g, encodeURIComponent).replace(/[%#]/g, '\\$&');

// ---- Formulas ----

/** Whether TeX can read a formula: its braces, \left and environments. */
export function isWholeFormula(tex: string): boolean {
	let depth = 0;
	for (const [token] of tex.matchAll(/\\[a-zA-Z]+|\\[\s\S]|[{}]/g)) {
		if (token === '{') depth++;
		else if (token === '}' && --depth < 0) return false;
	}
	if (depth !== 0 || /(?:^|[^\\])(?:\\\\)*\\$/.test(tex)) return false;
	const count = (pattern: RegExp) => [...tex.matchAll(pattern)].length;
	if (count(/\\left(?![a-zA-Z])/g) !== count(/\\right(?![a-zA-Z])/g))
		return false;
	const open: string[] = [];
	for (const [, kind, name] of tex.matchAll(
		/\\(begin|end)\s*\{([a-zA-Z]+\*?)\}/g,
	)) {
		if (kind === 'begin') open.push(name);
		else if (open.pop() !== name) return false;
	}
	return open.length === 0 && !/(?:^|[^\\])(?:\\\\)*[$%#]/.test(tex);
}

/** A formula without the spaces models put between its signs. */
export function tidyFormula(tex: string): string {
	return (
		tex
			.replace(
				/\\(mathrm|operatorname|mathbf|mathit|mathsf|text|textrm)\s*\{((?:\s*[A-Za-z]){2,}\s*)\}/g,
				(whole, command: string, letters: string) =>
					/^\s*(?:[A-Za-z]\s+)+[A-Za-z]\s*$/.test(letters)
						? `\\${command}{${letters.replace(/\s+/g, '')}}`
						: whole,
			)
			// Words among the cases of a formula: their spaces are lost.
			.replace(
				/\\(?:text|textrm)\s*\{([^{}]*)\}(?=\s*(\\[a-zA-Z]|[A-Za-z0-9(])?)/g,
				(_, words: string, next?: string) =>
					`\\text{${words}}${/\p{L}$/u.test(words) && next ? '\\ ' : ''}`,
			)
			.replace(
				/\\left\\\{\s*\\begin\{array\}\s*\{\s*(?:[lc]\s*){1,2}\}([\s\S]*?)\\end\{array\}\s*\\right\s*\./g,
				(whole, body: string) =>
					body.includes('\\begin')
						? whole
						: `\\begin{cases}${body.replace(/\\\\\s*$/, '')}\\end{cases}`,
			)
			.replace(/(\\[a-zA-Z]+)\s+(?=[{_^])/g, '$1')
			.replace(/\s*([_^])\s*/g, '$1')
			.replace(/([_^])\{\s*([A-Za-z0-9])\s*\}/g, '$1$2')
			.replace(/\{\s+/g, '{')
			.replace(/\s+\}/g, '}')
			.replace(/\s+([,;.)\]])/g, '$1')
			.replace(/([([])\s+/g, '$1')
			.replace(/(?<![\\A-Za-z])([A-Za-z])\s+\(/g, '$1(')
			.replace(/[ \t]{2,}/g, ' ')
			.trim()
	);
}

// ---- What the text names ----

interface Names {
	labels: Set<string>;
	references: Set<string>;
	/** The footnotes of the page, by their mark, each used once. */
	notes: Map<string, string>;
	/** The footnotes LaTeX has counted so far. */
	noted: number;
	unread: number;
}

const KINDS: [RegExp, string][] = [
	[/^[ée]q/i, 'eq'],
	[/^fig/i, 'fig'],
	[/^tab/i, 'tab'],
	[/^se[ck]/i, 'sec'],
];

const INLINE = new RegExp(
	[
		'\\$(?<math>(?:\\\\[\\s\\S]|[^$\\\\])+)\\$',
		'\\\\(?<escaped>[!-/:-@[-`{-~])',
		'<a\\s+href="(?<address>[^"]*)"[^>]*>(?<anchor>[\\s\\S]*?)</a>',
		'\\[(?<shown>[^\\]]+)\\]\\((?<target>(?:https?|ftp|mailto):(?:[^()\\s]|\\([^()\\s]*\\))+)\\)',
		'<sup>(?<sup>[\\s\\S]*?)</sup>',
		'<sub>(?<sub>[\\s\\S]*?)</sub>',
		'\\*\\*(?<bold>[^*]+)\\*\\*',
		'<(?:strong|b)>(?<strong>[\\s\\S]*?)</(?:strong|b)>',
		'<(?:em|i)>(?<emphasis>[\\s\\S]*?)</(?:em|i)>',
		'(?<![\\w*])\\*(?<star>[^*\\s](?:[^*]*[^*\\s])?)\\*(?![\\w*])',
		'`(?<code>[^`]+)`',
		'(?<tag></?[a-zA-Z][^>]*>)',
		'\\[(?<cited>\\d{1,3}(?:\\s*[,;–-]\\s*\\d{1,3})*)\\]',
		'(?<kind>\\b(?:equations?|eqs?\\.|figures?|figs?\\.|tables?|tableaux?|tabelle|abbildung|sections?|sec\\.|abschnitt)|(?<!\\p{L})[ée]q(?:uations?|s?\\.))(?<gap>[\\s\\u00a0]*)(?:\\((?<inside>\\d+(?:\\.\\d+)*[a-z]?)\\)|(?<number>\\d+(?:\\.\\d+)*)(?<part>[a-z]?)(?![\\p{L}\\d]))',
	].join('|'),
	'giu',
);

const MARK = /^(?:\d{1,2}|[*∗†‡§])$/;

const citedKeys = (cited: string): string[] => {
	const keys: string[] = [];
	for (const part of cited.split(/[,;]/)) {
		const [from, to] = part.split(/[–-]/).map((n) => Number.parseInt(n, 10));
		if (to === undefined) keys.push(String(from));
		else if (to < from || to - from > 100) return [];
		else for (let n = from; n <= to; n++) keys.push(String(n));
	}
	return keys;
};

/** The footnote of a mark, numbered as in the PDF; undefined without one. */
function noteAt(mark: string, names: Names): string | undefined {
	const text = names.notes.get(mark);
	if (text === undefined) return undefined;
	names.notes.delete(mark);
	const number = Number.parseInt(mark, 10);
	if (Number.isNaN(number)) {
		// A sign, which LaTeX gives to the notes of a title only.
		return `\\unnumberednote{${mark === '*' ? '$*$' : escapeText(mark)}}{${text}}`;
	}
	const set =
		number === names.noted + 1 ? '' : `\\setcounter{footnote}{${number - 1}}`;
	names.noted = number;
	return `${set}\\footnote{${text}}`;
}

/** A paragraph as MinerU writes it (Markdown, some HTML), in LaTeX. */
function inline(text: string, names: Names): string {
	const link = (address: string, shown: string) => {
		const url = decodeEntities(address);
		const plain = decodeEntities(
			shown.replace(/<[^>]*>/g, '').replace(/\\([!-/:-@[-`{-~])/g, '$1'),
		);
		const same = (value: string) =>
			decodeURI(value.replace(/%(?![\da-f]{2})/gi, '%25')).replace(/\/$/, '');
		let isUrl = plain === url;
		try {
			isUrl ||= same(plain) === same(url);
		} catch {
			// An address with escapes of its own.
		}
		return isUrl
			? `\\url{${urlArgument(url)}}`
			: `\\href{${urlArgument(url)}}{${inline(shown, names)}}`;
	};
	const literal = (part: string) => escapeText(decodeEntities(part));
	let out = '';
	let last = 0;
	const between = (part: string) =>
		out.endsWith('$') ? part.replace(/^\s+(?=[.,)])/, '') : part;
	for (const match of text.matchAll(INLINE)) {
		const g = match.groups as Record<string, string | undefined>;
		out += literal(between(text.slice(last, match.index)));
		last = match.index + match[0].length;
		if (g.math !== undefined) {
			const mark = g.math.match(/^\s*\^\s*\{?\s*(\d{1,2}|\*)\s*\}?\s*$/)?.[1];
			const note = mark && noteAt(mark, names);
			if (note) out += note;
			else if (isWholeFormula(g.math)) {
				out += `$${tidyFormula(g.math)}$`;
			} else {
				names.unread++;
				out += `\\texttt{${literal(g.math)}}`;
			}
		} else if (g.escaped !== undefined) out += literal(g.escaped);
		else if (g.address !== undefined) out += link(g.address, g.anchor ?? '');
		else if (g.target !== undefined) out += link(g.target, g.shown ?? '');
		else if (g.sup !== undefined) {
			const mark = g.sup.replace(/[\\\s]/g, '').replace('∗', '*');
			const note = noteAt(mark, names);
			if (note) out += note;
			else if (g.sup.trim())
				out += `\\textsuperscript{${inline(g.sup, names)}}`;
		} else if (g.sub !== undefined) {
			// A word beside a footnote's mark looks lowered: it is not.
			const inner = inline(g.sub, names);
			out += /^\p{L}{3,}$/u.test(g.sub) ? inner : `\\textsubscript{${inner}}`;
		} else if (g.bold !== undefined || g.strong !== undefined) {
			const inner = inline(g.bold ?? g.strong ?? '', names);
			// Not around a mark alone.
			out += /^\\(?:textsuperscript|footnote|setcounter|unnumberednote)\b/.test(
				inner,
			)
				? inner
				: `\\textbf{${inner}}`;
		} else if (g.emphasis !== undefined || g.star !== undefined) {
			out += `\\emph{${inline(g.emphasis ?? g.star ?? '', names)}}`;
		} else if (g.code !== undefined) out += `\\texttt{${literal(g.code)}}`;
		else if (g.tag !== undefined) out += /^<br/i.test(g.tag) ? ' ' : '';
		else if (g.cited !== undefined) {
			const keys = citedKeys(g.cited);
			out +=
				keys.length > 0 && keys.every((key) => names.references.has(key))
					? `\\cite{${keys.map((key) => `ref${key}`).join(',')}}`
					: literal(match[0]);
		} else if (g.kind !== undefined) {
			const kind = KINDS.find(([pattern]) => pattern.test(g.kind ?? ''))?.[1];
			const number = g.inside ?? g.number ?? '';
			const label = `${kind}:${number}`;
			const command = kind === 'eq' && g.inside ? '\\eqref' : '\\ref';
			out += names.labels.has(label)
				? `${literal(g.kind)}~${command}{${label}}${g.part ?? ''}`
				: literal(match[0]);
		}
	}
	return out + literal(between(text.slice(last)));
}

/** A paragraph without its markup, for the title and the language. */
export const plainText = (text: string): string =>
	decodeEntities(
		text
			.replace(/<sup>[\s\S]*?<\/sup>|<[^>]*>|\*\*/g, '')
			.replace(/\[([^\]]+)\]\((?:https?|mailto):[^)]*\)/g, '$1')
			.replace(/\$[^$]*\$/g, ' ')
			.replace(/(?<![\w*\\])\*([^*\s](?:[^*]*[^*\s])?)\*(?![\w*])/g, '$1')
			.replace(/\\([!-/:-@[-`{-~])/g, '$1'),
	)
		.replace(/[∗*†‡]+$/, '')
		.replace(/\s+/g, ' ')
		.trim();

// ---- Tables ----

interface Cell {
	text: string;
	across: number;
	down: number;
}

const pipeRow = (line: string): string[] => {
	const cells: string[] = [];
	let cell = '';
	const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
	// MinerU writes \| for a bar of the text, and 2n + 1 \ for one after n.
	for (const [token] of inner.matchAll(/\\+\||\\[\s\S]|[\s\S]/g)) {
		if (token === '|') {
			cells.push(cell.trim());
			cell = '';
		} else if (token.endsWith('|')) {
			cell += `${'\\'.repeat(Math.floor((token.length - 1) / 2))}|`;
		} else cell += token;
	}
	return [...cells, cell.trim()];
};

/** The rows of a table MinerU gives, in Markdown or, merged cells, HTML. */
export function tableRows(content: string): Cell[][] {
	if (/<table/i.test(content)) {
		return [...content.matchAll(/<tr[^>]*>([\s\S]*?)(?=<\/tr>|<tr|$)/gi)]
			.map(([, row]) =>
				[
					...row.matchAll(
						/<t[dh]([^>]*)>([\s\S]*?)(?=<\/t[dh]>|<t[dh][\s>]|$)/gi,
					),
				].map(([, attributes, text]) => {
					const span = (name: string) => {
						const value = Number.parseInt(
							new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, 'i').exec(
								attributes,
							)?.[1] ?? '1',
							10,
						);
						return Math.min(Math.max(value, 1), 50);
					};
					return {
						text: text.trim(),
						across: span('colspan'),
						down: span('rowspan'),
					};
				}),
			)
			.filter((row) => row.length > 0);
	}
	return content
		.split('\n')
		.filter((line) => line.includes('|') && !/^[\s|:-]+$/.test(line))
		.map((line) => pipeRow(line).map((text) => ({ text, across: 1, down: 1 })));
}

function tabular(content: string, names: Names): string | null {
	const rows = tableRows(content);
	if (rows.length === 0) return null;
	// Where each cell goes, those that come down from a row above counted.
	const down: number[] = [];
	const widths: number[] = [];
	const lines: string[] = [];
	let headed = false;
	for (const [index, row] of rows.entries()) {
		const cells: string[] = [];
		let column = 0;
		const skip = () => {
			while (down[column] > 0) {
				down[column]--;
				cells.push('');
				column++;
			}
		};
		for (const cell of row) {
			skip();
			const text = inline(cell.text, names).replace(/\s*\n\s*/g, ' ');
			if (cell.across === 1) {
				widths[column] = Math.max(
					widths[column] ?? 0,
					plainText(cell.text).length,
				);
			}
			let made = cell.down > 1 ? `\\multirow{${cell.down}}{*}{${text}}` : text;
			if (cell.across > 1) made = `\\multicolumn{${cell.across}}{c}{${made}}`;
			cells.push(made);
			for (let n = 0; n < cell.across; n++, column++) {
				widths[column] ??= 0;
				if (cell.down > 1) down[column] = cell.down - 1;
			}
		}
		skip();
		// A \multicolumn stands for its columns: nothing between them.
		lines.push(`${cells.join(' & ')} \\\\`);
		if (!headed && index < rows.length - 1 && !down.some((n) => n > 0)) {
			lines.push('\\midrule');
			headed = true;
		}
	}
	const columns = widths.length;
	const total = widths.reduce((sum, width) => sum + Math.max(width, 3), 0);
	// Wider than a page: columns of a share of it, whose text wraps.
	const wraps = total + columns * 2 > 88;
	const format = wraps
		? widths
				.map((width) => {
					const share = Math.max(width, 3) / total;
					return `p{${Math.max(0.94 * share - 0.02, 0.03).toFixed(3)}\\textwidth}`;
				})
				.join('')
		: 'l'.repeat(columns);
	return [
		...(wraps ? ['\\small'] : []),
		`\\begin{tabular}{${format}}`,
		'\\toprule',
		...lines,
		'\\bottomrule',
		'\\end{tabular}',
	].join('\n');
}

// ---- The document ----

const ABSTRACT =
	/^(?:abstract|r[ée]sum[ée]|zusammenfassung|resumen|riassunto|sommario|resumo|samenvatting|summary)$/i;
const ABSTRACT_START =
	/^(?:\*\*|<strong>)?(?:abstract|r[ée]sum[ée])(?:\*\*|<\/strong>)?\s*(?:[.:—–-]+|(?=\*\*|<\/strong>))\s*(?:\*\*|<\/strong>)?\s*/i;
const CAPTION =
	/^(?:\*\*)?(fig(?:ure|\.)?|abbildung|tab(?:le|leau|elle|\.)?)[\s\u00a0]*(\d+(?:\.\d+)*)(?:\*\*)?\s*[.:–—-]*\s*(?:\*\*(?=\s))?/i;
const NUMBERED = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?[\s\u00a0]+(?=\S)/;
const LETTERED =
	/^(?:(?:appendix|annexe|anhang)\s+)?([A-Z])((?:\.\d{1,2}){0,2})[.:]?[\s\u00a0]+(?=\S)/i;
const ROMAN = /^([IVX]{1,5})\.[\s\u00a0]+(?=\S)/;
const ROMANS = 'I II III IV V VI VII VIII IX X XI XII XIII XIV XV'.split(' ');
const REFERENCE = /^\s*(?:\\?\[(\d{1,3})\\?\]|(\d{1,3})\.)\s+/;
const BULLET = /^\s*(?:[•●▪◦‣–—]|[-*](?=\s))\s*/;
const ITEM = /^\s*\(?(\d{1,2})[.)]\s+/;
const DATE =
	/^(?:\p{L}+\.?,?\s+)?(?:\d{1,2}(?:er|st|nd|rd|th)?\s+)?(?:\p{L}+\s+)?(?:\d{1,2},?\s+)?(?:19|20)\d{2}$/u;
const SECTIONS = ['section', 'subsection', 'subsubsection', 'paragraph'];
const PICTURES = new Set(['image', 'chart', 'seal']);
const LEFT_OUT = new Set([
	'header',
	'footer',
	'page_header',
	'page_footer',
	'page_number',
	'aside_text',
	'page_aside_text',
]);

const TAG = /\\tag\s*\*?\s*\{\s*\(?\s*([^{}()]*?)\s*\)?\s*\}/;

/** The document's text, paragraph by paragraph, to tell its language. */
export const pdfText = (document: PdfDocument): string =>
	document.pages
		.flatMap((page) => page.blocks)
		.filter((block) => block.type === 'text')
		.map((block) => plainText(block.content ?? ''))
		.join('\n');

export function pdfToLatex(
	document: PdfDocument,
	options: PdfLatexOptions = {},
): PdfLatex {
	const names: Names = {
		labels: new Set(),
		references: new Set(),
		notes: new Map(),
		noted: 0,
		unread: 0,
	};
	const all = document.pages.flatMap((page) =>
		page.blocks.map((block) => ({ page: page.page_idx, block })),
	);

	// What the text may name, before writing it.
	let lettered = '';
	for (const { block } of all) {
		const content = block.content ?? '';
		if (block.type === 'paragraph_title') {
			const number = content.match(NUMBERED)?.[1];
			if (number) names.labels.add(`sec:${number}`);
		} else if (block.type === 'equation') {
			const tag = content.match(TAG)?.[1];
			if (tag) names.labels.add(`eq:${tag}`);
		} else if (block.type === 'ref_text') {
			const found = content.match(REFERENCE);
			if (found) names.references.add(found[1] ?? found[2]);
		}
		for (const caption of block.captions ?? []) {
			const found = caption.content.match(CAPTION);
			if (!found) continue;
			const kind = /^tab/i.test(found[1]) ? 'tab' : 'fig';
			names.labels.add(`${kind}:${found[2]}`);
		}
	}
	const written = new Set<string>();
	const label = (name: string): string => {
		if (written.has(name)) return '';
		written.add(name);
		return `\\label{${name}}`;
	};

	// The width of the text, to size its figures.
	let left = 1;
	let right = 0;
	for (const { block } of all) {
		if (block.type !== 'text' || block.bbox?.length !== 4) continue;
		left = Math.min(left, block.bbox[0]);
		right = Math.max(right, block.bbox[2]);
	}
	const textWidth = right > left ? right - left : 0.7;

	// Each part is a paragraph, or what stands as one.
	const parts: string[] = [];
	let lastText = -1;
	let headingAt = -1;
	// A formula belongs to the paragraph before it.
	let afterFormula = false;
	const add = (part: string) => {
		parts.push(part);
		afterFormula = false;
	};

	// ---- Counters, so that numbers are those of the PDF ----
	const counters: Record<string, number> = {};
	const count = (name: string, value: number): string => {
		const set =
			(counters[name] ?? 0) + 1 === value
				? ''
				: `\\setcounter{${name}}{${value - 1}}\n`;
		counters[name] = value;
		return set;
	};
	let roman = false;
	const heading = (raw: string, level: number): string => {
		const make = (depth: number, before: string, title: string, name: string) =>
			`${before}\\${SECTIONS[depth]}{${inline(title, names)}}${label(name)}`;
		const numbered = raw.match(NUMBERED);
		if (numbered) {
			const numbers = numbered[1].split('.').map(Number);
			const depth = numbers.length - 1;
			let before = '';
			for (let at = 0; at < depth; at++) {
				if ((counters[SECTIONS[at]] ?? 0) !== numbers[at]) {
					counters[SECTIONS[at]] = numbers[at];
					before += `\\setcounter{${SECTIONS[at]}}{${numbers[at]}}\n`;
				}
			}
			before += count(SECTIONS[depth], numbers[depth]);
			for (let at = depth + 1; at < 4; at++) counters[SECTIONS[at]] = 0;
			return make(
				depth,
				before,
				raw.slice(numbered[0].length),
				`sec:${numbered[1]}`,
			);
		}
		const romanFound = raw.match(ROMAN);
		const value = romanFound ? ROMANS.indexOf(romanFound[1]) + 1 : 0;
		if (romanFound && value > 0 && (roman || value === 1)) {
			const before = roman
				? ''
				: '\\renewcommand{\\thesection}{\\Roman{section}}\n\\renewcommand{\\thesubsection}{\\Alph{subsection}}\n';
			roman = true;
			const set = count('section', value);
			counters.subsection = 0;
			return make(
				0,
				before + set,
				raw.slice(romanFound[0].length),
				`sec:${romanFound[1]}`,
			);
		}
		const letters = raw.match(LETTERED);
		if (letters) {
			const letter = letters[1].toUpperCase();
			const at = letter.charCodeAt(0) - 64;
			const rest = raw.slice(letters[0].length);
			if (roman && !letters[2] && (counters.subsection ?? 0) + 1 === at) {
				return make(1, count('subsection', at), rest, `sec:${letter}`);
			}
			const next = lettered ? lettered.charCodeAt(0) - 63 : 1;
			const isNext = !letters[2] && at === next;
			const isInside = !!letters[2] && (letter === lettered || at === next);
			if (!roman && (isNext || isInside)) {
				const opens = lettered ? '' : '\\appendix\n';
				if (!lettered) {
					counters.section = 0;
					counters.subsection = 0;
				}
				lettered = letter;
				if (isNext) {
					const set = count('section', at);
					counters.subsection = 0;
					return make(0, opens + set, rest, `sec:${letter}`);
				}
				const numbers = letters[2].slice(1).split('.').map(Number);
				let before = opens;
				if (counters.section !== at) {
					counters.section = at;
					before += `\\setcounter{section}{${at}}\n`;
				}
				before += count(SECTIONS[numbers.length], numbers[numbers.length - 1]);
				return make(numbers.length, before, rest, `sec:${letter}${letters[2]}`);
			}
		}
		return `\\${SECTIONS[Math.min(Math.max(level - 2, 0), 3)]}*{${inline(raw, names)}}`;
	};

	const formula = (content: string): string => {
		const tag = content.match(TAG)?.[1] ?? '';
		let tex = content.replace(new RegExp(TAG, 'g'), '').trim();
		tex = tex
			.replace(/\\(begin|end)\s*\{(?:equation|displaymath|math)\*?\}/g, '')
			.replace(
				/\\(begin|end)\s*\{(?:align|eqnarray|flalign)\*?\}/g,
				'\\$1{aligned}',
			)
			.replace(/\\(begin|end)\s*\{(?:gather|multline)\*?\}/g, '\\$1{gathered}')
			.replace(/\n\s*\n/g, '\n');
		if (!isWholeFormula(tex) || !tex) {
			names.unread++;
			return `\\begin{center}\n\\fbox{\\parbox{0.9\\textwidth}{\\ttfamily ${escapeText(content)}}}\n\\end{center}`;
		}
		tex = tidyFormula(tex);
		if (/\\\\/.test(tex) && !/\\begin|\\substack/.test(tex)) {
			tex = `\\begin{gathered}\n${tex}\n\\end{gathered}`;
		}
		if (!tag) return `\\begin{equation*}\n${tex}\n\\end{equation*}`;
		const whole = /^\d{1,4}$/.test(tag);
		const before = whole ? count('equation', Number(tag)) : '';
		const shown = whole ? '' : `\\tag{${escapeText(tag)}}`;
		// A \setcounter inside a paragraph would leave a space.
		return `${before.replace('\n', '%\n')}\\begin{equation}${shown}${label(`eq:${tag}`)}\n${tex}\n\\end{equation}`;
	};

	const captionOf = (
		content: string,
		kind: 'figure' | 'table',
	): { before: string; caption: string } => {
		const found = content.match(CAPTION);
		if (!found) {
			return { before: '', caption: `\\caption*{${inline(content, names)}}` };
		}
		const text = inline(content.slice(found[0].length), names);
		const name = `${kind === 'table' ? 'tab' : 'fig'}:${found[2]}`;
		const whole = /^\d+$/.test(found[2]);
		return {
			before: whole
				? count(kind, Number(found[2]))
				: `\\renewcommand{\\the${kind}}{${found[2]}}\n`,
			caption: `\\caption{${text}}${label(name)}`,
		};
	};
	const isMain = (caption: PdfCaption) => CAPTION.test(caption.content);

	const figure = (blocks: PdfBlock[]): string => {
		const main = blocks.flatMap((block) => block.captions ?? []).find(isMain);
		const shares = blocks.map((block) =>
			Math.min(Math.max((block.width ?? textWidth) / textWidth, 0.1), 1),
		);
		const across = shares.reduce((sum, share) => sum + share, 0);
		const pictures = blocks.map((block, index) => {
			const share =
				blocks.length > 1 && across > 0.98 && across < 1.3
					? (shares[index] / across) * 0.96
					: shares[index] * 0.98;
			const image = (size: string) =>
				`\\includegraphics[width=${size}]{${block.figure}}`;
			const own = [...(block.captions ?? []), ...(block.footnotes ?? [])]
				.filter((caption) => caption !== main)
				.map((caption) => inline(caption.content, names));
			if (own.length === 0) return image(`${share.toFixed(2)}\\textwidth`);
			return [
				`\\begin{minipage}{${share.toFixed(2)}\\textwidth}`,
				'\\centering',
				`${image('\\linewidth')}\\\\`,
				`{\\small ${own.join('\\\\\n')}}`,
				'\\end{minipage}',
			].join('\n');
		});
		if (!main) {
			return `\\begin{center}\n${pictures.join('\n')}\n\\end{center}`;
		}
		const { before, caption } = captionOf(main.content, 'figure');
		return `\\begin{figure}[htbp]\n${before}\\centering\n${pictures.join('\n')}\n${caption}\n\\end{figure}`;
	};

	const table = (block: PdfBlock): string => {
		const made =
			tabular(block.content ?? '', names) ??
			(block.content ? inline(block.content, names) : '');
		const captions = block.captions ?? [];
		const main = captions.find(isMain) ?? captions[0];
		const notes = [
			...captions.filter((caption) => caption !== main),
			...(block.footnotes ?? []),
		].map((note) => `\\par\\smallskip{\\small ${inline(note.content, names)}}`);
		if (!main) {
			return ['\\begin{center}', made, ...notes, '\\end{center}'].join('\n');
		}
		const { before, caption } = captionOf(main.content, 'table');
		return [
			`\\begin{table}[htbp]\n${before}\\centering`,
			caption,
			made,
			...notes,
			'\\end{table}',
		].join('\n');
	};

	const code = (block: PdfBlock): string => {
		const content = block.content ?? '';
		const captions = [
			...(block.captions ?? []),
			...(block.footnotes ?? []),
		].map((caption) => inline(caption.content, names));
		const fenced = content.match(/^```[^\n]*\n([\s\S]*?)\n?```\s*$/);
		if (block.sub_type !== 'algorithm' || fenced) {
			const lines = (fenced?.[1] ?? content).replace(
				/\\end\s*\{verbatim\}/g,
				'\\end {verbatim}',
			);
			return [...captions, `\\begin{verbatim}\n${lines}\n\\end{verbatim}`].join(
				'\n',
			);
		}
		const lines = content
			.split('\n')
			.filter((line) => line.trim())
			.map((line) => {
				const indent = Math.floor((line.match(/^ */)?.[0].length ?? 0) / 4);
				const text = inline(line.trim(), names);
				// \\ would take a [ that follows for its length.
				return `${indent ? `\\hspace*{${indent * 1.5}em}` : ''}${text.startsWith('[') ? `{}${text}` : text}`;
			});
		return [
			'\\begin{flushleft}',
			[...captions, ...lines].join('\\\\\n'),
			'\\end{flushleft}',
		].join('\n');
	};

	// ---- Title, authors, abstract ----
	const titleAt = all.findIndex(({ block }) => block.type === 'doc_title');
	const titleRaw = titleAt >= 0 ? (all[titleAt].block.content ?? '') : '';
	const front = new Set<PdfBlock>();
	const authors: PdfBlock[] = [];
	let date = '';
	const abstract: PdfBlock[] = [];
	if (titleAt >= 0) {
		front.add(all[titleAt].block);
		let at = titleAt + 1;
		const isFront = (block: PdfBlock) =>
			LEFT_OUT.has(block.type) || block.type === 'page_footnote';
		const page = all[titleAt].page;
		for (; at < all.length && all[at].page === page; at++) {
			const { block } = all[at];
			const content = block.content ?? '';
			if (isFront(block)) continue;
			if (block.type !== 'text' || content.length > 400) break;
			if (ABSTRACT_START.test(content) || REFERENCE.test(content)) break;
			authors.push(block);
		}
		const next = all[at]?.block;
		const isAbstractTitle =
			next?.type === 'paragraph_title' &&
			ABSTRACT.test(plainText(next.content ?? '').replace(/[.:]$/, ''));
		const startsAbstract =
			next?.type === 'text' && ABSTRACT_START.test(next.content ?? '');
		// Short lines under a title are its authors when something follows
		// that says the text begins.
		if (!next || (next.type !== 'paragraph_title' && !startsAbstract)) {
			if (authors.some((block) => (block.content ?? '').length > 200))
				authors.length = 0;
		}
		for (const block of authors) front.add(block);
		const dated = authors.findIndex((block) =>
			DATE.test(plainText(block.content ?? '')),
		);
		if (dated >= 0) date = authors.splice(dated, 1)[0].content ?? '';
		if (isAbstractTitle || startsAbstract) {
			front.add(next);
			if (startsAbstract) abstract.push(next);
			const more = isAbstractTitle ? 8 : 0;
			for (let i = at + 1; i < all.length && abstract.length < more; i++) {
				const { block } = all[i];
				if (isFront(block)) continue;
				if (block.type !== 'text') break;
				abstract.push(block);
				front.add(block);
			}
			// Without a title after it, only its first paragraph.
			const after = all.find(
				({ block }, i) => i > at && !front.has(block) && !isFront(block),
			)?.block;
			if (isAbstractTitle && after && after.type !== 'paragraph_title') {
				for (const block of abstract.splice(1)) front.delete(block);
			}
		}
	}

	const head: string[] = [];
	let list: 'itemize' | 'enumerate' | null = null;
	const endList = () => {
		if (list) parts[parts.length - 1] += `\n\\end{${list}}`;
		list = null;
	};
	const bibliography: { key?: string; text: string }[] = [];
	const writeBibliography = () => {
		if (bibliography.length === 0) return;
		const entries = bibliography.splice(0);
		if (entries.every((entry) => entry.key)) {
			// Its environment writes its own title.
			if (headingAt >= 0 && headingAt === parts.length - 1) parts.pop();
			const widest = entries.reduce(
				(most, { key }) =>
					(key ?? '').length > most.length ? (key ?? '') : most,
				'',
			);
			add(
				[
					`\\begin{thebibliography}{${widest}}`,
					...entries.map(({ key, text }) => `\\bibitem{ref${key}} ${text}`),
					'\\end{thebibliography}',
				].join('\n\n'),
			);
			return;
		}
		add(
			entries
				.map(
					({ key, text }) =>
						`\\noindent\\hangindent=1.5em\\hangafter=1 ${key ? `[${key}] ` : ''}${text}`,
				)
				.join('\n\n'),
		);
	};

	// The footnotes of each page, at their marks when the text has them.
	const pageNotes = (page: { blocks: PdfBlock[] }): void => {
		names.notes.clear();
		for (const block of page.blocks) {
			if (block.type !== 'page_footnote') continue;
			const content = block.content ?? '';
			const found = content.match(
				/^\s*(?:<sup>\s*\\?([^<\s]{1,2})\s*<\/sup>|\$\s*\^\s*\{?\s*(\d{1,2}|\*)\s*\}?\s*\$|(\d{1,2}|[∗*†‡§]))\s*/,
			);
			const mark = (found?.[1] ?? found?.[2] ?? found?.[3] ?? '').replace(
				'∗',
				'*',
			);
			if (!found || !MARK.test(mark)) continue;
			names.notes.set(mark, `\u0000${content.slice(found[0].length)}`);
		}
		for (const [mark, content] of [...names.notes]) {
			// Its own text first: it may hold formulas and links.
			names.notes.delete(mark);
			const text = inline(content.slice(1), names);
			names.notes.set(mark, text);
		}
	};
	/** Those whose mark the text did not show, at the end of the page. */
	const restOfNotes = (page: { blocks: PdfBlock[] }): void => {
		const unmarked = page.blocks
			.filter((block) => block.type === 'page_footnote')
			.map((block) => block.content ?? '')
			.filter(
				(content) => !/^\s*(?:<sup>|\$\s*\^|\d{1,2}\D|[∗*†‡§])/.test(content),
			)
			.map((content) => `\\unnumberednote{}{${inline(content, names)}}`);
		const left = [...names.notes].map(
			([mark, note]) =>
				`\\unnumberednote{${mark === '*' ? '$*$' : escapeText(mark)}}{${note}}`,
		);
		names.notes.clear();
		const notes = [...left, ...unmarked];
		if (notes.length === 0) return;
		if (lastText >= 0 && !list) parts[lastText] += notes.join('');
		else add(notes.join('\n'));
	};

	for (const page of document.pages) {
		pageNotes(page);
		if (front.size > 0 && page.page_idx === all[titleAt].page) {
			// The notes of a title are its \\thanks.
			const thanks = (text: string) =>
				text
					.replace(/\\setcounter\{footnote\}\{\d+\}/g, '')
					.replace(/\\unnumberednote\{[^{}]*\}|\\footnote(?=\{)/g, '\\thanks');
			head.push(`\\title{${thanks(inline(titleRaw, names))}}`);
			const author = authors
				.map((block) =>
					inline(block.content ?? '', names).replace(
						/^\\textbf\{([^{}]*)\}((?:\\unnumberednote\{[^{}]*\}\{[^{}]*\}|\\footnote\{[^{}]*\}|\\textsuperscript\{(?:[^{}]|\{[^{}]*\})*\}|\$\*\$)*)\s*(?=\S)/,
						'$1$2 \\\\ ',
					),
				)
				.join(' \\and\n');
			names.noted = 0;
			head.push(
				`\\author{${thanks(author)}}`,
				`\\date{${inline(date, names)}}`,
			);
			if (abstract.length > 0) {
				const text = abstract
					.map((block) =>
						inline((block.content ?? '').replace(ABSTRACT_START, ''), names),
					)
					.join('\n\n');
				add(`\\begin{abstract}\n${text}\n\\end{abstract}`);
			}
		}
		const note = options.pageNote?.(page.page_idx + 1);
		let noted = !note;
		let group: PdfBlock[] = [];
		const endGroup = () => {
			if (group.length === 0) return;
			const hasMain = group.some((block) => block.captions?.some(isMain));
			if (hasMain) add(figure(group));
			else for (const block of group) add(figure([block]));
			group = [];
		};
		for (const block of page.blocks) {
			if (
				front.has(block) ||
				LEFT_OUT.has(block.type) ||
				block.type === 'page_footnote'
			)
				continue;
			const content = (block.content ?? '').trim();
			const isPicture = PICTURES.has(block.type);
			if (!isPicture) endGroup();
			if (isPicture && !block.figure) continue;
			if (!isPicture && !content) continue;
			if (block.type !== 'ref_text') writeBibliography();
			const continues =
				block.type === 'text' && block.continues_prev && lastText >= 0;
			const before = parts.length;
			if (isPicture) {
				endList();
				group.push(block);
				if (block.captions?.some(isMain)) endGroup();
			} else if (block.type === 'equation') {
				const made = formula(content);
				if (list && /[.;]\$?$/.test(parts[lastText])) {
					endList();
					lastText = -1;
				}
				if (lastText === parts.length - 1 && lastText >= 0) {
					parts[lastText] += `\n${made}`;
				} else {
					add(made);
					lastText = parts.length - 1;
				}
				afterFormula = true;
			} else if (block.type === 'table') {
				endList();
				add(table(block));
			} else if (block.type === 'code') {
				endList();
				add(code(block));
			} else if (
				block.type === 'paragraph_title' ||
				block.type === 'doc_title'
			) {
				endList();
				add(heading(content, block.level ?? 2));
				headingAt = parts.length - 1;
				lastText = -1;
			} else if (block.type === 'ref_text') {
				endList();
				const found = content.match(REFERENCE);
				const last = bibliography[bibliography.length - 1];
				const text = inline(
					found ? content.slice(found[0].length) : content,
					names,
				);
				// The end of the one before, from another page.
				if (!found && last?.key && names.references.size > 1) {
					last.text += ` ${text}`;
				} else {
					const key = found?.[1] ?? found?.[2];
					const known = bibliography.some((entry) => entry.key === key);
					bibliography.push({ key: known ? undefined : key, text });
				}
				lastText = -1;
				continue;
			} else if (continues) {
				const text = inline(content, names);
				const joined =
					/\p{Ll}-$/u.test(parts[lastText]) && /^\p{Ll}/u.test(content);
				parts[lastText] = joined
					? parts[lastText].slice(0, -1) + text
					: `${parts[lastText]} ${text}`;
			} else {
				const bullet = content.match(BULLET);
				const item = content.match(ITEM);
				const at = page.blocks.indexOf(block);
				const nextText = page.blocks
					.slice(at + 1)
					.find((next) => next.type === 'text')?.content;
				const kind: 'itemize' | 'enumerate' | null = bullet
					? 'itemize'
					: item &&
							(list === 'enumerate' ||
								(item[1] === '1' && nextText?.match(ITEM)?.[1] === '2'))
						? 'enumerate'
						: null;
				if (kind) {
					const text = inline(
						content.slice((bullet ?? item)?.[0].length ?? 0),
						names,
					);
					const line = `\\item ${text.startsWith('[') ? '{}' : ''}${text}`;
					if (list === kind) parts[parts.length - 1] += `\n${line}`;
					else {
						endList();
						add(`\\begin{${kind}}\n${line}`);
						list = kind;
					}
				} else {
					endList();
					const text = inline(content, names);
					if (
						afterFormula &&
						lastText === parts.length - 1 &&
						/^\p{Ll}/u.test(content)
					) {
						parts[lastText] += `\n${text}`;
						afterFormula = false;
					} else add(text);
				}
				lastText = parts.length - 1;
			}
			if (!noted && parts.length > before && !list) {
				parts[before] = `% ${note}\n${parts[before]}`;
				noted = true;
			}
		}
		endGroup();
		restOfNotes(page);
	}
	endList();
	writeBibliography();

	const body = parts.join('\n\n');
	const language = guessLanguage(pdfText(document)) ?? 'en-US';
	const uses = (command: string) => body.includes(command);
	const latex = [
		...(options.notes ?? []).map((line) => `% ${line}`),
		'\\documentclass[11pt]{article}',
		'\\usepackage[T1]{fontenc}',
		'\\usepackage[utf8]{inputenc}',
		`\\usepackage[${BABEL[language]}]{babel}`,
		'\\usepackage[margin=2.5cm]{geometry}',
		'\\usepackage{amsmath,amssymb}',
		...(uses('\\includegraphics') ? ['\\usepackage{graphicx}'] : []),
		...(uses('\\toprule') ? ['\\usepackage{booktabs}'] : []),
		...(uses('\\multirow') ? ['\\usepackage{multirow}'] : []),
		...(uses('\\caption*') ? ['\\usepackage{caption}'] : []),
		'\\usepackage[hidelinks]{hyperref}',
		...(`${head.join()}${body}`.includes('\\unnumberednote')
			? [
					'% A footnote with a sign of its own, or none.',
					'\\newcommand{\\unnumberednote}[2]{\\textsuperscript{#1}{\\renewcommand{\\thefootnote}{#1}\\footnotetext{#2}}}',
				]
			: []),
		'',
		...head,
		...(head.length > 0 ? [''] : []),
		'\\begin{document}',
		...(head.length > 0 ? ['\\maketitle'] : []),
		'',
		body,
		'',
		'\\end{document}',
		'',
	].join('\n');
	const title = plainText(titleRaw);
	return { latex, unreadFormulas: names.unread, ...(title ? { title } : {}) };
}
