/**
 * @jest-environment node
 */
// deploy/publish.sh --download, from releases in a folder (file://): the
// application of this commit goes to the web root, whose template gallery
// stays, or is copied when there is none, as the archives hold none.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.join(__dirname, '../../..');
const hasTools = ['rsync', 'curl', 'git', 'tar'].every(
	(tool) => spawnSync(tool, ['--version']).status === 0,
);

(hasTools ? describe : describe.skip)('deploy/publish.sh --download', () => {
	let dir: string;
	const at = (...parts: string[]) => path.join(dir, ...parts);
	const write = (file: string, text: string) => {
		fs.mkdirSync(path.dirname(at(file)), { recursive: true });
		fs.writeFileSync(at(file), text);
	};
	const run = (command: string, args: string[], options = {}) => {
		const done = spawnSync(command, args, { encoding: 'utf8', ...options });
		if (done.status !== 0) throw new Error(`${command} ${args.join(' ')}: ${done.stderr}`);
		return done.stdout.trim();
	};
	const pack = (folder: string, archive: string) => {
		run('tar', ['-czf', at(archive), '-C', at(folder), '.']);
		return createHash('sha256').update(fs.readFileSync(at(archive))).digest('hex');
	};
	const files = (folder: string) =>
		(fs.readdirSync(at(folder), { recursive: true, withFileTypes: true }) as fs.Dirent[])
			.filter((entry) => entry.isFile())
			.map((entry) => path.relative(at(folder), path.join(entry.parentPath, entry.name)))
			.sort();

	const APP = ['assets/new.js', 'core/engine.wasm', 'index.html', 'userdata.json', 'userdata.mobile.json'];

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feuillet-publish-'));
		// A repository with this script.
		fs.mkdirSync(at('repository/deploy'), { recursive: true });
		fs.copyFileSync(path.join(ROOT, 'deploy/publish.sh'), at('repository/deploy/publish.sh'));
		const git = (...args: string[]) =>
			run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.org', '-C', at('repository'), ...args]);
		git('init', '-q');
		git('add', '.');
		git('commit', '-q', '-m', 'one');
		const commit = git('rev-parse', 'HEAD');

		// What GitHub built of it.
		const servers = '"wss://feuillet.slashbin.net/collab" "wss://feuillet.slashbin.net/texlive/"';
		write('app/index.html', 'new');
		write('app/assets/new.js', 'new');
		write('app/userdata.json', servers);
		write('app/userdata.mobile.json', servers);
		write('core/engine.wasm', 'core');
		fs.mkdirSync(at('releases'));
		const app = pack('app', `releases/feuillet-app-${commit}.tar.gz`);
		const core = pack('core', 'releases/feuillet-core-0123456789abcdef.tar.gz');
		write(
			`releases/feuillet-app-${commit}.txt`,
			`commit=${commit}\napp_sha256=${app}\ncore=0123456789abcdef\ncore_sha256=${core}\n`,
		);

		// The gallery to copy.
		const gallery = `file://${at('gallery')}/templates`;
		write(
			'gallery/api/templates.json',
			JSON.stringify({ templates: [{ downloadUrl: `${gallery}/a/one.zip`, previewImage: `${gallery}/a/one.png` }] }),
		);
		write('gallery/templates/a/one.zip', 'archive');
		write('gallery/templates/a/one.png', 'preview');
		fs.mkdirSync(at('site'));
	});
	afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

	const publish = (env = {}) =>
		run('bash', [at('repository/deploy/publish.sh'), '--download'], {
			env: {
				PATH: process.env.PATH,
				HOME: dir,
				XDG_CACHE_HOME: at('cache'),
				XDG_STATE_HOME: at('state'),
				DOMAIN: 'feuillet.example.org',
				WEBROOT: at('site'),
				FEUILLET_RELEASES: `file://${at('releases')}`,
				FEUILLET_GALLERY: `file://${at('gallery')}`,
				...env,
			},
		});

	it('keeps the gallery of the site, and removes what the application no longer has', () => {
		write('site/templates/templates.json', 'the gallery of the site');
		write('site/templates/b/two.zip', 'archive');
		write('site/old.html', 'old');
		publish();
		expect(files('site')).toEqual([...APP, 'templates/b/two.zip', 'templates/templates.json'].sort());
		expect(fs.readFileSync(at('site/templates/templates.json'), 'utf8')).toBe('the gallery of the site');
		expect(fs.readFileSync(at('site/userdata.json'), 'utf8')).toContain('"wss://feuillet.example.org/collab"');
	});

	it('copies the gallery to a site without one, once', () => {
		expect(publish()).toContain('Copying the template gallery');
		expect(files('site')).toEqual(
			[...APP, 'templates/a/one.png', 'templates/a/one.zip', 'templates/templates.json'].sort(),
		);
		expect(JSON.parse(fs.readFileSync(at('site/templates/templates.json'), 'utf8'))).toEqual({
			templates: [{ downloadUrl: 'a/one.zip', previewImage: 'a/one.png' }],
		});
		expect(publish()).not.toContain('Copying the template gallery');
		expect(fs.existsSync(at('site/templates/a/one.zip'))).toBe(true);
	});

	it('publishes all the same when the gallery cannot be copied', () => {
		publish({ FEUILLET_GALLERY: `file://${at('nowhere')}` });
		expect(files('site')).toEqual([...APP].sort());
	});
});
