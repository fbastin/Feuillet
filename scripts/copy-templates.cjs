// scripts/copy-templates.cjs
// Copies the template gallery (« From Template Gallery ») to public/templates/,
// which the site then serves itself: the list, templates.json, and each
// template's archive and preview, with addresses relative to the list.
// Run once, or again to refresh: npm run templates:copy [-- <list URL>]
// The copy, not in Git, comes from TeXlyre's gallery by default; each
// template's description names its author and licence.
const fs = require('node:fs');
const path = require('node:path');

const SOURCE =
	process.argv[2] ||
	'https://texlyre.github.io/texlyre-templates/api/templates.json';
const DEST = path.resolve(__dirname, '../public/templates');
const CONCURRENCY = 4;

const download = async (url) => {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url}: ${response.status}`);
	return Buffer.from(await response.arrayBuffer());
};

async function main() {
	const list = JSON.parse((await download(SOURCE)).toString('utf8'));
	// The templates' files, by their address: where the copy keeps them.
	const base = new URL('../templates/', SOURCE).href;
	const files = new Map();
	const relocate = (value) => {
		if (Array.isArray(value)) return value.map(relocate);
		if (value && typeof value === 'object') {
			return Object.fromEntries(
				Object.entries(value).map(([key, entry]) => [key, relocate(entry)]),
			);
		}
		if (typeof value === 'string' && value.startsWith(base)) {
			const relative = value.slice(base.length);
			if (relative.split('/').some((part) => part === '..' || part === '')) {
				throw new Error(`Unexpected address: ${value}`);
			}
			files.set(value, relative);
			return relative;
		}
		return value;
	};
	const copy = relocate(list);

	const temporary = `${DEST}.new`;
	fs.rmSync(temporary, { recursive: true, force: true });
	fs.mkdirSync(temporary, { recursive: true });
	const queue = [...files];
	let bytes = 0;
	const worker = async () => {
		for (let next = queue.shift(); next; next = queue.shift()) {
			const [url, relative] = next;
			const content = await download(url);
			const target = path.join(temporary, relative);
			fs.mkdirSync(path.dirname(target), { recursive: true });
			fs.writeFileSync(target, content);
			bytes += content.length;
			console.log(`${relative} (${Math.round(content.length / 1024)} KB)`);
		}
	};
	await Promise.all(Array.from({ length: CONCURRENCY }, worker));
	fs.writeFileSync(
		path.join(temporary, 'templates.json'),
		`${JSON.stringify(copy, null, 2)}\n`,
	);
	fs.rmSync(DEST, { recursive: true, force: true });
	fs.renameSync(temporary, DEST);
	console.log(
		`${files.size} files, ${Math.round(bytes / 1e6)} MB, in ${path.relative(process.cwd(), DEST)}/`,
	);
}

main().catch((error) => {
	console.error(error.message);
	process.exit(1);
});
