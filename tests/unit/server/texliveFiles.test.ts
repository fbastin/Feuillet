/**
 * @jest-environment node
 */
// TeX Live's files for the compilers that run in the browser (BusyTeX), as
// the TeX Live server sends them (server/texlive/texliveFiles.js): only
// those kpsewhich finds within TeX Live's trees, of the kinds a compile
// reads; another year's from that year's server.
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

const {
	createTexliveFiles,
} = require('../../../server/texlive/texliveFiles.js');

describe('TeX Live server: files for the browser compilers', () => {
	let root: string;
	let tree: string;
	let server: http.Server;
	let base: string;
	let found: Record<string, string>;
	let lookups: string[];
	let forwarded: string[];

	beforeEach(async () => {
		root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tlfiles-')));
		tree = path.join(root, 'texmf-dist');
		fs.mkdirSync(path.join(tree, 'tex'), { recursive: true });
		fs.writeFileSync(path.join(tree, 'tex', 'lipsum.sty'), 'lipsum');
		fs.writeFileSync(path.join(root, 'secret.txt'), 'secret');
		fs.symlinkSync(
			path.join(root, 'secret.txt'),
			path.join(tree, 'tex', 'link.sty'),
		);
		found = {
			'tex/lipsum.sty': path.join(tree, 'tex', 'lipsum.sty'),
			'tex/secret.sty': path.join(root, 'secret.txt'),
			'tex/link.sty': path.join(tree, 'tex', 'link.sty'),
		};
		lookups = [];
		forwarded = [];
		const files = createTexliveFiles({
			year: '2026',
			trees: [tree + path.sep],
			lookup: async (format: string, name: string) => {
				lookups.push(`${format}/${name}`);
				return found[`${format}/${name}`] ?? '';
			},
			forward: (year: string, _req: http.IncomingMessage, res: http.ServerResponse) => {
				if (year !== '2025') return false;
				forwarded.push(year);
				res.writeHead(200);
				res.end('from 2025');
				return true;
			},
		});
		server = http.createServer((req, res) => {
			void files.handle(req, res);
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});

	afterEach(async () => {
		await new Promise((resolve) => server.close(resolve));
		fs.rmSync(root, { recursive: true, force: true });
	});

	const get = async (route: string, method = 'GET') => {
		const response = await fetch(`${base}${route}`, { method });
		return { status: response.status, body: await response.text() };
	};

	it('sends a file TeX Live has, as BusyTeX asks it', async () => {
		await expect(get('/files/2026/26/lipsum.sty')).resolves.toEqual({
			status: 200,
			body: 'lipsum',
		});
		expect(lookups).toEqual(['tex/lipsum.sty']);
	});

	it('looks a file up once', async () => {
		await get('/files/2026/26/lipsum.sty');
		await get('/files/2026/26/lipsum.sty');
		await get('/files/2026/26/missing.sty');
		await get('/files/2026/26/missing.sty');
		expect(lookups).toEqual(['tex/lipsum.sty', 'tex/missing.sty']);
	});

	it('answers 404 for a file it does not have, which BusyTeX remembers', async () => {
		await expect(get('/files/2026/26/missing.sty')).resolves.toMatchObject({
			status: 404,
		});
	});

	it('sends nothing outside TeX Live trees, even through a link', async () => {
		expect((await get('/files/2026/26/secret.sty')).status).toBe(404);
		expect((await get('/files/2026/26/link.sty')).status).toBe(404);
	});

	it('refuses names with paths and kinds a compile does not read', async () => {
		expect((await get('/files/2026/26/..%2Fsecret.txt')).status).toBe(404);
		expect((await get('/files/2026/26/a%2Fb.sty')).status).toBe(404);
		// Formats (.fmt), kpathsea's 10, are built for TeX Live's own programs.
		expect((await get('/files/2026/10/pdflatex.fmt')).status).toBe(404);
		expect(lookups).toEqual([]);
	});

	it("sends another year's request to that year's server", async () => {
		await expect(get('/files/2025/26/lipsum.sty')).resolves.toEqual({
			status: 200,
			body: 'from 2025',
		});
		expect((await get('/files/2024/26/lipsum.sty')).status).toBe(404);
		expect(forwarded).toEqual(['2025']);
	});

	it('answers HEAD without the file, and refuses other methods', async () => {
		await expect(get('/files/2026/26/lipsum.sty', 'HEAD')).resolves.toEqual({
			status: 200,
			body: '',
		});
		expect((await get('/files/2026/26/lipsum.sty', 'POST')).status).toBe(405);
	});
});
