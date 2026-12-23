// The LaTeX written of what MinerU reads in a PDF (src/utils/pdfToLatex.ts).
import {
	type PdfBlock,
	escapeText,
	isWholeFormula,
	pdfToLatex,
	tableRows,
	tidyFormula,
} from '@src/utils/pdfToLatex';

const pdf = (...pages: PdfBlock[][]) => ({
	pages: pages.map((blocks, index) => ({ page_idx: index, blocks })),
});
const text = (content: string, more: Partial<PdfBlock> = {}): PdfBlock => ({
	type: 'text',
	content,
	bbox: [0.2, 0.1, 0.8, 0.2],
	...more,
});
const title = (content: string): PdfBlock => ({
	type: 'paragraph_title',
	level: 2,
	content,
});
const body = (...pages: PdfBlock[][]) => {
	const { latex } = pdfToLatex(pdf(...pages));
	return latex.slice(
		latex.indexOf('\\begin{document}') + 16,
		latex.indexOf('\\end{document}'),
	);
};

describe('formulas', () => {
	it('takes out the spaces models put between signs', () => {
		expect(tidyFormula('m _ {k} (s) = \\frac {1}{2} H _ {1 0}')).toBe(
			'm_k(s) = \\frac{1}{2} H_{1 0}',
		);
		expect(tidyFormula('\\mathrm {m i n} x')).toBe('\\mathrm{min} x');
	});

	it('writes cases, with a space after their words', () => {
		expect(
			tidyFormula(
				'\\left\\{ \\begin{array}{l l} 1 & \\text {si} \\rho > 0, \\\\ 0 & \\text {sinon}. \\end{array} \\right.',
			),
		).toBe(
			'\\begin{cases} 1 & \\text{si}\\ \\rho > 0, \\\\ 0 & \\text{sinon}. \\end{cases}',
		);
	});

	it.each([
		['\\frac{1}{2', false],
		['a}', false],
		['\\left( a', false],
		['\\begin{array}{l} a', false],
		['\\begin{array}{l} a \\end{cases}', false],
		['a \\\\ b \\', false],
		['50 % x', false],
		['50 \\% \\{ x \\}', true],
		['\\leftarrow a', true],
	])('knows whether TeX can read %s', (tex, whole) => {
		expect(isWholeFormula(tex)).toBe(whole);
	});

	it('leaves as text a formula that would stop the compile', () => {
		const made = pdfToLatex(
			pdf([
				text('Voir $\\frac{1}{2$ ici.'),
				{ type: 'equation', content: '\\frac{a}{b' },
			]),
		);
		expect(made.unreadFormulas).toBe(2);
		expect(made.latex).toContain('\\fbox{');
		expect(made.latex).toContain(
			'\\texttt{\\textbackslash{}frac\\{1\\}\\{2}',
		);
	});

	it('numbers equations as in the PDF', () => {
		const made = body([
			text('We have'),
			{ type: 'equation', content: 'a\\tag{1}' },
			text('then'),
			{ type: 'equation', content: 'b\\tag{4}' },
			{ type: 'equation', content: 'c\\tag{A.1}' },
			{ type: 'equation', content: 'd' },
			text('By equation (4), eq. 1 and equation (7).'),
		]);
		expect(made).toContain(
			'We have\n\\begin{equation}\\label{eq:1}\na\n\\end{equation}\nthen\n\\setcounter{equation}{3}%\n\\begin{equation}\\label{eq:4}',
		);
		expect(made).toContain('\\begin{equation}\\tag{A.1}\\label{eq:A.1}');
		expect(made).toContain('\\begin{equation*}\nd\n\\end{equation*}');
		expect(made).toContain(
			'By equation~\\eqref{eq:4}, eq.~\\ref{eq:1} and equation (7).',
		);
	});
});

describe('text', () => {
	it('escapes what LaTeX would read, and puts symbols in formulas', () => {
		expect(escapeText('50 % of $x_1 & {β ≤ 2}')).toBe(
			'50 \\% of \\$x\\_1 \\& \\{$\\beta$ $\\leq$ 2\\}',
		);
		expect(escapeText('a\\b~c^d eﬃcient')).toBe(
			'a\\textbackslash{}b\\textasciitilde{}c\\textasciicircum{}d efficient',
		);
	});

	it('never lets the PDF write commands', () => {
		expect(body([text('\\input{/etc/passwd} \\write18{ls}')])).not.toMatch(
			/\\(input|write18)/,
		);
	});

	it('writes bold, italics, links and marks', () => {
		expect(
			body([
				text(
					'**Bold** and *soft* 1<sup>st</sup> x<sub>i</sub> at [http://a.org/b_c](http://a.org/b_c) or [here](http://a.org/?a=1#d), ti<u>mest</u>ep.',
				),
			]),
		).toContain(
			'\\textbf{Bold} and \\emph{soft} 1\\textsuperscript{st} x\\textsubscript{i} at \\url{http://a.org/b_c} or \\href{http://a.org/?a=1\\#d}{here}, timestep.',
		);
	});

	it('joins a paragraph cut by a page, and its hyphen', () => {
		const made = body(
			[text('It is an opti-'), { type: 'page_number', content: '1' }],
			[
				{ type: 'header', content: 'Journal' },
				text('mization method.', { continues_prev: true }),
			],
		);
		expect(made).toContain('It is an optimization method.');
		expect(made).not.toContain('Journal');
	});

	it('makes lists', () => {
		expect(
			body([
				text('— One;'),
				text('— two.'),
				text('After.'),
				text('1. First'),
				text('2. Second'),
			]),
		).toContain(
			'\\begin{itemize}\n\\item One;\n\\item two.\n\\end{itemize}\n\nAfter.\n\n\\begin{enumerate}\n\\item First\n\\item Second\n\\end{enumerate}',
		);
	});

	it('puts footnotes at their marks, with their numbers', () => {
		const made = body([
			text('Known<sup>3</sup> and seen $^{4}$.'),
			{ type: 'page_footnote', content: '<sup>3</sup>See <b>there</b>.' },
			{ type: 'page_footnote', content: '4 And here.' },
			{ type: 'page_footnote', content: '<sup>5</sup>Lost.' },
		]);
		expect(made).toContain(
			'Known\\setcounter{footnote}{2}\\footnote{See \\textbf{there}.} and seen \\footnote{And here.}.',
		);
		expect(made).toContain('\\unnumberednote{5}{Lost.}');
	});
});

describe('sections', () => {
	it('numbers them as in the PDF, and refers to them', () => {
		const made = body([
			title('1 Introduction'),
			text('See section 2.1 and Section 9.'),
			title('2.1 Method'),
			title('4 Results'),
			title('Acknowledgments'),
		]);
		expect(made).toContain('\\section{Introduction}\\label{sec:1}');
		expect(made).toContain('See section~\\ref{sec:2.1} and Section 9.');
		expect(made).toContain(
			'\\setcounter{section}{2}\n\\subsection{Method}\\label{sec:2.1}',
		);
		expect(made).toContain(
			'\\setcounter{section}{3}\n\\section{Results}\\label{sec:4}',
		);
		expect(made).toContain('\\section*{Acknowledgments}');
	});

	it('knows appendices from titles that start with A', () => {
		expect(
			body([title('A new method'), title('1 Start')]),
		).not.toContain('\\section*{A new');
		const made = body([
			title('1 Start'),
			title('Appendix A. Proofs'),
			title('A.1 First'),
			title('B More'),
		]);
		expect(made).toContain('\\appendix\n\\section{Proofs}\\label{sec:A}');
		expect(made).toContain('\\subsection{First}\\label{sec:A.1}');
		expect(made).toContain('\\section{More}\\label{sec:B}');
	});

	it('makes the title, the authors, the date and the abstract', () => {
		const { latex, title: name } = pdfToLatex(
			pdf([
				{ type: 'doc_title', content: 'On *x*<sup>∗</sup>' },
				text('**Ann B.** University'),
				text('Carl D.'),
				text('March 2026'),
				title('Abstract'),
				text('We show.'),
				title('1 Introduction'),
				text('It is.'),
				{ type: 'page_footnote', content: '∗Funded.' },
			]),
		);
		expect(latex).toContain('\\title{On \\emph{x}\\thanks{Funded.}}');
		expect(latex).toContain('\\author{Ann B. \\\\ University \\and\nCarl D.}');
		expect(latex).toContain('\\date{March 2026}');
		expect(latex).toContain('\\begin{abstract}\nWe show.\n\\end{abstract}');
		expect(latex.match(/We show\./g)).toHaveLength(1);
		expect(name).toBe('On x');
	});
});

describe('tables and figures', () => {
	it('reads tables in Markdown and in HTML', () => {
		expect(
			tableRows('| a | $\\\\\\|x\\\\\\|$ |\n| --- | --- |\n| 1 | b \\| c |').map(
				(row) => row.map((cell) => cell.text),
			),
		).toEqual([
			['a', '$\\|x\\|$'],
			['1', 'b | c'],
		]);
		expect(
			tableRows(
				'<table><tr><td rowspan="2">a</td><td colspan=2>b</td></tr><tr><td>c</td><td>d</td></tr></table>',
			),
		).toEqual([
			[
				{ text: 'a', across: 1, down: 2 },
				{ text: 'b', across: 2, down: 1 },
			],
			[
				{ text: 'c', across: 1, down: 1 },
				{ text: 'd', across: 1, down: 1 },
			],
		]);
	});

	it('writes merged cells, and captions without their number', () => {
		const made = body([
			{
				type: 'table',
				content:
					'<table><tr><td rowspan="2">a</td><td colspan=2>b</td></tr><tr><td>c</td><td>d</td></tr><tr><td>1</td><td>2</td><td>3 %</td></tr></table>',
				captions: [{ content: 'Table 2 – Times.' }],
			},
			text('See Table 2.'),
		]);
		expect(made).toContain(
			'\\setcounter{table}{1}\n\\centering\n\\caption{Times.}\\label{tab:2}\n\\begin{tabular}{lll}\n\\toprule\n\\multirow{2}{*}{a} & \\multicolumn{2}{c}{b} \\\\\n & c & d \\\\\n\\midrule\n1 & 2 & 3 \\% \\\\\n\\bottomrule',
		);
		expect(made).toContain('See Table~\\ref{tab:2}.');
	});

	it('puts the parts of a figure together', () => {
		const picture = (name: string, ...captions: string[]): PdfBlock => ({
			type: 'image',
			figure: `figures/${name}.png`,
			width: 0.28,
			captions: captions.map((content) => ({ content })),
		});
		const made = body([
			text('As in Figure 1b.'),
			picture('p1-1', '(a) One'),
			picture('p1-2', '(b) Two', 'Figure 1: Both.'),
			picture('p1-3'),
		]);
		expect(made.match(/\\begin\{figure\}/g)).toHaveLength(1);
		expect(made).toContain('Figure~\\ref{fig:1}b');
		expect(made).toContain('{\\small (a) One}');
		expect(made).toContain('\\caption{Both.}\\label{fig:1}');
		expect(made).toContain(
			'\\begin{center}\n\\includegraphics[width=0.46\\textwidth]{figures/p1-3.png}',
		);
	});

	it('keeps code as it is', () => {
		expect(
			body([
				{ type: 'code', sub_type: 'code', content: '```python\nx = {1}\n```' },
			]),
		).toContain('\\begin{verbatim}\nx = {1}\n\\end{verbatim}');
	});
});

describe('references', () => {
	it('makes a bibliography, and cites it', () => {
		const made = body([
			text('As in [1, 3], [1–3] and [9].'),
			title('References'),
			{ type: 'ref_text', content: '[1] A. One.' },
			{ type: 'ref_text', content: '[2] B. Two' },
			{ type: 'ref_text', content: 'and its end.' },
			{ type: 'ref_text', content: '[3] C. Three.' },
		]);
		expect(made).toContain(
			'As in \\cite{ref1,ref3}, \\cite{ref1,ref2,ref3} and [9].',
		);
		expect(made).toContain('\\bibitem{ref2} B. Two and its end.');
		expect(made).not.toContain('References');
	});

	it('keeps those without numbers under their title', () => {
		const made = body([
			title('References'),
			{ type: 'ref_text', content: 'Amari, S. Title, 1998.' },
		]);
		expect(made).toContain('\\section*{References}');
		expect(made).toContain('\\hangindent=1.5em');
	});
});

it('writes the language, the notes and where each page starts', () => {
	const { latex } = pdfToLatex(
		pdf(
			[text('Nous avons une méthode pour la suite et les autres dans le texte que nous donnons avec une preuve.')],
			[text('Et la suite est dans une autre page.')],
		),
		{ notes: ['À relire.'], pageNote: (page) => `Page ${page}` },
	);
	expect(latex.startsWith('% À relire.\n\\documentclass')).toBe(true);
	expect(latex).toContain('[french]{babel}');
	expect(latex).toContain('% Page 2\nEt la suite');
});
