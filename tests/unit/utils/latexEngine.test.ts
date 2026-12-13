// The compiler a document needs (src/utils/latexEngine.ts): from its
// preamble, before it compiles, and from the log of pdfLaTeX, after.
import { engineNeeded, engineNeededByLog } from '../../../src/utils/latexEngine';

const doc = (preamble: string, body = 'Text.') =>
	`\\documentclass{article}\n${preamble}\n\\begin{document}\n${body}\n\\end{document}\n`;

const none = () => undefined;

describe('the compiler a preamble needs', () => {
	it('is XeLaTeX for fontspec, unicode-math, polyglossia and ctex', () => {
		for (const preamble of [
			'\\usepackage{fontspec}\n\\setmainfont{TeX Gyre Pagella}',
			'\\usepackage{amsmath}\n\\usepackage{unicode-math}',
			'\\usepackage[french]{polyglossia}',
			'\\usepackage{graphicx, fontspec ,xcolor}',
		]) {
			expect(engineNeeded(doc(preamble), '/main.tex', none)?.engine).toBe('xelatex');
		}
		// The package, rather than the command it brings.
		expect(engineNeeded(doc('\\setmainfont{X}\n\\usepackage{fontspec}'), '/main.tex', none)?.because).toBe('fontspec');
		expect(engineNeeded('\\documentclass{ctexart}\n\\begin{document}\\end{document}', '/main.tex', none)).toEqual({
			engine: 'xelatex',
			because: 'ctexart',
		});
	});

	it('is LuaLaTeX for the packages of LuaTeX, even with fontspec', () => {
		expect(engineNeeded(doc('\\usepackage{fontspec}\n\\usepackage{luacode}'), '/main.tex', none)).toEqual({
			engine: 'lualatex',
			because: 'luacode',
		});
		expect(engineNeeded(doc('\\directlua{tex.print("x")}'), '/main.tex', none)?.engine).toBe('lualatex');
	});

	it('is none for a document pdfLaTeX compiles, or that tests its engine', () => {
		expect(engineNeeded(doc('\\usepackage[T1]{fontenc}\n\\usepackage{lmodern}'), '/main.tex', none)).toBeUndefined();
		expect(
			engineNeeded(
				doc('\\usepackage{iftex}\n\\ifPDFTeX\n\\usepackage[T1]{fontenc}\n\\else\n\\usepackage{fontspec}\n\\fi'),
				'/main.tex',
				none,
			),
		).toBeUndefined();
		expect(engineNeeded(doc('\\ifx\\directlua\\undefined\\else\\usepackage{luacode}\\fi'), '/main.tex', none)).toBeUndefined();
		// Packages named in the body, comments and \usepackage{fontspec} as text.
		expect(engineNeeded(doc('% \\usepackage{fontspec}', 'The \\verb|fontspec| package.'), '/main.tex', none)).toBeUndefined();
		expect(engineNeeded(doc('\\usepackage{xeCJK}\n\\usepackage{luacode}'), '/main.tex', none)).toBeUndefined();
	});

	it('follows the magic comment and iftex', () => {
		expect(engineNeeded(`% !TEX program = lualatex\n${doc('')}`, '/main.tex', none)).toEqual({
			engine: 'lualatex',
			because: '% !TEX program',
			magic: true,
		});
		expect(engineNeeded(`%!TeX TS-program = xelatex\n${doc('')}`, '/main.tex', none)?.engine).toBe('xelatex');
		expect(engineNeeded(`% !TEX program = pdflatex\n${doc('\\usepackage{fontspec}')}`, '/main.tex', none)).toBeUndefined();
		expect(
			engineNeeded(doc('\\usepackage{iftex}\n\\RequireLuaTeX\n\\ifPDFTeX\\fi'), '/main.tex', none),
		).toEqual({ engine: 'lualatex', because: '\\RequireLuaTeX' });
	});

	it("reads the preamble's files, and the project's own class and packages", () => {
		const files: Record<string, string> = {
			'/thesis/preamble.tex': '\\usepackage{amsmath}\n\\input{fonts}',
			'/thesis/fonts.tex': '\\usepackage{fontspec}',
			'/thesis/mystyle.sty': '\\RequirePackage{unicode-math}',
			'/thesis/myclass.cls': '\\LoadClass{report}\\RequirePackage{luacode}',
			'/thesis/chapter.tex': '\\usepackage{luacode}',
		};
		const read = (path: string) => files[path];
		expect(engineNeeded(doc('\\input{preamble}'), '/thesis/main.tex', read)).toEqual({
			engine: 'xelatex',
			because: 'fontspec',
		});
		expect(engineNeeded(doc('\\usepackage{mystyle}'), '/thesis/main.tex', read)?.because).toBe('unicode-math');
		expect(
			engineNeeded('\\documentclass{myclass}\n\\begin{document}\\end{document}', '/thesis/main.tex', read)?.engine,
		).toBe('lualatex');
		// What the body includes is not the preamble; \includegraphics is no \include.
		expect(
			engineNeeded(doc('\\usepackage{graphicx}', '\\include{chapter}\n\\includegraphics{chapter}'), '/thesis/main.tex', read),
		).toBeUndefined();
		// A class whose fontspec is out of reach still shows in its commands.
		expect(engineNeeded(doc('\\setmainfont{Libertinus Serif}'), '/main.tex', none)?.because).toBe('\\setmainfont');
	});
});

describe('the compiler a log of pdfLaTeX says is needed', () => {
	const pdftex = (lines: string[]) =>
		['This is pdfTeX, Version 3.141592653-2.6-1.40.25 (TeX Live 2023)', ...lines].join('\n');

	it('reads the errors of the packages, cut lines included', () => {
		expect(
			engineNeededByLog(
				pdftex([
					'! Fatal Package fontspec Error: The fontspec package requires either XeTeX or',
					'(fontspec)                      LuaTeX.',
				]),
			),
		).toBe('xelatex');
		expect(
			engineNeededByLog(pdftex(['! Package unicode-math Error: Cannot be run with pdftex!'])),
		).toBe('xelatex');
		expect(
			engineNeededByLog(pdftex(['! LaTeX Error: *** this package currently works only with XeTeX ***'])),
		).toBe('xelatex');
		expect(
			engineNeededByLog(pdftex(['! Package luatexja-core Error: This package requires Lua(HB)(La)TeX.'])),
		).toBe('lualatex');
		expect(
			engineNeededByLog(pdftex([' * LuaTeX is required to compile this document.', ' * Sorry!', '! Emergency stop.'])),
		).toBe('lualatex');
	});

	it('says nothing for other errors, or another engine', () => {
		expect(engineNeededByLog(pdftex(['! Undefined control sequence.']))).toBeUndefined();
		expect(
			engineNeededByLog('This is XeTeX, Version 3.141592653-2.6-0.999995\n! Package fontspec Error: The font "X" cannot be found.'),
		).toBeUndefined();
		expect(engineNeededByLog(undefined)).toBeUndefined();
	});
});
