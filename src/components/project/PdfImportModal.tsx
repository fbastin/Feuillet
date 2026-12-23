// src/components/project/PdfImportModal.tsx
// « From a PDF »: the PDF, the pages to read, what the reading cannot do,
// and how far it is, for it takes minutes (services/PdfImportService.ts).
import type React from 'react';
import { useEffect, useRef, useState } from 'react';

import { t } from '@/i18n';
import {
	PDF_IMPORT_ACCEPT,
	type PdfImportProgress,
	type PdfProject,
	pdfImportService,
} from '../../services/PdfImportService';
import { FileTextIcon } from '../common/Icons';
import Modal from '../common/Modal';

interface PdfImportModalProps {
	isOpen: boolean;
	userId: string;
	onClose: () => void;
	/** Makes the project of what was read, and opens it. */
	onImported: (made: PdfProject) => Promise<void>;
}

const pageNumber = (value: string): number | undefined => {
	const number = Number.parseInt(value, 10);
	return Number.isInteger(number) && number > 0 ? number : undefined;
};

const progressText = (progress: PdfImportProgress): string => {
	switch (progress.stage) {
		case 'sending':
			return t('Sending the PDF...');
		case 'waiting':
			return t('Waiting: {count} PDFs to read before yours.', {
				count: progress.ahead ?? 1,
			});
		case 'reading':
			return progress.pages
				? t('Reading {count} pages...', { count: progress.pages })
				: t('Opening the PDF...');
		case 'writing':
			return t('Writing the LaTeX...');
	}
};

const PdfImportModal: React.FC<PdfImportModalProps> = ({
	isOpen,
	userId,
	onClose,
	onImported,
}) => {
	const [file, setFile] = useState<File | null>(null);
	const [first, setFirst] = useState('');
	const [last, setLast] = useState('');
	const [progress, setProgress] = useState<PdfImportProgress | null>(null);
	const [error, setError] = useState<string | null>(null);
	const running = useRef<AbortController | null>(null);

	// Leaving stops the server's work.
	useEffect(() => () => running.current?.abort(), []);

	const handleClose = () => {
		running.current?.abort();
		running.current = null;
		setFile(null);
		setProgress(null);
		setError(null);
		onClose();
	};

	const handleImport = async (event: React.FormEvent) => {
		event.preventDefault();
		if (!file || running.current) return;
		const controller = new AbortController();
		running.current = controller;
		setError(null);
		setProgress({ stage: 'sending' });
		try {
			const made = await pdfImportService.projectFrom(userId, file, {
				first: pageNumber(first),
				last: pageNumber(last),
				signal: controller.signal,
				onProgress: (now) => {
					if (!controller.signal.aborted) setProgress(now);
				},
			});
			if (controller.signal.aborted) return;
			await onImported(made);
		} catch (error) {
			if (controller.signal.aborted) return;
			setError(
				error instanceof Error
					? error.message
					: t('The PDF could not be read.'),
			);
		} finally {
			if (running.current === controller) {
				running.current = null;
				setProgress(null);
			}
		}
	};

	return (
		<Modal
			isOpen={isOpen}
			onClose={handleClose}
			title={t('From a PDF')}
			help='importPdf'
			icon={FileTextIcon}
			size='medium'
			closeOnClickOutside={!progress}
		>
			<form
				className='ui-stack'
				data-gap='md'
				data-role='pdf-import'
				onSubmit={(event) => void handleImport(event)}
			>
				{error && (
					<div className='ui-message' data-tone='error' role='alert'>
						{error}
					</div>
				)}
				<p>
					{t(
						"MinerU, on Feuillet's server, reads the text, formulas, tables and figures of the PDF, which become a LaTeX project. The PDF goes to no other service, and the server erases it once read.",
					)}
				</p>
				<div className='ui-field'>
					<label htmlFor='pdf-import-file'>{t('PDF')}</label>
					<input
						id='pdf-import-file'
						type='file'
						accept={PDF_IMPORT_ACCEPT}
						disabled={Boolean(progress)}
						onChange={(event) => {
							setFile(event.target.files?.[0] ?? null);
							setError(null);
						}}
					/>
				</div>
				<div className='ui-field'>
					<label htmlFor='pdf-import-first'>
						{t('Pages (all of them if left empty)')}
					</label>
					<div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
						<input
							id='pdf-import-first'
							type='number'
							min={1}
							value={first}
							placeholder={t('First')}
							disabled={Boolean(progress)}
							onChange={(event) => setFirst(event.target.value)}
							style={{ margin: 0 }}
						/>
						<span>–</span>
						<input
							type='number'
							min={1}
							value={last}
							placeholder={t('Last')}
							aria-label={t('Last page')}
							disabled={Boolean(progress)}
							onChange={(event) => setLast(event.target.value)}
							style={{ margin: 0 }}
						/>
					</div>
				</div>
				<div className='ui-message' data-tone='warning' data-role='pdf-limits'>
					<strong>{t('To proofread beside the PDF')}</strong>
					<ul style={{ margin: '0.5rem 0 0', paddingInlineStart: '1.25rem' }}>
						<li>
							{t(
								'A formula may be read wrong without any error: check them all.',
							)}
						</li>
						<li>
							{t(
								"The layout is not kept, nor the author's own commands, theorem environments and .bib file, which a PDF does not hold.",
							)}
						</li>
						<li>
							{t(
								'Figures become images. Scanned pages are less sure, handwriting even less.',
							)}
						</li>
					</ul>
				</div>
				{progress && (
					<div role='status' data-role='pdf-import-progress'>
						<p>{progressText(progress)}</p>
						<progress
							{...(progress.stage === 'reading' || progress.stage === 'writing'
								? { value: progress.done ?? 0, max: 1 }
								: {})}
						/>
						<p className='ui-meta'>
							{t(
								'About 15 to 35 seconds a page. Leave this window open: closing it stops the import.',
							)}
						</p>
					</div>
				)}
				<div className='ui-actions' data-variant='modal' data-align='end'>
					<button
						type='button'
						className='button secondary'
						onClick={handleClose}
					>
						{t('Cancel')}
					</button>
					<button
						type='submit'
						className='button primary'
						// Pico gives a form's submit button the whole width.
						style={{ width: 'auto' }}
						disabled={!file || Boolean(progress)}
					>
						{progress ? t('Importing...') : t('Import')}
					</button>
				</div>
			</form>
		</Modal>
	);
};

export default PdfImportModal;
