// src/utils/offlineCompiler.ts
// Offline, a project that compiles on the TeX Live server compiles in the
// browser instead (BusyTeX, TeX Live 2026 too), with the engine it has on
// the server; back online, on TeX Live again. The project keeps its
// compiler: nothing changes for its collaborators. The browser needs
// BusyTeX's files for that, and the LaTeX packages the project needs that
// BusyTeX's bundle does not hold (babel's French…), which a compile in the
// browser downloads into the project's cache: while online, the TeX Live
// compile menu prepares both (OfflineCompileItem).
//
// A TeX Live server run on this computer still answers offline: given as
// the TeX Live server, or as this computer's (feuillet-texlive.sh, which
// GenericTypesetterService connects to offline), projects compile with it.
import { typesetterRegistryService } from '../services/TypesetterRegistryService';
import type { TypesetterProvider } from '../types/compilation';
import type { ProjectMetadata } from '../types/documents';
import type { LaTeXEngine } from '../types/latex';
import { BROWSER_LATEX_COMPILER_ID } from './browserCompilerMigration';
import { projectEngineNeed } from './projectEngine';
import { TEXLIVE_TYPESETTER_ID } from './texliveTypesetter';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Whether an address is this computer's. */
export function isLocalAddress(url: string | undefined): boolean {
	if (!url) return false;
	try {
		const { hostname } = new URL(url);
		return LOCAL_HOSTS.has(hostname) || hostname.endsWith('.localhost');
	} catch {
		return false;
	}
}

/** Whether a compiler has a server on this computer, so answers offline. */
export function isLocalCompileServer(
	provider: TypesetterProvider | undefined,
): boolean {
	return (
		isLocalAddress(provider?.transport?.url) ||
		isLocalAddress(provider?.offlineTransport?.url)
	);
}

/** The TeX Live server compiles on this computer: it is the one offline. */
export function compilesOnThisComputer(): boolean {
	return isLocalCompileServer(
		typesetterRegistryService.get(TEXLIVE_TYPESETTER_ID),
	);
}

/** Whether a project compiles on TeX Live, so in the browser offline. */
export function compilesInBrowserOffline(
	metadata: ProjectMetadata | undefined,
	offline: boolean,
): boolean {
	if (!offline) return false;
	const provider = typesetterRegistryService.resolve(
		metadata?.type ?? 'latex',
		metadata?.compilerId,
	);
	return (
		provider?.id === TEXLIVE_TYPESETTER_ID && !isLocalCompileServer(provider)
	);
}

/** The compiler to use: the browser's in place of TeX Live, offline. */
export function compilerWhileOffline(
	provider: TypesetterProvider | undefined,
	offline: boolean,
): TypesetterProvider | undefined {
	if (
		!offline ||
		provider?.id !== TEXLIVE_TYPESETTER_ID ||
		isLocalCompileServer(provider)
	) {
		return provider;
	}
	return typesetterRegistryService.get(BROWSER_LATEX_COMPILER_ID) ?? provider;
}

// BusyTeX's engine for each of TeX Live's.
const BUSYTEX_ENGINES: Record<string, LaTeXEngine> = {
	pdflatex: 'busytex-pdftex',
	latex: 'busytex-pdftex',
	xelatex: 'busytex-xetex',
	lualatex: 'busytex-luatex',
};

/** BusyTeX's engine for the one the project has on TeX Live, if it has one. */
export function browserEngineFor(
	metadata: ProjectMetadata | undefined,
): LaTeXEngine | undefined {
	const engine = metadata?.typesetterOptions?.[TEXLIVE_TYPESETTER_ID]?.engine;
	return typeof engine === 'string' ? BUSYTEX_ENGINES[engine] : undefined;
}

/**
 * The engine to compile with offline: the project's, else the one its main
 * document needs, as TeX Live would choose it (projectEngine.ts), else
 * pdfLaTeX's.
 */
export async function offlineEngine(
	metadata: ProjectMetadata | undefined,
	mainFile: string | undefined,
): Promise<LaTeXEngine> {
	const set = browserEngineFor(metadata);
	if (set) return set;
	if (!mainFile) return 'busytex-pdftex';
	try {
		const need = await projectEngineNeed(mainFile);
		return need ? BUSYTEX_ENGINES[need.engine] : 'busytex-pdftex';
	} catch {
		return 'busytex-pdftex';
	}
}

// The projects this browser prepared, by id: when.
const PREPARED_KEY = 'feuillet-offline-prepared';

const prepared = (): Record<string, number> => {
	try {
		const value = JSON.parse(localStorage.getItem(PREPARED_KEY) ?? '{}');
		return value && typeof value === 'object' ? value : {};
	} catch {
		return {};
	}
};

/** Whether this browser compiled the project for offline (OfflineCompileItem). */
export function isPreparedOffline(projectId: string | undefined): boolean {
	return !!projectId && typeof prepared()[projectId] === 'number';
}

/** A project is no longer prepared: the packages downloaded for it were
 * removed. Without a project, none is: BusyTeX was removed. */
export function forgetPreparedOffline(projectId?: string): void {
	if (!projectId) {
		localStorage.removeItem(PREPARED_KEY);
		return;
	}
	const others = prepared();
	delete others[projectId];
	localStorage.setItem(PREPARED_KEY, JSON.stringify(others));
}

export function markPreparedOffline(projectId: string): void {
	localStorage.setItem(
		PREPARED_KEY,
		JSON.stringify({ ...prepared(), [projectId]: Date.now() }),
	);
}

/** The BusyTeX bundle the browser compiles with: the first one chosen. */
export function offlineBundle(setting: unknown): string {
	const first =
		typeof setting === 'string' ? setting.split(',').find(Boolean) : undefined;
	return first ?? 'recommended';
}
