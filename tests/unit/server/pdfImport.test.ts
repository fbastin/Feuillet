/**
 * @jest-environment node
 */
// The import of PDFs: the collaboration server's module
// (server/collab/pdfImport.js) in front of MinerU's server
// (server/pdfimport/server.py), which runs here with a stand-in for its
// reader, without MinerU; those tests are left out without Python.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

const { createPdfImport } = require('../../../server/collab/pdfImport.js');

const hasPython =
	spawnSync('python3', ['-c', 'import http.server'], {
		env: { PATH: process.env.PATH },
	}).status === 0;

// Reads what to do in the PDF itself.
const READER = `
import json, sys, time, zipfile
source, target, work, first, last, most = sys.argv[1:7]
text = open(source, 'rb').read().decode()
print(json.dumps({'pages': 2, 'total': 2}), flush=True)
if 'slow' in text:
	time.sleep(60)
if 'bad' in text:
	print(json.dumps({'error': 'protected'}), flush=True)
	sys.exit(1)
print(json.dumps({'progress': 0.5}), flush=True)
with zipfile.ZipFile(target, 'w') as out:
	out.writestr('document.json', json.dumps([first, last, most]))
`;

const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

(hasPython ? describe : describe.skip)('the import of PDFs', () => {
	let dir: string;
	let reader: ChildProcess;
	let readerUrl: string;
	let collab: http.Server;
	let base: string;
	let module: ReturnType<typeof createPdfImport>;

	const serve = async (options = {}) => {
		module = createPdfImport({
			url: readerUrl,
			accounts: {
				identify: async (req: http.IncomingMessage) => {
					const name = req.headers.authorization?.replace('Bearer ', '');
					if (!name)
						throw Object.assign(new Error('no'), {
							status: 401,
							code: 'invalid_token',
						});
					return name;
				},
			},
			...options,
		});
		collab = http.createServer((req, res) => {
			const url = (req.url ?? '').split('?')[0];
			if (module.handles(url)) void module.handle(req, res, url);
			else res.writeHead(404).end();
		});
		await new Promise<void>((resolve) =>
			collab.listen(0, '127.0.0.1', resolve),
		);
		base = `http://127.0.0.1:${(collab.address() as AddressInfo).port}/pdf-import`;
	};
	const as = (account: string) => ({ Authorization: `Bearer ${account}` });
	const send = (account: string, content: string, query = '') =>
		fetch(`${base}/jobs${query}`, {
			method: 'POST',
			headers: as(account),
			body: Buffer.from(content),
		});
	const ask = async (account: string, id: string) => {
		const response = await fetch(`${base}/jobs/${id}`, {
			headers: as(account),
		});
		return { status: response.status, ...(await response.json()) };
	};
	const until = async (account: string, id: string, state: string) => {
		for (let n = 0; n < 100; n++) {
			const now = await ask(account, id);
			if (now.state === state || now.status !== 200) return now;
			await later(50);
		}
		throw new Error(`never ${state}`);
	};

	beforeAll(async () => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfimport-'));
		fs.copyFileSync(
			path.join(__dirname, '../../../server/pdfimport/server.py'),
			path.join(dir, 'server.py'),
		);
		fs.writeFileSync(path.join(dir, 'convert.py'), READER);
		reader = spawn('python3', [path.join(dir, 'server.py')], {
			env: {
				PATH: process.env.PATH,
				HOST: '127.0.0.1',
				PORT: '0',
				WORK_DIR: path.join(dir, 'work'),
				MAX_WAITING: '2',
				PYTHONDONTWRITEBYTECODE: '1',
			},
		});
		const port = await new Promise<string>((resolve) => {
			let said = '';
			reader.stdout?.on('data', (chunk) => {
				said += chunk;
				const found = said.match(/listening on [\d.]+:(\d+)/);
				if (found) resolve(found[1]);
			});
		});
		readerUrl = `http://127.0.0.1:${port}`;
	}, 20000);

	afterEach(async () => {
		collab?.closeAllConnections();
		await new Promise((resolve) => collab?.close(resolve));
	});
	afterAll(async () => {
		reader.kill('SIGKILL');
		await new Promise((resolve) => reader.once('close', resolve));
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('reads a PDF, gives what it read, and forgets it', async () => {
		await serve();
		expect(await (await fetch(base)).json()).toEqual({ enabled: true });
		const started = await send('ann', '%PDF-1.7 fine', '?first=2&last=5');
		expect(started.status).toBe(201);
		const { id } = await started.json();
		expect(await until('ann', id, 'done')).toMatchObject({
			pages: 2,
			progress: 0.5,
		});
		const result = await fetch(`${base}/jobs/${id}/result`, {
			headers: as('ann'),
		});
		expect(result.headers.get('content-type')).toBe('application/zip');
		const zip = Buffer.from(await result.arrayBuffer());
		expect(zip.toString('latin1')).toContain('["2", "5", "40"]');

		// Someone else's PDF is not there.
		expect((await ask('bob', id)).status).toBe(404);
		expect(
			(await fetch(`${base}/jobs/${id}/result`, { headers: as('bob') })).status,
		).toBe(404);

		await fetch(`${base}/jobs/${id}`, { method: 'DELETE', headers: as('ann') });
		expect((await ask('ann', id)).status).toBe(404);
		expect(fs.readdirSync(path.join(dir, 'work'))).toEqual([]);
	}, 20000);

	it('says why a PDF could not be read', async () => {
		await serve();
		const { id } = await (await send('ann', '%PDF-1.7 bad')).json();
		expect(await until('ann', id, 'failed')).toMatchObject({
			error: 'protected',
		});
		const refused = await send('ann', 'a text');
		expect(refused.status).toBe(400);
		expect(await refused.json()).toEqual({ error: 'not_a_pdf' });
	}, 20000);

	it('is for accounts, a few a day', async () => {
		await serve({ maxPerDay: 1 });
		const anonymous = await fetch(`${base}/jobs`, {
			method: 'POST',
			body: '%PDF-1.7 fine',
		});
		expect(anonymous.status).toBe(401);
		expect((await send('ann', '%PDF-1.7 x', '?first=a')).status).toBe(400);
		expect((await send('ann', '%PDF-1.7 fine')).status).toBe(201);
		expect((await send('ann', '%PDF-1.7 fine')).status).toBe(429);
	}, 20000);

	it('makes them wait their turn, and stops one that is left', async () => {
		await serve({ abandonedMs: 1500, sweepMs: 100 });
		const slow = (await (await send('ann', '%PDF-1.7 slow')).json()).id;
		await until('ann', slow, 'running');
		const next = (await (await send('bob', '%PDF-1.7 fine')).json()).id;
		expect(await ask('bob', next)).toMatchObject({
			state: 'waiting',
			ahead: 1,
		});
		expect(await module.status()).toEqual({
			enabled: true,
			ok: true,
			busy: true,
			waiting: 1,
		});
		// Nobody asks about Ann's any more: Bob's is read.
		expect(await until('bob', next, 'done')).toMatchObject({ state: 'done' });
		expect((await ask('ann', slow)).status).toBe(404);
	}, 20000);

	it('puts a new PDF of the same account in place of the one before', async () => {
		await serve();
		const slow = (await (await send('ann', '%PDF-1.7 slow')).json()).id;
		await until('ann', slow, 'running');
		const next = (await (await send('ann', '%PDF-1.7 fine')).json()).id;
		expect(await until('ann', next, 'done')).toMatchObject({ state: 'done' });
		expect((await ask('ann', slow)).status).toBe(404);
	}, 20000);

	it('is off without a server', async () => {
		await serve({ url: '' });
		expect(await (await fetch(base)).json()).toEqual({ enabled: false });
		expect((await send('ann', '%PDF-1.7 fine')).status).toBe(404);
		expect(await module.status()).toEqual({ enabled: false });
	});
});
