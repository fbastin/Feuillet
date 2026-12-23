/**
 * @jest-environment node
 */
// The monthly refresh of the servers' images (deploy/refresh-images.sh),
// run with stand-ins for docker and docker compose, and the copy of the
// servers' sources it builds from (install_sources in deploy/install.sh).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.join(__dirname, '../../..');
let dir: string;

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feuillet-refresh-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const script = (name: string, text: string) => {
	const file = path.join(dir, name);
	fs.writeFileSync(file, `#!/bin/bash\n${text}`, { mode: 0o755 });
	return file;
};

// The servers are healthy; the TeX Live one answers year $YEAR (none when
// empty), texlive/texlive:latest is of $LATEST and was the image $BASE here.
const DOCKER = `
echo "docker $*" >>"$CALLS"
case "$*" in
"info "*) echo / ;;
"inspect --format {{ .Config.Image }} "*) echo "feuillet-\${4#id-}" ;;
"inspect --format {{ .Image }} "*) [ -z "$UNREADABLE" ] && echo "sha256:\${4#id-}" ;;
"inspect "*) echo healthy ;;
"image inspect "*" texlive/texlive:latest") [ -n "$BASE" ] && echo "$BASE" ;;
"image inspect "*) echo "sha256:new" ;;
"exec "*) [ -n "$YEAR" ] && echo "pdfTeX 3.141592653-2.6-1.40.28 (TeX Live $YEAR)" ;;
"run "*) echo "pdfTeX 3.141592653-2.6-1.40.28 (TeX Live $LATEST)" ;;
esac
`;
const COMPOSE = `
echo "compose $*" >>"$CALLS"
case "$1" in
ps) printf 'id-collab\\nid-texlive\\n' ;;
config) printf 'collab\\ntexlive\\ntexlive-2025\\n' ;;
esac
`;

const refresh = (env: Record<string, string>) => {
	const calls = path.join(dir, 'calls');
	const run = spawnSync('bash', [path.join(ROOT, 'deploy/refresh-images.sh')], {
		encoding: 'utf8',
		env: {
			PATH: process.env.PATH,
			CALLS: calls,
			YEAR: '2026',
			LATEST: '2026',
			BASE: 'sha256:base',
			UNREADABLE: '',
			FEUILLET_BACKUP_ENV: path.join(dir, 'none'),
			FEUILLET_DOCKER: script('docker', DOCKER),
			FEUILLET_COMPOSE: script('compose', COMPOSE),
			FEUILLET_IMAGES_MIN_FREE_GB: '0',
			FEUILLET_IMAGES_HEALTH_SECONDS: '1',
			BACKUP_STATUS_DIR: path.join(dir, 'status'),
			...env,
		} as NodeJS.ProcessEnv,
	});
	return {
		code: run.status,
		status: JSON.parse(fs.readFileSync(path.join(dir, 'status/images.json'), 'utf8')),
		calls: fs.readFileSync(calls, 'utf8').trim().split('\n'),
	};
};

describe('the monthly refresh of the images', () => {
	it('rebuilds every server, and says what changed', () => {
		const { code, status, calls } = refresh({});
		expect(code).toBe(0);
		expect(status).toEqual(
			expect.objectContaining({ ok: true, texlive: 2026, changed: ['feuillet-collab', 'feuillet-texlive'] }),
		);
		expect(status).not.toHaveProperty('newTexlive');
		expect(calls).toContain('compose build --pull collab texlive texlive-2025');
		expect(calls).toContain('compose up -d --no-build');
		expect(calls.filter((call) => /^docker (tag|image rm) /.test(call))).toEqual([]);
	});

	it('stays on the year in use when another is out, also for what install.sh builds next', () => {
		const { code, status, calls } = refresh({ LATEST: '2027' });
		expect(code).toBe(0);
		expect(status).toEqual(expect.objectContaining({ ok: true, texlive: 2026, newTexlive: 2027 }));
		expect(calls).toContain('compose build --pull collab texlive-2025');
		expect(calls).toContain('docker tag sha256:base texlive/texlive:latest');
	});

	it('leaves no image of the new year under that name when there was none', () => {
		const { calls } = refresh({ LATEST: '2027', BASE: '' });
		expect(calls).toContain('docker image rm texlive/texlive:latest');
	});

	it.each([
		['the TeX Live server does not answer', { YEAR: '' }, /^cannot read the year of feuillet-texlive$/],
		['something else stops it', { UNREADABLE: '1' }, /^it stopped before its end/],
	])('tells the administrators when %s', (_what, env, error) => {
		const { code, status, calls } = refresh(env);
		expect(code).toBe(1);
		expect(status).toEqual(
			expect.objectContaining({ ok: false, error: expect.stringMatching(error), rolledBack: false }),
		);
		expect(calls.some((call) => call.startsWith('compose build'))).toBe(false);
	});
});

describe("the copy of the servers' sources", () => {
	it('has all that docker-compose.yml builds, and not what a server run here left', () => {
		const from = path.join(dir, 'repository');
		fs.cpSync(path.join(ROOT, 'deploy'), path.join(from, 'deploy'), { recursive: true });
		fs.cpSync(path.join(ROOT, 'server'), path.join(from, 'server'), {
			recursive: true,
			filter: (source) => path.basename(source) !== 'node_modules',
		});
		for (const left of ['node_modules/ws', 'accounts', 'history']) {
			fs.mkdirSync(path.join(from, 'server/collab', left), { recursive: true });
			fs.writeFileSync(path.join(from, 'server/collab', left, 'left.json'), '{}');
		}
		const install = fs.readFileSync(path.join(ROOT, 'deploy/install.sh'), 'utf8');
		const [body] = install.match(/^install_sources\(\) \{\n[\s\S]*?^\}\n/m) ?? [];
		const to = path.join(dir, 'lib/feuillet');
		// Twice: an update replaces the copy.
		for (let i = 0; i < 2; i++) {
			const run = spawnSync(script('install', `set -euo pipefail\n${body}\ninstall_sources\n`), {
				encoding: 'utf8',
				env: { PATH: process.env.PATH, HERE: path.join(from, 'deploy'), SOURCES: to } as NodeJS.ProcessEnv,
			});
			expect(run.stderr).toBe('');
			expect(run.status).toBe(0);
			fs.rmSync(path.join(from, 'server/collab/totp.js'), { force: true });
		}

		const compose = fs.readFileSync(path.join(to, 'deploy/docker-compose.yml'), 'utf8');
		const contexts = [...compose.matchAll(/(?:build|context): (\.\.\/\S+)/g)].map((match) => match[1]);
		expect(new Set(contexts)).toEqual(new Set(['../server/collab', '../server/texlive', '../server/languagetool', '../server/pdfimport']));
		for (const context of contexts) {
			expect(fs.existsSync(path.join(to, 'deploy', context, 'Dockerfile'))).toBe(true);
		}
		expect(fs.existsSync(path.join(to, 'server/collab/history.js'))).toBe(true);
		expect(fs.existsSync(path.join(to, 'server/texlive/texmf'))).toBe(true);
		for (const absent of ['node_modules', 'accounts', 'history', 'totp.js']) {
			expect(fs.existsSync(path.join(to, 'server/collab', absent))).toBe(false);
		}
		expect(fs.readdirSync(path.dirname(to))).toEqual(['feuillet']);
	});
});
