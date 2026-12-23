// server/texlive/texliveFiles.js
// The files of this TeX Live (packages, fonts…) that the compilers running
// in the browser (BusyTeX) download when a document needs one that their
// preloaded bundle lacks:
//
//   GET /files/<year>/<format>/<name>   -> the file, or 404
//
// <format> is kpathsea's number for the kind of file (26 for TeX's inputs),
// as BusyTeX asks; the file is the one kpsewhich finds, and only within
// TeX Live's own trees. Another year's request goes to that year's server.
// No ticket: these are TeX Live's public files, which guests' compilers
// need too.

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pipeline } = require('node:stream');

// kpathsea's formats (kpse_file_format_type) that a compile reads, with
// kpsewhich's names for them. Not the formats (.fmt) and pools, built for
// this TeX Live's own programs, nor its configuration and scripts.
const FORMATS = new Map([
	[3, 'tfm'],
	[4, 'afm'],
	[6, 'bib'],
	[7, 'bst'],
	[11, 'map'],
	[20, 'ofm'],
	[23, 'ovf'],
	[25, 'graphic/figure'],
	[26, 'tex'],
	[32, 'type1 fonts'],
	[33, 'vf'],
	[35, 'ist'],
	[36, 'truetype fonts'],
	[37, 'type42 fonts'],
	[39, 'other text files'],
	[40, 'other binary files'],
	[41, 'misc fonts'],
	[44, 'enc files'],
	[45, 'cmap files'],
	[46, 'subfont definition files'],
	[47, 'opentype fonts'],
	[48, 'pdftex config'],
	[49, 'lig files'],
	[51, 'lua'],
	[52, 'font feature files'],
	[53, 'cid maps'],
]);

// TeX Live's trees whose files may be sent: those of $TEXMF (the
// distribution, the site's own with feuillet.sty, the font maps generated
// with the installation…), but not a person's own nor the configuration.
const PERSONAL_TREES = ['TEXMFHOME', 'TEXMFVAR', 'TEXMFCONFIG', 'TEXMFSYSCONFIG'];

const NAME = /^[A-Za-z0-9_][A-Za-z0-9._+-]{0,199}$/;
const ROUTE = /^\/files\/(\d{4})\/(\d{1,2})\/([^/]+)$/;
const MAX_REMEMBERED = 20000;
const MAX_LOOKUPS = 4;
const MAX_WAITING = 200;
const LOOKUP_TIMEOUT_MS = 10 * 1000;

// What kpsewhich answers: nothing when it does not find the file, which it
// says by exiting with 1. Rejects when it could not look (too slow, no room
// for one more process…): that says nothing of the file.
const run = (args, cwd) =>
	new Promise((resolve, reject) => {
		execFile(
			'kpsewhich',
			args,
			{ cwd, timeout: LOOKUP_TIMEOUT_MS, windowsHide: true, encoding: 'utf8' },
			(error, stdout) => {
				if (!error) resolve(stdout.trim());
				else if (error.code === 1) resolve('');
				else reject(error);
			},
		);
	});

// TeX Live's trees, as real paths, each ending with the separator.
const findTrees = async (cwd) => {
	const real = (tree) => {
		try {
			return fs.realpathSync(tree) + path.sep;
		} catch {
			return null;
		}
	};
	const personal = new Set();
	for (const variable of PERSONAL_TREES) {
		const value = (await run([`-var-value=${variable}`], cwd)).trim();
		if (value && path.isAbsolute(value)) personal.add(real(value));
	}
	const trees = (await run(['--expand-path=$TEXMF'], cwd))
		.split(path.delimiter)
		.map((tree) => tree.trim())
		.filter((tree) => tree && path.isAbsolute(tree))
		.map(real)
		.filter((tree) => tree && !personal.has(tree));
	if (trees.length === 0) throw new Error('no TeX Live tree');
	return [...new Set(trees)];
};

/**
 * The handler of /files/, for the server of `year`.
 * - `lookup(formatName, name)` finds a file (kpsewhich by default);
 * - `trees` are the directories whose files may be sent (TeX Live's own by
 *   default);
 * - `forward(year, req, res)` sends a request to another year's server, and
 *   returns false when there is none.
 * A 404 says that TeX Live has no such file: BusyTeX remembers it and does
 * not ask again. Anything else that fails is a 503.
 */
const createTexliveFiles = ({
	year,
	lookup,
	trees,
	forward = () => false,
	allowOrigin = () => {},
}) => {
	// An empty directory to look up from: kpsewhich also looks in the
	// current one.
	let emptyDir = null;
	const cwd = () => {
		if (!emptyDir) emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kpse-'));
		return emptyDir;
	};
	const find = lookup ?? ((format, name) => run([`-format=${format}`, name], cwd()));
	let allowed = trees ? Promise.resolve(trees) : null;
	const allowedTrees = () => {
		if (!allowed) {
			allowed = findTrees(cwd());
			// Asked again the next time.
			allowed.catch(() => {
				allowed = null;
			});
		}
		return allowed;
	};

	// What was found, by format and name: a real path, or null.
	const remembered = new Map();
	let running = 0;
	const waiting = [];
	const take = () =>
		new Promise((resolve, reject) => {
			if (running < MAX_LOOKUPS) {
				running++;
				resolve();
			} else if (waiting.length < MAX_WAITING) {
				waiting.push(resolve);
			} else {
				reject(new Error('busy'));
			}
		});
	const give = () => {
		const next = waiting.shift();
		if (next) next();
		else running--;
	};

	// Throws when it could not look: nothing is remembered then.
	const locate = async (format, name) => {
		const key = `${format}/${name}`;
		if (remembered.has(key)) return remembered.get(key);
		await take();
		let found = null;
		try {
			const result = (await find(FORMATS.get(format), name)).split(/\r?\n/)[0];
			if (result) {
				const real = fs.realpathSync(path.resolve(cwd(), result));
				const inTree = (await allowedTrees()).some((tree) =>
					real.startsWith(tree),
				);
				if (inTree && fs.statSync(real).isFile()) found = real;
			}
		} finally {
			give();
		}
		if (remembered.size >= MAX_REMEMBERED) {
			remembered.delete(remembered.keys().next().value);
		}
		remembered.set(key, found);
		return found;
	};

	const send = (res, status, text) => {
		res.writeHead(status, {
			'Content-Type': 'text/plain; charset=utf-8',
			'Cache-Control': status === 404 ? 'public, max-age=3600' : 'no-store',
		});
		res.end(text);
	};

	const handles = (url) => url.startsWith('/files/');

	const handle = async (req, res) => {
		allowOrigin(req, res);
		if (req.method !== 'GET' && req.method !== 'HEAD') {
			res.setHeader('Allow', 'GET, HEAD');
			send(res, 405, 'Method not allowed\n');
			return;
		}
		const match = ROUTE.exec((req.url || '').split('?')[0]);
		if (!match) {
			send(res, 404, 'Not found\n');
			return;
		}
		const [, wanted, formatText] = match;
		if (wanted !== year) {
			if (!forward(wanted, req, res)) send(res, 503, 'No such year here\n');
			return;
		}
		let name;
		try {
			name = decodeURIComponent(match[3]);
		} catch {
			send(res, 404, 'Not found\n');
			return;
		}
		const format = Number(formatText);
		if (!FORMATS.has(format) || !NAME.test(name) || name.includes('..')) {
			send(res, 404, 'Not found\n');
			return;
		}
		let file;
		try {
			file = await locate(format, name);
		} catch {
			send(res, 503, 'Unavailable\n');
			return;
		}
		if (!file) {
			send(res, 404, 'Not found\n');
			return;
		}
		let size;
		try {
			size = fs.statSync(file).size;
		} catch {
			// Gone since it was found: looked up again the next time.
			remembered.delete(`${format}/${name}`);
			send(res, 503, 'Unavailable\n');
			return;
		}
		res.writeHead(200, {
			'Content-Type': 'application/octet-stream',
			'Content-Length': size,
			'Cache-Control': 'public, max-age=86400',
			'X-Content-Type-Options': 'nosniff',
		});
		if (req.method === 'HEAD') {
			res.end();
			return;
		}
		// Closes the file too when the download is cut.
		pipeline(fs.createReadStream(file), res, () => {});
	};

	return { handles, handle };
};

module.exports = { createTexliveFiles, FORMATS };
