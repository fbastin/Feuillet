/**
 * @jest-environment node
 */
// server/texlive/feuillet-texlive.sh on macOS, with stand-ins for its
// programs: updating, launchd refuses the new service while the one before
// ends; and what it says is missing.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = path.join(__dirname, '../../../server/texlive/feuillet-texlive.sh');
const TOOLS = ['cat', 'dirname', 'head', 'id', 'mkdir', 'mv', 'rm', 'sed'];
let dir: string;

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feuillet-launchd-'));
	fs.mkdirSync(path.join(dir, 'bin'));
	for (const tool of TOOLS) {
		const found = execFileSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).trim();
		fs.symlinkSync(found, path.join(dir, 'bin', tool));
	}
	fs.symlinkSync(process.execPath, path.join(dir, 'bin/node'));
	const fake = (name: string, text: string) =>
		fs.writeFileSync(path.join(dir, 'bin', name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
	fake('uname', 'echo Darwin');
	fake('sleep', ':');
	for (const name of ['npm', 'latexmk', 'pdflatex', 'pandoc']) fake(name, ':');
	fake('tex', 'echo "TeX 3.141592653 (TeX Live 2026)"');
	// Refuses the service $REFUSALS times, as while the one before ends.
	fake(
		'launchctl',
		`echo "$1" >>"$HOME/launchctl"
[ "$1" = bootstrap ] || exit 0
if [ "$(sed -n '/bootstrap/p' "$HOME/launchctl" | sed -n '$=')" -le "$REFUSALS" ]; then
	echo 'Bootstrap failed: 5: Input/output error' >&2
	exit 5
fi
echo >"$HOME/running"`,
	);
	// The site's files, and the server's health once it runs.
	fake(
		'curl',
		`case "$*" in
*/health) [ -e "$HOME/running" ] && echo '{"year":2026}' ;;
*files.txt*) echo server.js >"$4" ;;
*) echo >"$4" ;;
esac`,
	);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const install = (refusals: number) => {
	const run = spawnSync('/bin/sh', [SCRIPT, '--yes', 'https://feuillet.example.org'], {
		encoding: 'utf8',
		env: { PATH: path.join(dir, 'bin'), HOME: dir, REFUSALS: String(refusals) } as unknown as NodeJS.ProcessEnv,
	});
	return { ...run, launchctl: fs.readFileSync(path.join(dir, 'launchctl'), 'utf8').trim().split('\n') };
};

describe('feuillet-texlive.sh on macOS', () => {
	it('waits for the service before to end', () => {
		const run = install(3);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		expect(run.launchctl).toEqual(['bootout', 'bootstrap', 'bootstrap', 'bootstrap', 'bootstrap']);
		expect(run.stdout).toContain("This computer's compile server answers on ws://127.0.0.1:7045/ (TeX Live 2026).");
	});

	it('says why when launchd never takes it', () => {
		const run = install(1000);
		expect(run.status).toBe(1);
		expect(run.stderr).toContain('macOS did not start the service. Bootstrap failed: 5: Input/output error');
	});

	it('says what Word documents lack without Ghostscript', () => {
		expect(install(0).stdout).toContain('Ghostscript is missing');
		fs.writeFileSync(path.join(dir, 'bin/gs'), '#!/bin/sh\n', { mode: 0o755 });
		expect(install(0).stdout).not.toContain('Ghostscript is missing');
	});
});
