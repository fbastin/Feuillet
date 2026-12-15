// src/types/latex.ts
// One PDF viewer, as on Overleaf.
export type LaTeXOutputFormat = 'pdf';

// The engines of the compiler in the browser (BusyTeX, TeX Live 2026).
export const LATEX_ENGINES = [
	'busytex-pdftex',
	'busytex-xetex',
	'busytex-luatex',
] as const;

export type LaTeXEngine = (typeof LATEX_ENGINES)[number];

// SwiftLaTeX's engines (TeX Live 2020, its files from TeXlyre's server),
// removed in 2026-12: a project, a setting or a link (#compile:pdftex) that
// still names one gets the same engine of BusyTeX.
const SWIFTLATEX_ENGINES: Record<string, LaTeXEngine> = {
	pdftex: 'busytex-pdftex',
	xetex: 'busytex-xetex',
};

/** The engine a stored value names, if any. */
export function latexEngineOf(value: unknown): LaTeXEngine | undefined {
	if (typeof value !== 'string') return undefined;
	if ((LATEX_ENGINES as readonly string[]).includes(value)) {
		return value as LaTeXEngine;
	}
	return SWIFTLATEX_ENGINES[value];
}

declare global {
	interface DocumentEventMap {
		'trigger-compile-with-engine': CustomEvent<{ engine: LaTeXEngine }>;
	}
}

export interface LaTeXContextType {
	isCompiling: boolean;
	isInitializing: boolean;
	setIsInitializing: (value: boolean) => void;
	isExporting: boolean;
	setIsExporting: (value: boolean) => void;
	compileError: string | null;
	/** Why the last compile could not start, or failed, to say so. */
	compileNotice: string | null;
	compiledPdf: Uint8Array | null;
	clearCache: () => Promise<void>;
	compileWithClearCache: (mainFileName: string) => Promise<void>;
	compileLog: string;
	/** Whether it made the output. */
	compileDocument: (
		mainFileName: string,
		format?: LaTeXOutputFormat,
	) => Promise<boolean>;
	/** Shows why a compile could not start, as compile errors are shown. */
	reportCompileError: (message: string) => void;
	stopCompilation: () => void;
	toggleOutputView: () => void;
	currentView: 'log' | 'output';
	currentFormat: LaTeXOutputFormat;
	logIndicator: 'idle' | 'warn' | 'error' | 'success';
	latexEngine: LaTeXEngine;
	activeCompiler: string | null;
	setLatexEngine: (engine: LaTeXEngine) => Promise<void>;
	triggerAutoCompile: () => void;
	exportDocument: (
		mainFileName: string,
		options?: {
			engine?: LaTeXEngine;
			includeLog?: boolean;
			includeBbl?: boolean;
			includeWorkDir?: boolean;
		},
	) => Promise<void>;
}
