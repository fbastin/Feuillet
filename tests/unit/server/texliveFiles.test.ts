/**
 * @jest-environment node
 */
// TeX Live's files for the compilers that run in the browser (BusyTeX), as
// the TeX Live server sends them (server/texlive/texliveFiles.js): only
// those kpsewhich finds within TeX Live's trees, of the kinds a compile
// reads; another year's from that year's server.
import fs from 'node:fs';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

type Answer = (error: Error | null, stdout: string) => void;
const kpsewhich = jest.fn((_args: string[], _callback: Answer) => {});
jest.mock('node:child_process', () => ({
	execFile: (_command: string, args: string[], _options: unknown, callback: Answer) =>
		kpsewhich(args, callback),
}));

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
	let failing: boolean;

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
		failing = false;
		const files = createTexliveFiles({
			year: '2026',
			trees: [tree + path.sep],
			lookup: async (format: string, name: string) => {
				if (failing) throw new Error('spawn kpsewhich EAGAIN');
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

	it('does not say so of a file it could not look for, and looks again', async () => {
		failing = true;
		expect((await get('/files/2026/26/lipsum.sty')).status).toBe(503);
		failing = false;
		expect((await get('/files/2026/26/lipsum.sty')).status).toBe(200);

		// Removed since it was found, as an update of TeX Live does.
		fs.rmSync(path.join(tree, 'tex', 'lipsum.sty'));
		expect((await get('/files/2026/26/lipsum.sty')).status).toBe(503);
		delete found['tex/lipsum.sty'];
		expect((await get('/files/2026/26/lipsum.sty')).status).toBe(404);
	});

	it('closes the file of a download that is cut', async () => {
		const large = path.join(tree, 'tex', 'large.otf');
		fs.writeFileSync(large, Buffer.alloc(20 * 1024 * 1024));
		found['opentype fonts/large.otf'] = large;
		const { port } = server.address() as AddressInfo;
		await new Promise<void>((resolve, reject) => {
			const socket = net.connect(port, '127.0.0.1', () =>
				socket.write('GET /files/2026/47/large.otf HTTP/1.1\r\nHost: x\r\n\r\n'),
			);
			socket.once('data', () => socket.destroy());
			socket.once('close', () => resolve());
			socket.once('error', reject);
		});
		const stillOpen = () =>
			fs.readdirSync('/proc/self/fd').some((fd) => {
				try {
					return fs.readlinkSync(`/proc/self/fd/${fd}`) === large;
				} catch {
					return false;
				}
			});
		for (let i = 0; i < 100 && stillOpen(); i++) {
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		expect(stillOpen()).toBe(false);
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
		// Not a 404: another day, a server may have that year.
		expect((await get('/files/2024/26/lipsum.sty')).status).toBe(503);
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

describe('TeX Live server: what kpsewhich answers', () => {
	let root: string;
	let server: http.Server;
	let stopped: boolean;

	beforeEach(async () => {
		root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tlfiles-')));
		fs.writeFileSync(path.join(root, 'lipsum.sty'), 'lipsum');
		stopped = false;
		kpsewhich.mockImplementation((args, callback) => {
			if (stopped) {
				const error = new Error('Command failed');
				callback(Object.assign(error, { killed: true, code: null }), '');
			} else if (args[0] === '--expand-path=$TEXMF') callback(null, `${root}\n`);
			else if (args[1] === 'lipsum.sty') callback(null, `${root}/lipsum.sty\n`);
			// Not found: it says nothing, and exits with 1.
			else callback(Object.assign(new Error('Command failed'), { code: 1 }), '');
		});
		const files = createTexliveFiles({ year: '2026' });
		server = http.createServer((req, res) => void files.handle(req, res));
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	});

	afterEach(async () => {
		await new Promise((resolve) => server.close(resolve));
		fs.rmSync(root, { recursive: true, force: true });
	});

	const status = async (name: string) => {
		const { port } = server.address() as AddressInfo;
		const response = await fetch(`http://127.0.0.1:${port}/files/2026/26/${name}`);
		await response.arrayBuffer();
		return response.status;
	};

	it('tells what it does not find from what it could not look for', async () => {
		stopped = true;
		expect(await status('lipsum.sty')).toBe(503);
		expect(await status('missing.sty')).toBe(503);
		stopped = false;
		expect(await status('lipsum.sty')).toBe(200);
		expect(await status('missing.sty')).toBe(404);
	});
});
