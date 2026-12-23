// src/services/PdfImportService.ts
// A project from a PDF: MinerU, on Feuillet's server (server/pdfimport),
// reads its text, formulas, tables and figures, which are then written in
// LaTeX (utils/pdfToLatex.ts). The PDF stays beside it, to proofread: what
// is read is never sure.
import JSZip from 'jszip';
import { nanoid } from 'nanoid';

import { t } from '@/i18n';
import type { FileNode } from '../types/files';
import { latexPathFor } from '../utils/markdownConversion';
import { type PdfDocument, pdfToLatex } from '../utils/pdfToLatex';
import { AccountServerError, accountSyncService } from './AccountSyncService';
import { fileNode, type MarkdownProject } from './MarkdownImportService';

export class PdfImportError extends Error {}

export const PDF_IMPORT_ACCEPT = '.pdf,application/pdf';
const PDF_FILE = /\.pdf$/i;
export const PDF_IMPORT_MAX_MB = 50;
const POLL_MS = 2000;
// A connection lost for a while does not stop the server.
const MAX_LOST_POLLS = 30;
const FIGURE = /^figures\/[\w-]+\.png$/;

export interface PdfImportProgress {
	stage: 'sending' | 'waiting' | 'reading' | 'writing';
	/** PDFs before this one. */
	ahead?: number;
	pages?: number;
	/** From 0 to 1. */
	done?: number;
}

export interface PdfProject extends MarkdownProject {
	/** Formulas left as text. */
	unreadFormulas: number;
}

export interface PdfImportOptions {
	/** From 1; the whole PDF without them. */
	first?: number;
	last?: number;
	signal?: AbortSignal;
	onProgress?: (progress: PdfImportProgress) => void;
}

const reasonFor = (
	code: string,
	{ total, most }: { total?: number; most?: number } = {},
): string => {
	switch (code) {
		case 'too_big':
			return t('This PDF is too big: {size} MB at most.', {
				size: PDF_IMPORT_MAX_MB,
			});
		case 'not_a_pdf':
		case 'unreadable':
			return t('This file could not be read as a PDF.');
		case 'protected':
			return t('This PDF is protected by a password: remove it first.');
		case 'too_long':
			return t(
				'This PDF has {total} pages, and {most} at most are read at once: choose which.',
				{ total: total ?? 0, most: most ?? 0 },
			);
		case 'no_such_pages':
		case 'invalid_pages':
			return total
				? t('These pages are not in the PDF, which has {total}.', { total })
				: t('These pages are not in the PDF.');
		case 'busy':
			return t('Too many PDFs are waiting: try again in a few minutes.');
		case 'too_many_pdfs':
			return t('You have imported many PDFs today: try again tomorrow.');
		case 'already_sending':
			return t('Another PDF of yours is being sent.');
		case 'too_slow':
			return t('This PDF takes too long to read: choose fewer pages.');
		case 'not_found':
			return t('The server started again meanwhile: import the PDF again.');
		case 'signed_out':
		case 'invalid_token':
			return t('Sign in to your account to import a PDF.');
		case 'unreachable':
			return t('The server could not be reached.');
		default:
			return t('The PDF could not be read.');
	}
};

const pause = (signal?: AbortSignal) =>
	new Promise<void>((resolve) => {
		const timer = setTimeout(done, POLL_MS);
		function done() {
			clearTimeout(timer);
			signal?.removeEventListener('abort', done);
			resolve();
		}
		signal?.addEventListener('abort', done);
	});

class PdfImportService {
	/** The files of a new project made from `file`. */
	async projectFrom(
		userId: string,
		file: File,
		{ first = 1, last = 0, signal, onProgress }: PdfImportOptions = {},
	): Promise<PdfProject> {
		if (!PDF_FILE.test(file.name)) {
			throw new PdfImportError(t('Choose a PDF.'));
		}
		if (file.size > PDF_IMPORT_MAX_MB * 1024 * 1024) {
			throw new PdfImportError(reasonFor('too_big'));
		}
		const content = await file.arrayBuffer();
		let id: string | undefined;
		try {
			onProgress?.({ stage: 'sending' });
			id = await accountSyncService.startPdfImport(
				userId,
				new Blob([content], { type: 'application/pdf' }),
				{ first, last },
				signal,
			);
			await this.wait(userId, id, signal, onProgress);
			onProgress?.({ stage: 'writing', done: 1 });
			const archive = await accountSyncService.pdfImportResult(
				userId,
				id,
				signal,
			);
			return await this.projectOf(file.name, content, archive);
		} catch (error) {
			signal?.throwIfAborted();
			if (error instanceof AccountServerError) {
				throw new PdfImportError(reasonFor(error.code));
			}
			if (error instanceof PdfImportError) throw error;
			throw new PdfImportError(reasonFor('failed'));
		} finally {
			// Read, failed or left: the server erases it.
			if (id) void accountSyncService.stopPdfImport(userId, id).catch(() => {});
		}
	}

	private async wait(
		userId: string,
		id: string,
		signal?: AbortSignal,
		onProgress?: (progress: PdfImportProgress) => void,
	): Promise<void> {
		let lost = 0;
		for (;;) {
			signal?.throwIfAborted();
			const state = await accountSyncService
				.pdfImportState(userId, id)
				.catch((error: unknown) => {
					const passing =
						error instanceof AccountServerError &&
						(error.code === 'unreachable' || (error.status ?? 0) >= 500);
					if (!passing || ++lost > MAX_LOST_POLLS) throw error;
					return null;
				});
			if (state) {
				lost = 0;
				if (state.state === 'done') return;
				if (state.state === 'failed') {
					throw new PdfImportError(reasonFor(state.error ?? 'failed', state));
				}
				onProgress?.(
					state.state === 'running'
						? {
								stage: 'reading',
								pages: state.pages,
								done: state.progress ?? 0,
							}
						: { stage: 'waiting', ahead: state.ahead },
				);
			}
			await pause(signal);
		}
	}

	private async projectOf(
		pdfName: string,
		pdf: ArrayBuffer,
		archive: ArrayBuffer,
	): Promise<PdfProject> {
		const zip = await JSZip.loadAsync(archive);
		const json = await zip.file('document.json')?.async('string');
		if (!json) throw new PdfImportError(reasonFor('failed'));
		const { latex, title, unreadFormulas } = pdfToLatex(
			JSON.parse(json) as PdfDocument,
			{
				notes: [
					t('Made by Feuillet from {name}, read by MinerU.', {
						name: pdfName.replace(/\s+/g, ' '),
					}),
					t(
						'Proofread it beside the PDF, the formulas first: one read wrong gives no error.',
					),
				],
				pageNote: (page) => t('---- Page {page} of the PDF ----', { page }),
			},
		);
		if (!latex.includes('\\begin{document}\n')) {
			throw new PdfImportError(reasonFor('failed'));
		}
		const sourcePath = `/${pdfName.replace(/[\\/]/g, '-')}`;
		const nodes: FileNode[] = [fileNode(sourcePath, pdf)];
		const figures = Object.keys(zip.files).filter((name) => FIGURE.test(name));
		if (figures.length > 0) {
			nodes.push({
				id: nanoid(),
				name: 'figures',
				path: '/figures',
				type: 'directory',
				lastModified: Date.now(),
			});
		}
		for (const name of figures) {
			const picture = await zip.file(name)?.async('arraybuffer');
			if (picture) nodes.push(fileNode(`/${name}`, picture));
		}
		const mainFile = latexPathFor(
			sourcePath,
			nodes.map((node) => node.path),
		);
		const bytes = new TextEncoder().encode(latex);
		nodes.push(fileNode(mainFile, bytes.buffer as ArrayBuffer));
		return {
			name: title ?? (pdfName.replace(PDF_FILE, '') || pdfName),
			files: nodes,
			mainFile,
			unreadFormulas,
		};
	}
}

export const pdfImportService = new PdfImportService();
