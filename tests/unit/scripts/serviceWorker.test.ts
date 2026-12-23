/**
 * @jest-environment node
 */
// The service worker (public/sw.js), with a browser's caches and a site
// that can go down: what it installs, keeps and serves offline.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';

import {
	BUILD_ID_PLACEHOLDER,
	PRECACHE_PLACEHOLDER,
} from '../../../scripts/offlineBuild';

const SITE = 'https://feuillet.example';
const SOURCE = readFileSync(
	path.join(__dirname, '../../../public/sw.js'),
	'utf8',
);

type Address = string | { url: string };
const urlOf = (address: Address) =>
	new URL(typeof address === 'string' ? address : address.url, SITE).href;

class FakeCache {
	files = new Map<string, Response>();
	match = async (address: Address) => this.files.get(urlOf(address))?.clone();
	put = async (address: Address, response: Response) =>
		void this.files.set(urlOf(address), response);
}

/** A browser on a site: its caches, listed in the order they were made. */
class Browser {
	files: Record<string, string> = {};
	down = false;
	/** Addresses whose download is cut. */
	cut = new Set<string>();
	asked: string[] = [];
	stored = new Map<string, FakeCache>();

	caches = {
		open: async (name: string) => {
			if (!this.stored.has(name)) this.stored.set(name, new FakeCache());
			return this.stored.get(name) as FakeCache;
		},
		keys: async () => [...this.stored.keys()],
		delete: async (name: string) => this.stored.delete(name),
		match: async (address: Address, options?: { cacheName?: string }) => {
			for (const [name, cache] of this.stored) {
				if (options?.cacheName && options.cacheName !== name) continue;
				const found = await cache.match(address);
				if (found) return found;
			}
			return undefined;
		},
	};

	fetch = async (address: Address) => {
		const { pathname } = new URL(urlOf(address));
		if (this.down || this.cut.has(pathname)) throw new TypeError('No network');
		this.asked.push(pathname);
		const text = this.files[pathname === '/' ? '/index.html' : pathname];
		return new Response(text ?? 'Not found', { status: text ? 200 : 404 });
	};

	/** Publishes a build, and starts its worker. */
	publish(build: string, files: Record<string, string>) {
		this.files = { ...this.files, ...files };
		return this.worker(build, files);
	}

	worker(build: string, files: Record<string, string>) {
		const listeners: Record<string, (event: unknown) => void> = {};
		const list = Object.entries(files).map(([name, text]) => [name, text.length]);
		runInNewContext(
			SOURCE.replace(BUILD_ID_PLACEHOLDER, `const BUILD_ID = '${build}';`).replace(
				PRECACHE_PLACEHOLDER,
				`const PRECACHE = ${JSON.stringify(list)};`,
			),
			{
				self: {
					location: new URL('/sw.js', SITE),
					addEventListener: (type: string, listener: (event: unknown) => void) => {
						listeners[type] = listener;
					},
					skipWaiting: async () => {},
					clients: { claim: async () => {}, matchAll: async () => [] },
				},
				caches: this.caches,
				fetch: this.fetch,
				navigator: { onLine: true },
				console,
				Headers,
				Response,
				URL,
			},
		);
		const extended = async (type: string, event: Record<string, unknown> = {}) => {
			const work: Promise<unknown>[] = [];
			listeners[type]({
				...event,
				waitUntil: (promise: Promise<unknown>) => work.push(promise),
			});
			await Promise.all(work);
		};
		return {
			install: () => extended('install'),
			activate: () => extended('activate'),
			ask: async (type: string) => {
				const replies: Array<{ done?: boolean; error?: string; result?: any }> = [];
				await extended('message', {
					data: { type },
					ports: [{ postMessage: (reply: never) => replies.push(reply) }],
				});
				return replies.find((reply) => reply.done);
			},
			/** What a page gets at an address: its text, or null for a failure. */
			get: async (address: string, mode = 'no-cors') => {
				const request = { url: urlOf(address), method: 'GET', mode, destination: '' };
				const work: Promise<unknown>[] = [];
				let answer: Promise<Response> | undefined;
				listeners.fetch({
					request,
					respondWith: (response: Promise<Response>) => {
						answer = response;
					},
					waitUntil: (promise: Promise<unknown>) => work.push(promise),
				});
				try {
					const response = await (answer ?? this.fetch(request));
					await Promise.all(work);
					return response.ok ? await response.text() : null;
				} catch {
					return null;
				}
			},
		};
	}
}

const FIRST = {
	'/index.html': 'page 1',
	'/guide/index.html': 'guide 1',
	'/assets/main-11111111.js': 'main 1',
	'/assets/fonts-99999999.css': 'fonts',
};
const SECOND = {
	'/index.html': 'page 2',
	'/guide/index.html': 'guide 2',
	'/assets/main-22222222.js': 'main 2',
	'/assets/fonts-99999999.css': 'fonts',
};

async function installed(browser: Browser) {
	const first = browser.publish('first', FIRST);
	await first.install();
	await first.activate();
	expect((await first.ask('FEUILLET_OFFLINE_INSTALL'))?.result).toEqual({
		installed: true,
	});
	return first;
}

describe('the service worker', () => {
	it('opens the last version offline, and its own guide', async () => {
		const browser = new Browser();
		await installed(browser);
		const second = browser.publish('second', SECOND);
		browser.asked = [];
		await second.install();
		// A file whose address did not change is copied.
		expect(browser.asked).not.toContain('/assets/fonts-99999999.css');
		await second.activate();

		browser.down = true;
		expect(await second.get('/', 'navigate')).toBe('page 2');
		expect(await second.get('/guide/', 'navigate')).toBe('guide 2');
		expect(await second.get('/assets/main-22222222.js')).toBe('main 2');
		// For the tabs still open on the earlier one.
		expect(await second.get('/assets/main-11111111.js')).toBe('main 1');
	});

	it('is installed only once every file is here', async () => {
		const browser = new Browser();
		const worker = browser.publish('first', FIRST);
		await worker.install();
		await worker.activate();
		browser.cut.add('/assets/main-11111111.js');
		expect((await worker.ask('FEUILLET_OFFLINE_INSTALL'))?.error).toMatch(/^1 file/);
		expect((await worker.ask('FEUILLET_OFFLINE_STATUS'))?.result.installed).toBe(false);

		// The next try takes only what lacks.
		browser.cut.clear();
		browser.asked = [];
		expect((await worker.ask('FEUILLET_OFFLINE_INSTALL'))?.error).toBeUndefined();
		expect(browser.asked).toEqual(['/assets/main-11111111.js']);
		expect((await worker.ask('FEUILLET_OFFLINE_STATUS'))?.result.installed).toBe(true);
	});

	it('does without no file, and keeps the earlier version until then', async () => {
		const browser = new Browser();
		const first = await installed(browser);
		// Published in part: its page names a file that is not there yet.
		const second = browser.publish('second', SECOND);
		delete browser.files['/assets/main-22222222.js'];
		await expect(second.install()).rejects.toThrow(/^1 file/);

		browser.down = true;
		expect(await first.get('/', 'navigate')).toBe('page 1');
		expect(await first.get('/assets/main-11111111.js')).toBe('main 1');
	});

	it('keeps an installation made while it was itself coming', async () => {
		const browser = new Browser();
		const first = browser.publish('first', FIRST);
		await first.install();
		await first.activate();
		const second = browser.worker('second', SECOND);
		await second.install();
		await first.ask('FEUILLET_OFFLINE_INSTALL');
		browser.files = { ...browser.files, ...SECOND };
		await second.activate();

		expect((await second.ask('FEUILLET_OFFLINE_STATUS'))?.result.installed).toBe(true);
		browser.down = true;
		expect(await second.get('/', 'navigate')).toBe('page 1');
		expect(await second.get('/assets/main-11111111.js')).toBe('main 1');
	});

	it('keeps the templates seen in the gallery, once installed', async () => {
		const browser = new Browser();
		browser.files = { '/templates/templates.json': '[]' };
		const worker = await installed(browser);
		expect(await worker.get('/templates/templates.json')).toBe('[]');
		browser.down = true;
		expect(await worker.get('/templates/templates.json')).toBe('[]');
		expect(await worker.get('/templates/books/other.zip')).toBeNull();
	});

	it('keeps nothing until it is installed', async () => {
		const browser = new Browser();
		const worker = browser.publish('first', FIRST);
		await worker.install();
		await worker.activate();
		expect(await worker.get('/', 'navigate')).toBe('page 1');
		expect(await worker.get('/assets/main-11111111.js')).toBe('main 1');
		expect([...browser.stored.values()].filter((cache) => cache.files.size > 0)).toEqual([]);
		browser.down = true;
		expect(await worker.get('/', 'navigate')).toBeNull();
	});
});
