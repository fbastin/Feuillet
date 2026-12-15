import { citeCommandOf, citeInsertion } from '../../../src/utils/citeInsertion';
import type { CitationFormat } from '../../../src/utils/citationFormats';

/** The text once `key` is cited where | is, the cursor shown by |. */
const cite = (marked: string, key: string, format: CitationFormat = 'latex') => {
	const at = marked.indexOf('|');
	const text = marked.replace('|', '');
	const { from, to, insert, caret } = citeInsertion(text, at, key, format);
	const result = text.slice(0, from) + insert + text.slice(to);
	return `${result.slice(0, caret)}|${result.slice(caret)}`;
};

describe('citing an entry from the .bib in LaTeX', () => {
	it('writes \\cite after a ~ when it follows a word', () => {
		expect(cite('The EPR paradox| started', 'einstein1935')).toBe(
			'The EPR paradox~\\cite{einstein1935}| started',
		);
		expect(cite('as shown by (Bell)| here', 'bell1964')).toBe(
			'as shown by (Bell)~\\cite{bell1964}| here',
		);
		expect(cite('See |', 'bell1964')).toBe('See \\cite{bell1964}|');
		expect(cite('|', 'bell1964')).toBe('\\cite{bell1964}|');
	});

	it('cites with the command the document uses most', () => {
		const text = String.raw`\citep{a} and \citep[p.~3]{b}, \citet{c} % \cite{d} \cite{e} \cite{f}
\nocite{g}\nocite{h}\nocite{i}`;
		expect(citeCommandOf(text)).toBe('citep');
		expect(citeCommandOf('No citation.')).toBe('cite');
		expect(cite(`${text}\nAs |`, 'z')).toBe(`${text}\nAs \\citep{z}|`);
	});

	it('joins a citation the cursor is in, or just after', () => {
		expect(cite('see \\cite{a,b|} now', 'c')).toBe('see \\cite{a,b,c}| now');
		expect(cite('see \\cite{a|, b} now', 'c')).toBe('see \\cite{a, b,c}| now');
		expect(cite('see \\cite{|} now', 'c')).toBe('see \\cite{c}| now');
		expect(cite('see \\cite{a,|} now', 'c')).toBe('see \\cite{a,c}| now');
		expect(cite('see \\parencite[p.~3]{a}| now', 'c')).toBe(
			'see \\parencite[p.~3]{a,c}| now',
		);
		// Not a citation: \ref's braces, or a citation further back.
		expect(cite('see \\ref{fig|} now', 'c')).toBe('see \\ref{fig~\\cite{c}|} now');
		expect(cite('see \\cite{a} and| now', 'c')).toBe(
			'see \\cite{a} and~\\cite{c}| now',
		);
	});

	it('writes nothing when the citation has the key already', () => {
		expect(cite('see \\cite{a, c|} now', 'c')).toBe('see \\cite{a, c}| now');
		expect(cite('see \\cite{c}| now', 'c')).toBe('see \\cite{c}| now');
	});
});

describe('citing an entry from the .bib in Typst and Markdown', () => {
	it('writes @key in Typst, else #cite(label(…))', () => {
		expect(cite('The EPR paradox| started', 'einstein1935', 'typst')).toBe(
			'The EPR paradox @einstein1935| started',
		);
		expect(cite('(|)', 'knuth:84', 'typst')).toBe('(@knuth:84|)');
		expect(cite('Done |', 'Knuth84.', 'typst')).toBe(
			'Done #cite(label("Knuth84."))|',
		);
	});

	it("writes Pandoc's [@key], and joins a citation in brackets", () => {
		expect(cite('The EPR paradox| started', 'einstein1935', 'markdown')).toBe(
			'The EPR paradox [@einstein1935]| started',
		);
		expect(cite('as said [@a, p. 3]| here', 'b', 'markdown')).toBe(
			'as said [@a, p. 3; @b]| here',
		);
		expect(cite('as said [see @a|] here', 'b', 'markdown')).toBe(
			'as said [see @a; @b]| here',
		);
		expect(cite('as said [@a]| here', 'a', 'markdown')).toBe(
			'as said [@a]| here',
		);
		expect(cite('Done |', 'a b', 'markdown')).toBe('Done [@{a b}]|');
		// A link is not a citation.
		expect(cite('a [link](x)| here', 'b', 'markdown')).toBe(
			'a [link](x) [@b]| here',
		);
	});
});
