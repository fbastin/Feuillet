/**
 * @jest-environment node
 */
// A tab closed during a compile (server/texlive/server.js, Session.close):
// the programs end, then the working tree goes. When it cannot be removed,
// as on Windows while a program still holds it, the server goes on. The
// real server, with a stand-in for latexmk that never ends.
import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

import WebSocket from 'ws';

const SERVER = path.join(__dirname, '../../../server/texlive/server.js');

const freePort = () =>
	new Promise<number>((resolve) => {
		const probe = net.createServer();
		probe.listen(0, '127.0.0.1', () => {
			const { port } = probe.address() as net.AddressInfo;
			probe.close(() => resolve(port));
		});
	});

const until = async (what: () => Promise<boolean> | boolean) => {
	const end = Date.now() + 10_000;
	while (Date.now() < end) {
		if (await what()) return;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	throw new Error('Too long');
};

describe('a tab closed during a compile', () => {
	let dir: string;
	let port: number;
	let server: ChildProcess;
	let output: string;

	const started = () => path.join(dir, 'started');
	// The working trees of the connections.
	const work = () => fs.readdirSync(path.join(dir, 'work')).filter((name) => /^[0-9a-f-]{36}$/.test(name));
	const healthy = () =>
		fetch(`http://127.0.0.1:${port}/health`)
			.then((response) => response.ok)
			.catch(() => false);
	const running = () => {
		try {
			process.kill(Number(fs.readFileSync(started(), 'utf8')), 0);
			return true;
		} catch {
			return false;
		}
	};

	// The folders of closed connections cannot be removed, when `refuse`.
	const start = async (refuse: boolean) => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feuillet-session-'));
		port = await freePort();
		output = '';
		fs.writeFileSync(
			path.join(dir, 'latexmk'),
			`#!/bin/sh\necho $$ >"${started()}.part"\nmv "${started()}.part" "${started()}"\nexec sleep 30\n`,
			{ mode: 0o755 },
		);
		fs.writeFileSync(
			path.join(dir, 'refuse.cjs'),
			`const fs = require('node:fs');
			const rm = fs.promises.rm;
			fs.promises.rm = (target, options) =>
				/work.[0-9a-f-]{36}$/.test(target)
					? Promise.reject(Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }))
					: rm(target, options);`,
		);
		server = spawn(
			process.execPath,
			[...(refuse ? ['--require', path.join(dir, 'refuse.cjs')] : []), SERVER],
			{
				env: {
					PATH: `${dir}:${process.env.PATH}`,
					HOME: dir,
					HOST: '127.0.0.1',
					PORT: String(port),
					WORK_DIR: path.join(dir, 'work'),
					TEXLIVE_YEAR: '2026',
				} as NodeJS.ProcessEnv,
				stdio: ['ignore', 'pipe', 'pipe'],
			},
		);
		server.stdout?.on('data', (data) => {
			output += data;
		});
		server.stderr?.on('data', (data) => {
			output += data;
		});
		await until(healthy);
	};
	const closeDuringCompile = async () => {
		const socket = new WebSocket(`ws://127.0.0.1:${port}/`);
		await new Promise((resolve, reject) => {
			socket.on('open', resolve);
			socket.on('error', reject);
		});
		socket.send(
			JSON.stringify({
				requestId: 'a',
				mainFile: 'main.tex',
				format: 'pdf',
				files: [{ path: 'main.tex', content: Buffer.from('x').toString('base64') }],
				options: {},
			}),
		);
		await until(() => fs.existsSync(started()));
		expect(work()).toHaveLength(1);
		socket.terminate();
		await until(() => !running());
	};

	afterEach(() => {
		server.kill();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('leaves nothing behind', async () => {
		await start(false);
		await closeDuringCompile();
		await until(() => work().length === 0);
		expect(await healthy()).toBe(true);
	}, 20_000);

	it('does not stop the server when its folder cannot be removed', async () => {
		await start(true);
		await closeDuringCompile();
		await until(() => /working tree not removed: EBUSY/.test(output));
		expect(await healthy()).toBe(true);
		expect(server.exitCode).toBeNull();
	}, 20_000);
});
