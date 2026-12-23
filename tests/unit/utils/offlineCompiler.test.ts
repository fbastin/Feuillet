import type { TypesetterProvider } from '@src/types/compilation';
import type { ProjectMetadata } from '@src/types/documents';

const browserProvider = {
	id: 'internal:latex',
	source: 'builtin',
	projectType: 'latex',
} as unknown as TypesetterProvider;

jest.mock('@src/services/TypesetterRegistryService', () => ({
	typesetterRegistryService: {
		get: (id: string) => (id === 'internal:latex' ? browserProvider : undefined),
		// As the registry resolves: the project's compiler, else its type's.
		resolve: (type: string, id?: string) =>
			type !== 'latex'
				? undefined
				: id === 'internal:latex'
					? browserProvider
					: { id: 'texlive' },
	},
}));

const projectEngineNeed = jest.fn();
jest.mock('@src/utils/projectEngine', () => ({
	projectEngineNeed: (mainFile: string) => projectEngineNeed(mainFile),
}));

import {
	browserEngineFor,
	compilerWhileOffline,
	compilesInBrowserOffline,
	forgetPreparedOffline,
	isLocalCompileServer,
	isPreparedOffline,
	markPreparedOffline,
	offlineBundle,
	offlineEngine,
} from '@src/utils/offlineCompiler';

const texlive = {
	id: 'texlive',
	source: 'chelys',
	projectType: 'latex',
} as unknown as TypesetterProvider;
const typst = {
	id: 'internal:typst',
	source: 'builtin',
	projectType: 'typst',
} as unknown as TypesetterProvider;

const withEngine = (engine?: string): ProjectMetadata => ({
	name: 'Thèse',
	description: '',
	type: 'latex',
	compilerId: 'texlive',
	...(engine ? { typesetterOptions: { texlive: { engine } } } : {}),
});

describe('compiling offline in the browser', () => {
	beforeEach(() => projectEngineNeed.mockReset());

	it('compiles a TeX Live project in the browser while offline only', () => {
		expect(compilerWhileOffline(texlive, true)).toBe(browserProvider);
		expect(compilerWhileOffline(texlive, false)).toBe(texlive);
		// Other compilers stay as they are.
		expect(compilerWhileOffline(typst, true)).toBe(typst);
		expect(compilerWhileOffline(browserProvider, true)).toBe(browserProvider);
		expect(compilerWhileOffline(undefined, true)).toBeUndefined();
	});

	it('tells the compile buttons when a TeX Live project compiles offline', () => {
		expect(compilesInBrowserOffline(withEngine(), true)).toBe(true);
		expect(compilesInBrowserOffline(withEngine(), false)).toBe(false);
		expect(
			compilesInBrowserOffline(
				{ ...withEngine(), compilerId: 'internal:latex' },
				true,
			),
		).toBe(false);
		expect(
			compilesInBrowserOffline({ ...withEngine(), type: 'typst' }, true),
		).toBe(false);
	});

	it('keeps a TeX Live server of this computer offline', () => {
		const at = (url: string) =>
			({
				...texlive,
				transport: { type: 'websocket', url },
			}) as unknown as TypesetterProvider;
		expect(isLocalCompileServer(at('ws://127.0.0.1:7045/'))).toBe(true);
		expect(isLocalCompileServer(at('ws://localhost:7045/'))).toBe(true);
		expect(isLocalCompileServer(at('ws://[::1]:7045/'))).toBe(true);
		expect(isLocalCompileServer(at('wss://feuillet.example.org/texlive/'))).toBe(
			false,
		);
		expect(isLocalCompileServer(texlive)).toBe(false);
		expect(compilerWhileOffline(at('ws://127.0.0.1:7045/'), true)).toEqual(
			at('ws://127.0.0.1:7045/'),
		);
	});

	it("keeps the site's TeX Live offline when this computer has one too", () => {
		const withLocal = {
			...texlive,
			transport: { type: 'websocket', url: 'wss://feuillet.example.org/texlive/' },
			offlineTransport: { type: 'websocket', url: 'ws://127.0.0.1:7045/' },
		} as unknown as TypesetterProvider;
		expect(isLocalCompileServer(withLocal)).toBe(true);
		expect(compilerWhileOffline(withLocal, true)).toEqual(withLocal);
	});

	it('remembers the projects this browser prepared', () => {
		localStorage.removeItem('feuillet-offline-prepared');
		expect(isPreparedOffline('p1')).toBe(false);
		markPreparedOffline('p1');
		expect(isPreparedOffline('p1')).toBe(true);
		expect(isPreparedOffline('p2')).toBe(false);
		expect(isPreparedOffline(undefined)).toBe(false);
		markPreparedOffline('p2');
		forgetPreparedOffline('p2');
		expect(isPreparedOffline('p2')).toBe(false);
		expect(isPreparedOffline('p1')).toBe(true);
		forgetPreparedOffline();
		expect(isPreparedOffline('p1')).toBe(false);
		localStorage.setItem('feuillet-offline-prepared', 'not json');
		expect(isPreparedOffline('p1')).toBe(false);
	});

	it("takes BusyTeX's engine for the project's TeX Live one", () => {
		expect(browserEngineFor(withEngine('pdflatex'))).toBe('busytex-pdftex');
		expect(browserEngineFor(withEngine('latex'))).toBe('busytex-pdftex');
		expect(browserEngineFor(withEngine('xelatex'))).toBe('busytex-xetex');
		expect(browserEngineFor(withEngine('lualatex'))).toBe('busytex-luatex');
		expect(browserEngineFor(withEngine())).toBeUndefined();
		expect(browserEngineFor(undefined)).toBeUndefined();
	});

	it('without one, takes the engine the main document needs', async () => {
		await expect(offlineEngine(withEngine('lualatex'), '/main.tex')).resolves.toBe(
			'busytex-luatex',
		);
		expect(projectEngineNeed).not.toHaveBeenCalled();

		projectEngineNeed.mockResolvedValueOnce({
			engine: 'xelatex',
			because: 'fontspec',
		});
		await expect(offlineEngine(withEngine(), '/main.tex')).resolves.toBe(
			'busytex-xetex',
		);
		expect(projectEngineNeed).toHaveBeenCalledWith('/main.tex');

		projectEngineNeed.mockResolvedValueOnce(undefined);
		await expect(offlineEngine(withEngine(), '/main.tex')).resolves.toBe(
			'busytex-pdftex',
		);
		projectEngineNeed.mockRejectedValueOnce(new Error('no files'));
		await expect(offlineEngine(withEngine(), '/main.tex')).resolves.toBe(
			'busytex-pdftex',
		);
		await expect(offlineEngine(withEngine(), undefined)).resolves.toBe(
			'busytex-pdftex',
		);
	});

	it("compiles with the first of the bundles chosen", () => {
		expect(offlineBundle('basic,extra')).toBe('basic');
		expect(offlineBundle('')).toBe('recommended');
		expect(offlineBundle(undefined)).toBe('recommended');
	});
});
