// scripts/offlineBuild.ts
// After each build (vite.config.ts): what the service worker installs when
// the person installs Feuillet for offline work (public/sw.js), and the
// build's id, which tells a tab that a newer version was published.
//
// - dist/sw.js gets the id and the list of files, with their sizes: a new
//   build changes sw.js, so browsers install the new worker;
// - dist/index.html gets the id, in <meta name="feuillet-build">.
//
// The list holds what Feuillet needs to open and edit offline, and its
// guide (guide/), not what
// only some people use: the spelling dictionaries of other languages than
// English and French, the image recognizer's model (ONNX), fonts and
// grammars, which the worker keeps once loaded.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const BUILD_ID_PLACEHOLDER = "const BUILD_ID = 'dev';";
export const PRECACHE_PLACEHOLDER = 'const PRECACHE = [];';

/** Spelling dictionaries installed: English and French. */
const KEPT_DICTIONARIES = new Set(['en', 'en-gb', 'fr']);

/** Whether a file of the build (path from dist/, with /) is installed. */
export function isPrecached(file: string): boolean {
	const parts = file.split('/');
	if (parts.length === 1) {
		// The worker itself, and the settings of the local version, aside.
		if (file === 'sw.js' || file.startsWith('userdata.local')) return false;
		return file === 'index.html' || /\.(json|svg|ico|png|sty)$/.test(file);
	}
	// The guide's pages (scripts/guideBuild.ts), and the stills of its
	// films, not the films; their style, script and search are in assets/.
	if (parts[0] === 'guide') return /\.(html|jpg)$/.test(file);
	if (parts[0] !== 'assets') return false;
	if (parts.length === 3) {
		return parts[1] === 'images' || parts[1] === 'math-fonts';
	}
	if (parts.length !== 2) return false;
	const name = parts[1];
	if (!/\.(js|mjs|css|wasm)$/.test(name)) return false;
	if (/^ort-wasm/.test(name)) return false;
	const dictionary = name.match(
		/^dictionary-([a-z]{2}(?:-[a-z]{2})?)-[A-Za-z0-9_-]{8}\.js$/,
	);
	return !dictionary || KEPT_DICTIONARIES.has(dictionary[1]);
}

function filesOf(dir: string, prefix = ''): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			// BusyTeX, Typst and the other tools are installed apart.
			if (!prefix && entry.name === 'core') return [];
			return filesOf(path.join(dir, entry.name), relative);
		}
		return entry.isFile() ? [relative] : [];
	});
}

export interface OfflineBuild {
	id: string;
	/** [address, bytes], sorted by address. */
	precache: [string, number][];
}

/** The build's id and its files to install, from what is in outDir. */
export function offlineBuildOf(outDir: string, base: string): OfflineBuild {
	const files = filesOf(outDir).filter(isPrecached).sort();
	const hash = createHash('sha256');
	const precache: [string, number][] = files.map((file) => {
		const content = readFileSync(path.join(outDir, file));
		hash.update(`${file}\0`);
		hash.update(createHash('sha256').update(content).digest());
		return [`${base}${file}`, content.length];
	});
	return { id: hash.digest('hex').slice(0, 12), precache };
}

/** Writes the id and the list into dist/sw.js and dist/index.html. */
export function writeOfflineBuild(outDir: string, base: string): OfflineBuild {
	const build = offlineBuildOf(outDir, base);

	const swPath = path.join(outDir, 'sw.js');
	const sw = readFileSync(swPath, 'utf8');
	if (
		!sw.includes(BUILD_ID_PLACEHOLDER) ||
		!sw.includes(PRECACHE_PLACEHOLDER)
	) {
		throw new Error(`${swPath} has no place for the build's id and files`);
	}
	writeFileSync(
		swPath,
		sw
			.replace(BUILD_ID_PLACEHOLDER, `const BUILD_ID = '${build.id}';`)
			.replace(
				PRECACHE_PLACEHOLDER,
				`const PRECACHE = ${JSON.stringify(build.precache)};`,
			),
	);

	const pagePath = path.join(outDir, 'index.html');
	const html = existsSync(pagePath) ? readFileSync(pagePath, 'utf8') : '';
	if (!html.includes('</head>')) {
		throw new Error(`${pagePath} has no <head> for the build's id`);
	}
	writeFileSync(
		pagePath,
		html.replace(
			'</head>',
			`\t<meta name="feuillet-build" content="${build.id}">\n\t</head>`,
		),
	);
	return build;
}
