// src/types/latex.ts
declare global {
	interface Window {
		PdfTeXEngine: any;
		XeTeXEngine: any;
		ENGINE_PATH?: string;
		onPdfTeXEngineReady?: () => void;
	}
}

// One PDF viewer, as on Overleaf.
export type LaTeXOutputFormat = 'pdf';

export const LATEX_ENGINES = [
	'pdftex',
	'xetex',
	'busytex-pdftex',
	'busytex-xetex',
	'busytex-luatex',
] as const;

export type LaTeXEngine = (typeof LATEX_ENGINES)[number];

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
			format?: 'pdf' | 'dvi';
			includeLog?: boolean;
			includeDvi?: boolean;
			includeBbl?: boolean;
			includeWorkDir?: boolean;
		},
	) => Promise<void>;
}
