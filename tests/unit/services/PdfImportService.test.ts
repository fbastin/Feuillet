// A project from a PDF (src/services/PdfImportService.ts): what the server
// says of it on the way, and the project it makes.
import { Blob as NodeBlob } from 'node:buffer';
import JSZip from 'jszip';

import {
	AccountServerError,
	accountSyncService,
	type PdfImportState,
} from '@src/services/AccountSyncService';
import { pdfImportService } from '@src/services/PdfImportService';

jest.mock('@/i18n', () => ({
	t: (key: string, values: Record<string, unknown> = {}) =>
		key.replace(/\{(\w+)\}/g, (_, name) => String(values[name])),
}));

const pdf = (name = 'My article.pdf') => {
	const blob = new NodeBlob(['%PDF-1.7']);
	return { name, size: blob.size, arrayBuffer: () => blob.arrayBuffer() } as File;
};

const read = async () => {
	const zip = new JSZip();
	zip.file(
		'document.json',
		JSON.stringify({
			pages: [
				{
					page_idx: 0,
					blocks: [
						{ type: 'doc_title', content: 'On x' },
						{ type: 'paragraph_title', content: '1 Start', level: 2 },
						{ type: 'text', content: 'Text.' },
						{
							type: 'image',
							figure: 'figures/p1-1.png',
							width: 0.3,
							captions: [{ content: 'Figure 1: A.' }],
						},
					],
				},
			],
		}),
	);
	zip.file('figures/p1-1.png', new Uint8Array([1, 2, 3]));
	zip.file('figures/../../evil.png', 'x');
	return zip.generateAsync({ type: 'arraybuffer' });
};

describe('importing a PDF', () => {
	let states: (PdfImportState | Error)[];
	let start: jest.SpyInstance;
	let stop: jest.SpyInstance;

	beforeEach(() => {
		jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
		states = [];
		start = jest
			.spyOn(accountSyncService, 'startPdfImport')
			.mockResolvedValue('job-1');
		stop = jest
			.spyOn(accountSyncService, 'stopPdfImport')
			.mockResolvedValue(undefined);
		jest
			.spyOn(accountSyncService, 'pdfImportState')
			.mockImplementation(async () => {
				const next = states.length > 1 ? states.shift() : states[0];
				if (next instanceof Error) throw next;
				return next as PdfImportState;
			});
		jest
			.spyOn(accountSyncService, 'pdfImportResult')
			.mockImplementation(() => read());
	});
	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	const finish = async <T>(running: Promise<T>): Promise<T> => {
		let ended = false;
		const settled = running.finally(() => {
			ended = true;
		});
		settled.catch(() => {});
		while (!ended) {
			await new Promise((resolve) => setImmediate(resolve));
			jest.advanceTimersByTime(2000);
		}
		return settled;
	};

	it('makes a project with the LaTeX, the figures and the PDF', async () => {
		states = [
			{ state: 'waiting', ahead: 2 },
			new AccountServerError('unreachable'),
			{ state: 'running', pages: 3, progress: 0.4 },
			{ state: 'done' },
		];
		const seen: unknown[] = [];
		const made = await finish(
			pdfImportService.projectFrom('u', pdf(), {
				last: 3,
				onProgress: (progress) => seen.push(progress),
			}),
		);
		expect(start.mock.calls[0][2]).toEqual({ first: 1, last: 3 });
		expect(seen).toEqual([
			{ stage: 'sending' },
			{ stage: 'waiting', ahead: 2 },
			{ stage: 'reading', pages: 3, done: 0.4 },
			{ stage: 'writing', done: 1 },
		]);
		expect(made.name).toBe('On x');
		expect(made.mainFile).toBe('/main.tex');
		expect(made.files.map((node) => node.path)).toEqual([
			'/My article.pdf',
			'/figures',
			'/figures/p1-1.png',
			'/main.tex',
		]);
		const latex = new TextDecoder().decode(
			made.files[3].content as ArrayBuffer,
		);
		expect(latex).toContain(
			'% Made by Feuillet from My article.pdf, read by MinerU.',
		);
		expect(latex).toContain('{figures/p1-1.png}');
		expect(stop).toHaveBeenCalledWith('u', 'job-1');
	});

	it.each([
		[{ error: 'too_long', total: 90, most: 40 }, /90 pages, and 40 at most/],
		[{ error: 'protected' }, /password/],
		[{ error: 'failed' }, /could not be read/],
	])('says why it failed: %p', async (more, message) => {
		states = [{ state: 'failed', ...more }];
		await expect(
			finish(pdfImportService.projectFrom('u', pdf())),
		).rejects.toThrow(message);
		expect(stop).toHaveBeenCalled();
	});

	it('says why the server refused it', async () => {
		start.mockRejectedValue(new AccountServerError('busy', 503));
		await expect(
			finish(pdfImportService.projectFrom('u', pdf())),
		).rejects.toThrow(/Too many PDFs/);
		await expect(
			pdfImportService.projectFrom('u', pdf('text.docx')),
		).rejects.toThrow('Choose a PDF.');
	});

	it('stops the server when it is left', async () => {
		states = [{ state: 'running', pages: 3 }];
		const controller = new AbortController();
		const running = pdfImportService.projectFrom('u', pdf(), {
			signal: controller.signal,
			onProgress: ({ stage }) => stage === 'reading' && controller.abort(),
		});
		await expect(finish(running)).rejects.toThrow();
		expect(stop).toHaveBeenCalledWith('u', 'job-1');
	});
});
