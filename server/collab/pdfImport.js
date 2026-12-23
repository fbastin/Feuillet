// server/collab/pdfImport.js
// « Import a PDF »: the PDF goes to MinerU's server (server/pdfimport), on
// this machine, on a network of its own without Internet
// (deploy/docker-compose.yml), and what it read of it comes back, which the
// application writes in LaTeX (src/utils/pdfToLatex.ts). For signed-in
// accounts only, one PDF at a time each; a PDF nobody asks about any more
// (its page closed) is stopped and erased, and nothing is kept or logged of
// what it says.
//
//   GET    /pdf-import            -> {enabled}
//   POST   /pdf-import/jobs?first=1&last=0  the PDF (token) -> {id}
//   GET    /pdf-import/jobs/ID    (token) -> {state, ahead, progress, pages,
//                                 error?, total?, most?}
//   GET    /pdf-import/jobs/ID/result       (token) -> the .zip
//   DELETE /pdf-import/jobs/ID    (token) -> {ok}
//
// Environment (read by server.js):
//   PDF_IMPORT_URL   MinerU's server, e.g. http://pdfimport:8020; unset turns
//                    the import of PDFs off
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const MAX_BYTES = 50 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PER_DAY = 30;
const TIMEOUT_MS = 15 * 1000;
const TRANSFER_MS = 10 * 60 * 1000;
// The page asks every few seconds; without a sign of it for this long, it is
// closed. Browsers ask once a minute at least for a tab in the background.
const ABANDONED_MS = 5 * 60 * 1000;
const JOB = /^\/pdf-import\/jobs\/([\w-]{10,60})(\/result)?$/;

class PdfImportError extends Error {
	constructor(status, code) {
		super(code);
		this.status = status;
		this.code = code;
	}
}

const createPdfImport = ({
	accounts,
	url,
	log = () => {},
	maxPerDay = MAX_PER_DAY,
	abandonedMs = ABANDONED_MS,
	sweepMs = 30 * 1000,
}) => {
	const base = (url || '').replace(/\/+$/, '');
	// Each job's account, and when it was last asked about.
	const jobs = new Map();
	const recent = new Map();
	const sending = new Set();

	const ask = async (path, options = {}) => {
		try {
			return await fetch(`${base}${path}`, {
				signal: AbortSignal.timeout(TIMEOUT_MS),
				...options,
			});
		} catch {
			throw new PdfImportError(502, 'pdf_import_failed');
		}
	};

	const remove = async (id) => {
		jobs.delete(id);
		const response = await ask(`/jobs/${id}`, { method: 'DELETE' });
		await response.arrayBuffer();
	};

	setInterval(() => {
		const now = Date.now();
		for (const [id, job] of jobs) {
			if (now - job.seenAt < abandonedMs) continue;
			remove(id).catch(() => {});
		}
		for (const [account, times] of recent) {
			if (times.every((time) => now - time >= DAY_MS)) recent.delete(account);
		}
	}, sweepMs).unref();

	const reply = (res, status, body) => {
		res.writeHead(status, {
			'Content-Type': 'application/json',
			'Cache-Control': 'no-store',
		});
		res.end(JSON.stringify(body));
	};

	const start = async (req, account) => {
		const size = Number(req.headers['content-length']);
		if (!Number.isInteger(size) || size <= 0) throw new PdfImportError(411, 'length_required');
		if (size > MAX_BYTES) throw new PdfImportError(413, 'too_big');
		const params = new URL(req.url, 'http://localhost').searchParams;
		const page = (name, other) => {
			const value = params.get(name) ?? other;
			if (!/^\d{1,5}$/.test(value)) throw new PdfImportError(400, 'invalid_pages');
			return value;
		};
		const pages = `first=${page('first', '1')}&last=${page('last', '0')}`;
		const times = (recent.get(account) ?? []).filter((time) => Date.now() - time < DAY_MS);
		if (times.length >= maxPerDay) throw new PdfImportError(429, 'too_many_pdfs');
		if (sending.has(account)) throw new PdfImportError(409, 'already_sending');
		sending.add(account);
		try {
			// Another one, from a page closed or reloaded since: this one instead.
			for (const [id, job] of jobs) {
				if (job.account === account) await remove(id);
			}
			const response = await ask(`/jobs?${pages}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/pdf', 'Content-Length': String(size) },
				body: Readable.toWeb(req),
				duplex: 'half',
				signal: AbortSignal.timeout(TRANSFER_MS),
			});
			const answer = await response.json().catch(() => ({}));
			if (response.status !== 201) {
				const known = { 400: 400, 413: 413, 503: 503 }[response.status];
				throw new PdfImportError(known ?? 502, known ? String(answer.error) : 'pdf_import_failed');
			}
			times.push(Date.now());
			recent.set(account, times);
			jobs.set(answer.id, { account, seenAt: Date.now() });
			return { id: answer.id };
		} finally {
			sending.delete(account);
		}
	};

	const handles = (path) =>
		path === '/pdf-import' || path === '/pdf-import/jobs' || JOB.test(path);

	const handle = async (req, res, path) => {
		try {
			if (path === '/pdf-import') {
				req.resume();
				reply(res, 200, { enabled: Boolean(base) });
				return;
			}
			if (!base) throw new PdfImportError(404, 'pdf_import_disabled');
			const account = await accounts.identify(req);
			if (path === '/pdf-import/jobs') {
				if (req.method !== 'POST') throw new PdfImportError(405, 'method_not_allowed');
				reply(res, 201, await start(req, account));
				return;
			}
			req.resume();
			const [, id, result] = path.match(JOB);
			const job = jobs.get(id);
			// Someone else's is not there either.
			if (!job || job.account !== account) throw new PdfImportError(404, 'not_found');
			job.seenAt = Date.now();
			if (req.method === 'DELETE' && !result) {
				await remove(id);
				reply(res, 200, { ok: true });
				return;
			}
			if (req.method !== 'GET') throw new PdfImportError(405, 'method_not_allowed');
			const response = await ask(`/jobs/${id}${result ?? ''}`, {
				signal: AbortSignal.timeout(result ? TRANSFER_MS : TIMEOUT_MS),
			});
			if (!response.ok) {
				await response.arrayBuffer().catch(() => {});
				// Its server started again since: it knows nothing of it.
				if (response.status === 404) jobs.delete(id);
				throw new PdfImportError(
					response.status === 404 ? 404 : 502,
					response.status === 404 ? 'not_found' : 'pdf_import_failed',
				);
			}
			if (!result) {
				reply(res, 200, await response.json());
				return;
			}
			res.writeHead(200, {
				'Content-Type': 'application/zip',
				'Cache-Control': 'no-store',
				...(response.headers.get('content-length')
					? { 'Content-Length': response.headers.get('content-length') }
					: {}),
			});
			await pipeline(Readable.fromWeb(response.body), res);
		} catch (error) {
			if (res.headersSent) {
				res.destroy();
				return;
			}
			const status = Number.isInteger(error?.status) ? error.status : 500;
			if (status >= 500) log(`pdf import: ${error?.code ?? error?.name ?? 'error'}`);
			// What is left of a PDF refused is not read.
			if (!req.complete) res.setHeader('Connection', 'close');
			reply(res, status, {
				error: typeof error?.code === 'string' ? error.code : 'server_error',
			});
			req.resume();
		}
	};

	// For the administration page: whether MinerU's server answers.
	const status = async () => {
		if (!base) return { enabled: false };
		try {
			const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(3000) });
			const { busy, waiting } = await response.json();
			return { enabled: true, ok: response.ok, busy: Boolean(busy), waiting: Number(waiting) || 0 };
		} catch {
			return { enabled: true, ok: false };
		}
	};

	return { handles, handle, status };
};

module.exports = { createPdfImport };
