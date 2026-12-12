/**
 * @jest-environment node
 */
// What a connection's uid leaves in the directories every uid may write to,
// removed when the connection closes (server/texlive/sharedDirs.js). Without
// root, every file here has the same owner: the files a closing uid would
// own are designated by their inodes instead.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { removeLeftovers } = require('../../../server/texlive/sharedDirs.js');

describe('TeX Live server: leftovers in shared directories', () => {
	let root: string;
	let shared: string;
	let outside: string;
	const owned = new Set<number>();
	const own = (target: string) => owned.add(fs.lstatSync(target).ino);
	const isLeftover = (stats: fs.Stats) => owned.has(stats.ino);

	beforeEach(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), 'shared-dirs-'));
		shared = path.join(root, 'tmp');
		outside = path.join(root, 'outside');
		fs.mkdirSync(shared);
		fs.mkdirSync(outside);
		owned.clear();
	});

	afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

	it('removes what the uid owns, whole, and leaves the rest', async () => {
		fs.mkdirSync(path.join(shared, 'mine', 'deep'), { recursive: true });
		fs.writeFileSync(path.join(shared, 'mine', 'deep', 'a.txt'), 'a');
		own(path.join(shared, 'mine'));
		fs.writeFileSync(path.join(shared, 'mine.txt'), 'b');
		own(path.join(shared, 'mine.txt'));
		fs.writeFileSync(path.join(shared, 'theirs.txt'), 'c');
		// In a directory of another uid.
		fs.mkdirSync(path.join(shared, 'theirs'));
		fs.writeFileSync(path.join(shared, 'theirs', 'mine.txt'), 'd');
		own(path.join(shared, 'theirs', 'mine.txt'));
		fs.writeFileSync(path.join(shared, 'theirs', 'theirs.txt'), 'e');

		await removeLeftovers([shared], isLeftover);

		expect(fs.readdirSync(shared).sort()).toEqual(['theirs', 'theirs.txt']);
		expect(fs.readdirSync(path.join(shared, 'theirs'))).toEqual(['theirs.txt']);
	});

	it('follows no link, its own or another uid’s', async () => {
		fs.writeFileSync(path.join(outside, 'mine.txt'), 'f');
		own(path.join(outside, 'mine.txt'));
		fs.symlinkSync(outside, path.join(shared, 'theirs-link'));
		fs.symlinkSync(path.join(outside, 'mine.txt'), path.join(shared, 'my-link'));
		own(path.join(shared, 'my-link'));

		await removeLeftovers([shared], isLeftover);

		expect(fs.readdirSync(shared)).toEqual(['theirs-link']);
		expect(fs.readFileSync(path.join(outside, 'mine.txt'), 'utf8')).toBe('f');
	});

	it('skips the directories missing', async () => {
		fs.writeFileSync(path.join(shared, 'mine.txt'), 'g');
		own(path.join(shared, 'mine.txt'));

		await removeLeftovers([path.join(root, 'missing'), shared], isLeftover);

		expect(fs.readdirSync(shared)).toEqual([]);
	});
});
