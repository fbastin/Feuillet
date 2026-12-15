/**
 * @jest-environment node
 */
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
	BUILD_ID_PLACEHOLDER,
	PRECACHE_PLACEHOLDER,
	isPrecached,
	offlineBuildOf,
	writeOfflineBuild,
} from '../../../scripts/offlineBuild';

function build(files: Record<string, string>): string {
	const dir = mkdtempSync(path.join(tmpdir(), 'feuillet-build-'));
	for (const [file, content] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		writeFileSync(path.join(dir, file), content);
	}
	return dir;
}

const SW = `const A = 1;\n${BUILD_ID_PLACEHOLDER}\n${PRECACHE_PLACEHOLDER}\n`;
const INDEX = '<html><head><title>Feuillet</title></head><body></body></html>';

describe('offline build', () => {
	it('installs what Feuillet needs, not what only some people use', () => {
		expect(isPrecached('index.html')).toBe(true);
		expect(isPrecached('manifest.json')).toBe(true);
		expect(isPrecached('favicon.svg')).toBe(true);
		expect(isPrecached('feuillet.sty')).toBe(true);
		expect(isPrecached('userdata.json')).toBe(true);
		expect(isPrecached('assets/main-CBWvJD7-.js')).toBe(true);
		expect(isPrecached('assets/pdf.worker.min-CHFwMXne.mjs')).toBe(true);
		expect(isPrecached('assets/hunspell-B7u9vk2r.wasm')).toBe(true);
		expect(isPrecached('assets/images/feuillet-192.png')).toBe(true);
		// The guide: its pages, and its style, script and search in assets/.
		expect(isPrecached('guide/index.html')).toBe(true);
		expect(isPrecached('guide/fr/collaborer.html')).toBe(true);
		expect(isPrecached('assets/guide-search-fr-1a2b3c4d.js')).toBe(true);
		expect(isPrecached('guide/fr/notes.txt')).toBe(false);
		expect(isPrecached('guide/fr/media/relecture-accepter.jpg')).toBe(true);
		expect(isPrecached('guide/fr/media/relecture-accepter.mp4')).toBe(false);
		expect(isPrecached('assets/math-fonts/KaTeX_Main-Regular.woff2')).toBe(
			true,
		);
		// English and French dictionaries only.
		expect(isPrecached('assets/dictionary-fr-BZVPo4E2.js')).toBe(true);
		expect(isPrecached('assets/dictionary-en-gb-CEnDMdF6.js')).toBe(true);
		expect(isPrecached('assets/dictionary-pt-pt-CkUnErAS.js')).toBe(false);
		expect(isPrecached('assets/dictionary-pl-lKMQaewg.js')).toBe(false);
		// Neither the image recognizer, nor fonts, grammars, tools.
		expect(isPrecached('assets/ort-wasm-simd-threaded-Cpm-ox6i.wasm')).toBe(
			false,
		);
		expect(isPrecached('assets/model-BKBGXvsV.onnx')).toBe(false);
		expect(isPrecached('assets/fonts/FiraCode[wght].ttf')).toBe(false);
		expect(isPrecached('assets/grammars/grammars.json')).toBe(false);
		expect(isPrecached('core/busytex/busytex.wasm')).toBe(false);
		// Nor the worker itself, nor the local version's settings.
		expect(isPrecached('sw.js')).toBe(false);
		expect(isPrecached('userdata.local.json')).toBe(false);
	});

	it('gives the same id to the same build, another to a changed one', () => {
		const files = {
			'index.html': INDEX,
			'sw.js': SW,
			'assets/main-AAAAAAAA.js': 'main',
			'assets/fonts/a.ttf': 'font',
			'core/busytex/busytex.wasm': 'wasm',
		};
		const first = offlineBuildOf(build(files), '/');
		expect(first.precache).toEqual([
			['/assets/main-AAAAAAAA.js', 4],
			['/index.html', INDEX.length],
		]);
		expect(offlineBuildOf(build(files), '/').id).toBe(first.id);
		expect(
			offlineBuildOf(
				build({ ...files, 'assets/main-AAAAAAAA.js': 'changed' }),
				'/',
			).id,
		).not.toBe(first.id);
		// What is not installed does not change the id.
		expect(
			offlineBuildOf(build({ ...files, 'assets/fonts/a.ttf': 'other' }), '/')
				.id,
		).toBe(first.id);
	});

	it('writes the id and the files into sw.js and index.html', () => {
		const dir = build({
			'index.html': INDEX,
			'sw.js': SW,
			'assets/main-AAAAAAAA.js': 'main',
		});
		const result = writeOfflineBuild(dir, '/');
		const sw = readFileSync(path.join(dir, 'sw.js'), 'utf8');
		expect(sw).toContain(`const BUILD_ID = '${result.id}';`);
		expect(sw).toContain(
			`const PRECACHE = [["/assets/main-AAAAAAAA.js",4],["/index.html",${INDEX.length}]];`,
		);
		expect(readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain(
			`<meta name="feuillet-build" content="${result.id}">`,
		);
	});

	it('refuses a worker without the places to write them', () => {
		const dir = build({ 'index.html': INDEX, 'sw.js': 'const A = 1;' });
		expect(() => writeOfflineBuild(dir, '/')).toThrow(/no place/);
	});

	it("matches the repository's worker", () => {
		const sw = readFileSync(
			path.join(__dirname, '../../../public/sw.js'),
			'utf8',
		);
		expect(sw).toContain(BUILD_ID_PLACEHOLDER);
		expect(sw).toContain(PRECACHE_PLACEHOLDER);
	});
});
