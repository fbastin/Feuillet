// src/utils/latexEngine.ts
// The compiler a LaTeX document needs, as ColTex chooses it: XeLaTeX or
// LuaLaTeX for the packages that pdfLaTeX cannot run (fontspec,
// unicode-math, xeCJK, luacode…), read from its preamble before it compiles
// (projectEngine.ts) or from the log of a compile with pdfLaTeX that failed
// for that (the log viewer).

export type TexEngine = 'xelatex' | 'lualatex';

export interface EngineNeed {
	engine: TexEngine;
	/** What asks for it: a package, a command, or the magic comment. */
	because: string;
	/** Whether the document asks for it in a `% !TEX program` comment. */
	magic?: boolean;
}

// Packages that work with LuaTeX only.
const LUA_PACKAGES = new Set([
	'luacode',
	'luatexja',
	'luatexja-fontspec',
	'luatexja-preset',
	'luatexja-ruby',
	'lua-ul',
	'luamplib',
	'lualatex-math',
	'luatextra',
	'selnolig',
	'emoji',
	'lua-visual-debug',
]);

// Packages that work with XeTeX only.
const XE_PACKAGES = new Set([
	'xeCJK',
	'xltxtra',
	'xunicode',
	'xgreek',
	'xepersian',
	'xetexko',
	'mathspec',
	'zhspacing',
	'bidi',
]);

// Packages and classes that need XeTeX or LuaTeX: XeLaTeX then.
const UNICODE_PACKAGES = new Set([
	'fontspec',
	'unicode-math',
	'polyglossia',
	'fontsetup',
	'realscripts',
	'ctex',
]);
const UNICODE_CLASSES = new Set([
	'ctexart',
	'ctexbook',
	'ctexrep',
	'ctexbeamer',
]);

// fontspec's own commands, in a preamble whose class loads it.
const FONT_COMMANDS =
	/\\(setmainfont|setsansfont|setmonofont|newfontfamily|setmathfont|babelfont)\b/;

// A document that tests its engine works with several: it is left alone.
const ENGINE_TESTS = [
	/\\if(?:xetex|luatex|XeTeX|LuaTeX|PDFTeX|pdftex|tutex|TUTeX)\b/,
	/\\(?:ifdefined|ifx|ifcsname|@ifundefined)\s*\{?\\?(?:directlua|XeTeXrevision|XeTeXversion|luatexversion|pdftexversion)\b/,
	/\\sys_if_engine_/,
];

// The engine iftex asks for.
const REQUIRES: Array<[RegExp, TexEngine]> = [
	[/\\RequireLuaTeX\b/, 'lualatex'],
	[/\\Require(?:XeTeX|TUTeX)\b/, 'xelatex'],
];

/** A line without its comment (TeX's %, not \%). */
const withoutComment = (line: string): string => {
	for (let i = 0; i < line.length; i++) {
		if (line[i] !== '%') continue;
		let backslashes = 0;
		for (let j = i - 1; j >= 0 && line[j] === '\\'; j--) backslashes++;
		if (backslashes % 2 === 0) return line.slice(0, i);
	}
	return line;
};

const uncommented = (text: string) =>
	text.split('\n').map(withoutComment).join('\n');

// TeXShop's and TeXstudio's « % !TEX program = xelatex », at the top.
const magicEngine = (text: string): TexEngine | 'pdflatex' | undefined => {
	for (const line of text.split('\n').slice(0, 30)) {
		const match = /^\s*%\s*!\s*TEX\s+(?:TS-)?program\s*=\s*(\S+)/i.exec(line);
		if (!match) continue;
		const program = match[1].toLowerCase();
		if (program.includes('lua')) return 'lualatex';
		if (program.includes('xe')) return 'xelatex';
		if (program.includes('pdf')) return 'pdflatex';
	}
	return undefined;
};

const normalize = (path: string): string => {
	const parts: string[] = [];
	for (const part of path.split('/')) {
		if (!part || part === '.') continue;
		if (part === '..') parts.pop();
		else parts.push(part);
	}
	return `/${parts.join('/')}`;
};

const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1) || '/';

const namesIn = (list: string) =>
	list
		.split(',')
		.map((name) => name.trim())
		.filter(Boolean);

/**
 * The compiler the document at `mainPath` needs, if it needs XeLaTeX or
 * LuaLaTeX; undefined when pdfLaTeX does, when it tests its engine, or when
 * it asks for both. `read` gives a project file's text by its path (from
 * /), or undefined: the preamble's \input files, and the project's own
 * classes and packages, are read too.
 */
export function engineNeeded(
	mainText: string,
	mainPath: string,
	read: (path: string) => string | undefined,
): EngineNeed | undefined {
	const magic = magicEngine(mainText);
	if (magic === 'pdflatex') return undefined;
	if (magic) return { engine: magic, because: '% !TEX program', magic: true };

	const found: Array<{
		engine: TexEngine | 'either';
		because: string;
		/** iftex's \RequireXeTeX…: what the document says it needs. */
		required?: boolean;
	}> = [];
	const base = dirOf(normalize(mainPath));
	const seen = new Set<string>([normalize(mainPath)]);
	// A project file by the name TeX is given, with the extensions it tries.
	const project = (name: string, extensions: string[]) => {
		for (const extension of extensions) {
			const path = normalize(`${base}${name}${extension}`);
			if (seen.has(path)) return undefined;
			const text = read(path);
			if (text !== undefined) {
				seen.add(path);
				return text;
			}
		}
		return undefined;
	};

	let testsEngine = false;
	const visit = (raw: string, preambleOnly: boolean, depth: number) => {
		let text = uncommented(raw);
		if (preambleOnly) {
			const begin = text.indexOf('\\begin{document}');
			if (begin !== -1) text = text.slice(0, begin);
		}
		for (const [pattern, engine] of REQUIRES) {
			const match = pattern.exec(text);
			if (match) found.push({ engine, because: match[0], required: true });
		}
		if (ENGINE_TESTS.some((pattern) => pattern.test(text))) testsEngine = true;
		if (/\\directlua\b/.test(text)) {
			found.push({ engine: 'lualatex', because: '\\directlua' });
		}
		const command = FONT_COMMANDS.exec(text);
		if (command) found.push({ engine: 'either', because: `\\${command[1]}` });

		for (const match of text.matchAll(
			/\\documentclass\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g,
		)) {
			const name = match[1].trim();
			if (UNICODE_CLASSES.has(name)) {
				found.push({ engine: 'xelatex', because: name });
			} else if (depth < 4) {
				const own = project(name, ['.cls']);
				if (own !== undefined) visit(own, false, depth + 1);
			}
		}
		for (const match of text.matchAll(
			/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g,
		)) {
			for (const name of namesIn(match[1])) {
				if (LUA_PACKAGES.has(name)) {
					found.push({ engine: 'lualatex', because: name });
				} else if (XE_PACKAGES.has(name)) {
					found.push({ engine: 'xelatex', because: name });
				} else if (UNICODE_PACKAGES.has(name)) {
					found.push({ engine: 'either', because: name });
				} else if (depth < 4) {
					const own = project(name, ['.sty']);
					if (own !== undefined) visit(own, false, depth + 1);
				}
			}
		}
		if (depth >= 4) return;
		for (const match of text.matchAll(
			/\\(?:input|include)(?![A-Za-z@])\s*(?:\{([^}]*)\}|([^\s{}\\]+))/g,
		)) {
			const name = (match[1] ?? match[2] ?? '').trim();
			if (!name) continue;
			const own = project(name, ['', '.tex']);
			if (own !== undefined) visit(own, false, depth + 1);
		}
	};
	visit(mainText, true, 0);

	const lua = found.find((entry) => entry.engine === 'lualatex');
	const xe = found.find((entry) => entry.engine === 'xelatex');
	const required = found.find((entry) => entry.required);
	if (required) {
		return { engine: required.engine as TexEngine, because: required.because };
	}
	if (testsEngine) return undefined;
	if (lua && xe) return undefined;
	if (lua) return { engine: 'lualatex', because: lua.because };
	if (xe) return { engine: 'xelatex', because: xe.because };
	// A package says it better than one of its commands.
	const either =
		found.find(
			(entry) => entry.engine === 'either' && !entry.because.startsWith('\\'),
		) ?? found.find((entry) => entry.engine === 'either');
	return either ? { engine: 'xelatex', because: either.because } : undefined;
}

/**
 * The preamble of the document at `mainPath` and the project files it
 * reads, without their comments: the main file up to \begin{document}, its
 * \input files, and the project's own classes and packages (four levels
 * deep). `read` gives a project file's text by its path (from /), or
 * undefined.
 */
export function preambleSources(
	mainText: string,
	mainPath: string,
	read: (path: string) => string | undefined,
): string[] {
	const sources: string[] = [];
	const base = dirOf(normalize(mainPath));
	const seen = new Set<string>([normalize(mainPath)]);
	const visit = (text: string, depth: number) => {
		sources.push(text);
		if (depth >= 4) return;
		const open = (name: string, extensions: string[]) => {
			for (const extension of extensions) {
				const path = normalize(`${base}${name}${extension}`);
				if (seen.has(path)) return;
				const found = read(path);
				if (found !== undefined) {
					seen.add(path);
					visit(uncommented(found), depth + 1);
					return;
				}
			}
		};
		for (const match of text.matchAll(
			/\\documentclass\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g,
		)) {
			open(match[1].trim(), ['.cls']);
		}
		for (const match of text.matchAll(
			/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g,
		)) {
			for (const name of namesIn(match[1])) open(name, ['.sty']);
		}
		for (const match of text.matchAll(
			/\\(?:input|include)(?![A-Za-z@])\s*(?:\{([^}]*)\}|([^\s{}\\]+))/g,
		)) {
			const name = (match[1] ?? match[2] ?? '').trim();
			if (name) open(name, ['', '.tex']);
		}
	};
	let main = uncommented(mainText);
	const begin = main.indexOf('\\begin{document}');
	if (begin !== -1) main = main.slice(0, begin);
	visit(main, 0);
	return sources;
}

// What pdfLaTeX says when a package needs LuaTeX, then XeTeX (or either).
const LOG_NEEDS_LUA = [
	/LuaTeX is required (?:for this package|to compile this document)/,
	/requires Lua\(HB\)\(La\)TeX/,
	/lua-ul Error: LuaLaTeX required/,
	/package requires LuaTeX/,
];
const LOG_NEEDS_XE = [
	/XeTeX is required to compile this document/,
	/package requires XeTeX/,
	/works only with XeTeX/,
	/package requires either XeTeX or/,
	/Cannot be run with pdftex/i,
	/Use Unicode-compliant TeX-engines/,
];

/**
 * The compiler a log of pdfLaTeX says the document needs, if it failed for
 * a package that needs XeTeX or LuaTeX; undefined for a log of another
 * engine.
 */
export function engineNeededByLog(
	log: string | undefined,
): TexEngine | undefined {
	if (!log || !/^This is pdfTeX/m.test(log)) return undefined;
	// Lines that TeX cut are joined again: "requires either XeTeX or\n(fontspec) LuaTeX".
	const text = log.replace(/\n\(\S+\)\s+/g, ' ');
	if (LOG_NEEDS_LUA.some((pattern) => pattern.test(text))) return 'lualatex';
	if (LOG_NEEDS_XE.some((pattern) => pattern.test(text))) return 'xelatex';
	return undefined;
}

export const ENGINE_LABELS: Record<TexEngine, string> = {
	xelatex: 'XeLaTeX',
	lualatex: 'LuaLaTeX',
};
