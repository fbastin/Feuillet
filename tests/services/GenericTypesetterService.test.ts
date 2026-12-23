// A server keeping a project's files between connections: on a new one,
// the page sends the list first, then only what the server lacks.
import { createHash } from 'node:crypto';

type Handler = (payload: string) => void;
const sent: Array<Record<string, unknown>> = [];
let serverHas = new Set<string>();
let answerMissingList = true;

const transport = {
	isOpen: true,
	handlers: [] as Handler[],
	send(payload: string) {
		const request = JSON.parse(payload);
		sent.push(request);
		const files = new Set((request.files ?? []).map((file: { path: string }) => file.path));
		const missing = (request.manifest ?? [])
			.map((entry: { path: string }) => entry.path)
			.filter((path: string) => !files.has(path) && !serverHas.has(path));
		for (const path of files) serverHas.add(path as string);
		const reply =
			missing.length > 0
				? { requestId: request.requestId, status: -2, log: '', format: 'pdf', ...(answerMissingList ? { missing } : {}) }
				: { requestId: request.requestId, status: 0, log: 'ok', format: 'pdf' };
		queueMicrotask(() => {
			for (const handler of transport.handlers) handler(JSON.stringify(reply));
		});
	},
	close: jest.fn(),
	onMessage(handler: Handler) {
		transport.handlers.push(handler);
		return () => undefined;
	},
	onClose: () => () => undefined,
	onError: () => () => undefined,
};

jest.mock('@chelys/peer/TransportFactory', () => ({
	openTransport: jest.fn(async () => transport),
}));

let mockOnline = true;
jest.mock('../../src/services/OfflineService', () => ({
	offlineService: {
		getStatus: () => ({ isOnline: mockOnline }),
		refreshStatus: jest.fn(),
	},
}));

import { openTransport } from '@chelys/peer/TransportFactory';
import { TransportAuthError } from '@chelys/peer/TransportResolution';
import {
	genericTypesetterService,
	type TypesetterCompileRequest,
} from '../../src/services/GenericTypesetterService';

const file = (path: string, text: string) => ({
	path,
	content: Uint8Array.from(new TextEncoder().encode(text)),
	lastModified: 1,
});
const files = [file('main.tex', '\\documentclass{article}'), file('chapitre.tex', 'Chapitre.')];
const paths = (request: Record<string, unknown>) =>
	((request.files as Array<{ path: string }>) ?? []).map((entry) => entry.path).sort();

let id = 0;
const register = () => {
	const configId = `texlive-test-${++id}`;
	genericTypesetterService.registerConfig({
		id: configId,
		name: 'TeX Live',
		projectType: 'latex',
		incrementalSync: true,
		transportConfig: { type: 'websocket', url: 'ws://test/' },
	} as never);
	return configId;
};

describe('what is asked while the server works', () => {
	// What the server does, each until the test ends it.
	const works: Array<{ request: TypesetterCompileRequest; end: (log: string) => void }> = [];
	const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
	const compile = (options: Record<string, string | boolean> = { engine: 'pdflatex' }) => ({
		mainFile: 'main.tex',
		format: 'pdf',
		files,
		options,
	});
	const word = { ...compile({ action: 'pandoc', to: 'docx' }), format: 'docx' };

	beforeEach(() => {
		works.length = 0;
		jest
			.spyOn(genericTypesetterService as unknown as { performCompile: unknown }, 'performCompile' as never)
			.mockImplementation(((_id: string, request: TypesetterCompileRequest) =>
				new Promise((resolve) => {
					works.push({ request, end: (log) => resolve({ status: 0, log, format: request.format }) });
				})) as never);
	});
	afterEach(() => jest.restoreAllMocks());

	it('gives the same request the result of the one that runs', async () => {
		const configId = register();
		const first = genericTypesetterService.compile(configId, compile());
		const second = genericTypesetterService.compile(configId, compile());
		await settle();
		expect(works).toHaveLength(1);
		works[0].end('once');
		expect((await first).log).toBe('once');
		expect((await second).log).toBe('once');
	});

	it('has another wait for its turn, never given what it did not ask', async () => {
		const configId = register();
		const exported = genericTypesetterService.compile(configId, word);
		const compiled = genericTypesetterService.compile(configId, compile());
		const again = genericTypesetterService.compile(configId, compile());
		const other = genericTypesetterService.compile(configId, compile({ engine: 'xelatex' }));
		await settle();
		expect(works.map(({ request }) => request.format)).toEqual(['docx']);

		works[0].end('a Word document');
		expect(await exported).toEqual({ status: 0, log: 'a Word document', format: 'docx' });
		await settle();
		expect(works).toHaveLength(2);
		works[1].end('a PDF');
		expect((await compiled).log).toBe('a PDF');
		expect((await again).log).toBe('a PDF');
		await settle();
		expect(works[2].request.options).toEqual({ engine: 'xelatex' });
		works[2].end('another PDF');
		expect((await other).log).toBe('another PDF');
	});

	it('does not start a compile stopped while it waited, and lets the export end', async () => {
		const configId = register();
		const exported = genericTypesetterService.compile(configId, compile({ export: true }));
		const compiled = genericTypesetterService.compile(configId, compile());
		await settle();
		sent.length = 0;
		genericTypesetterService.stop(configId);
		expect(sent).toEqual([]);

		works[0].end('exported');
		expect((await exported).log).toBe('exported');
		expect(await compiled).toEqual({ status: 1, log: '! Compilation stopped.\n', format: 'pdf' });
		expect(works).toHaveLength(1);

		const next = genericTypesetterService.compile(configId, compile());
		await settle();
		works[1].end('compiled');
		expect((await next).log).toBe('compiled');
	});
});

describe('a server keeping the project files', () => {
	beforeEach(() => {
		// The real SHA-256: the test setup stubs it.
		(global.crypto.subtle.digest as jest.Mock).mockImplementation(
			async (_algorithm: AlgorithmIdentifier, data: BufferSource) => {
				const bytes =
					data instanceof ArrayBuffer
						? new Uint8Array(data)
						: new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
				const hash = createHash('sha256').update(bytes).digest();
				return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength);
			},
		);
		sent.length = 0;
		transport.handlers = [];
		answerMissingList = true;
	});

	it('sends the list first, then only the files the server lacks', async () => {
		serverHas = new Set(['chapitre.tex']);
		const configId = register();

		const result = await genericTypesetterService.compile(configId, {
			mainFile: 'main.tex',
			format: 'pdf',
			files,
			cacheScope: 'projet-a',
		});

		expect(result.status).toBe(0);
		expect(sent).toHaveLength(2);
		expect(paths(sent[0])).toEqual([]);
		expect(sent[0].cacheScope).toBe('projet-a');
		expect((sent[0].manifest as unknown[]).length).toBe(2);
		expect(paths(sent[1])).toEqual(['main.tex']);
	});

	it('then sends only what changed, as before', async () => {
		serverHas = new Set();
		const configId = register();
		await genericTypesetterService.compile(configId, {
			mainFile: 'main.tex',
			format: 'pdf',
			files,
			cacheScope: 'projet-a',
		});
		sent.length = 0;

		await genericTypesetterService.compile(configId, {
			mainFile: 'main.tex',
			format: 'pdf',
			files: [files[0], { ...file('chapitre.tex', 'Chapitre changé.'), lastModified: 2 }],
			cacheScope: 'projet-a',
		});

		expect(sent).toHaveLength(1);
		expect(paths(sent[0])).toEqual(['chapitre.tex']);
	});

	it('sends everything at once without a project to keep files for', async () => {
		serverHas = new Set();
		const configId = register();

		await genericTypesetterService.compile(configId, {
			mainFile: 'main.tex',
			format: 'pdf',
			files,
		});

		expect(sent).toHaveLength(1);
		expect(paths(sent[0])).toEqual(['chapitre.tex', 'main.tex']);
	});

	it('sends everything to a server that does not tell which files it lacks', async () => {
		serverHas = new Set(['chapitre.tex']);
		answerMissingList = false;
		const configId = register();

		const result = await genericTypesetterService.compile(configId, {
			mainFile: 'main.tex',
			format: 'pdf',
			files,
			cacheScope: 'projet-a',
		});

		expect(result.status).toBe(0);
		expect(paths(sent[1])).toEqual(['chapitre.tex', 'main.tex']);
	});
});

// The TeX Live server ends a connection with its ticket (server/texlive):
// one that ends soon is replaced before a compile, with a new ticket.
describe('a connection with a ticket', () => {
	beforeEach(() => {
		sent.length = 0;
		transport.handlers = [];
		(openTransport as jest.Mock).mockClear();
	});

	const compileOnce = (configId: string) =>
		genericTypesetterService.compile(configId, {
			mainFile: 'main.tex',
			format: 'pdf',
			files: [],
		});

	it('stays while its ticket lasts', async () => {
		const configId = `texlive-ticket-${++id}`;
		genericTypesetterService.registerConfig({
			id: configId,
			name: 'TeX Live',
			projectType: 'latex',
			transportConfig: { type: 'websocket', url: 'ws://test/' },
		} as never);
		(openTransport as jest.Mock).mockImplementation(async () =>
			Object.assign(Object.create(transport), {
				expiresAt: Date.now() + 12 * 3600 * 1000,
			}),
		);
		await compileOnce(configId);
		await compileOnce(configId);
		expect(openTransport).toHaveBeenCalledTimes(1);
	});

	it('is replaced once its ticket is about to end', async () => {
		const configId = `texlive-ticket-${++id}`;
		genericTypesetterService.registerConfig({
			id: configId,
			name: 'TeX Live',
			projectType: 'latex',
			transportConfig: { type: 'websocket', url: 'ws://test/' },
		} as never);
		(openTransport as jest.Mock).mockImplementation(async () =>
			Object.assign(Object.create(transport), {
				expiresAt: Date.now() + 60 * 1000,
				close: jest.fn(),
			}),
		);
		await compileOnce(configId);
		await compileOnce(configId);
		expect(openTransport).toHaveBeenCalledTimes(2);
	});

	it('says why it may not connect, rather than that the server is out of reach', async () => {
		const configId = `texlive-ticket-${++id}`;
		genericTypesetterService.registerConfig({
			id: configId,
			name: 'TeX Live',
			projectType: 'latex',
			transportConfig: { type: 'websocket', url: 'ws://test/' },
		} as never);
		(openTransport as jest.Mock).mockImplementation(async () => {
			throw new TransportAuthError('Compiling on the server needs an account.');
		});
		await expect(compileOnce(configId)).rejects.toThrow(
			'Compiling on the server needs an account.',
		);
	});
});

// This computer's server (feuillet-texlive.sh): offline, or when the site's
// does not answer, a compile goes there.
describe("this computer's server", () => {
	const LOCAL = 'ws://127.0.0.1:7045/';
	const urls = () =>
		(openTransport as jest.Mock).mock.calls.map(
			([config]: [{ url: string }]) => config.url,
		);
	const registerWithLocal = () => {
		const configId = `texlive-local-${++id}`;
		genericTypesetterService.registerConfig({
			id: configId,
			name: 'TeX Live',
			projectType: 'latex',
			transportConfig: { type: 'websocket', url: 'ws://test/' },
			offlineTransport: { type: 'websocket', url: LOCAL },
		} as never);
		return configId;
	};
	const compileOnce = (configId: string) =>
		genericTypesetterService.compile(configId, {
			mainFile: 'main.tex',
			format: 'pdf',
			files: [],
		});

	beforeEach(() => {
		sent.length = 0;
		transport.handlers = [];
		mockOnline = true;
		(openTransport as jest.Mock).mockReset();
		(openTransport as jest.Mock).mockImplementation(
			async (config: { url: string }) => {
				if (config.url === 'ws://test/') throw new Error('unreachable');
				return Object.create(transport);
			},
		);
	});

	it("compiles there when the site's server does not answer", async () => {
		const configId = registerWithLocal();
		const result = await compileOnce(configId);
		expect(result.status).toBe(0);
		expect(urls()).toEqual(['ws://test/', LOCAL]);
	});

	it("goes there at once offline, without trying the site's", async () => {
		mockOnline = false;
		const configId = registerWithLocal();
		await compileOnce(configId);
		expect(urls()).toEqual([LOCAL]);
	});

	it("goes back to the site's server once online", async () => {
		mockOnline = false;
		const configId = registerWithLocal();
		await compileOnce(configId);
		mockOnline = true;
		(openTransport as jest.Mock).mockImplementation(async () =>
			Object.create(transport),
		);
		await compileOnce(configId);
		expect(urls()).toEqual([LOCAL, 'ws://test/']);
	});

	it('without one, says the server is out of reach', async () => {
		const configId = register();
		await expect(compileOnce(configId)).rejects.toThrow(/could not be reached/);
		expect(urls()).toEqual(['ws://test/']);
	});
});
