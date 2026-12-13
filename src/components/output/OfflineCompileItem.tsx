// src/components/output/OfflineCompileItem.tsx
// In the TeX Live compile menu: whether this browser can compile the
// project offline, in the browser (offlineCompiler.ts), and what prepares
// it, once, while online: the download of BusyTeX and its LaTeX packages,
// then a compile of the project in the browser, which downloads into the
// project's cache what the bundle lacks (babel's French…).
import type React from 'react';
import { useEffect, useState } from 'react';

import { t } from '@/i18n';
import { CheckIcon, DownloadIcon } from '../common/Icons';
import { BUSYTEX_BUNDLE_LABELS } from '../../extensions/texlyre-busytex/BusyTeXService';
import { useCollab } from '../../hooks/useCollab';
import { useFileTree } from '../../hooks/useFileTree';
import { useSettings } from '../../hooks/useSettings';
import { fileStoreService } from '../../services/FileStoreService';
import { latexService } from '../../services/LaTeXService';
import type { DocumentList } from '../../types/documents';
import {
	isPreparedOffline,
	markPreparedOffline,
	offlineBundle,
	offlineEngine,
} from '../../utils/offlineCompiler';

type State =
	| 'unknown'
	| 'missing'
	| 'downloading'
	| 'compiling'
	| 'ready'
	| 'failed';

interface OfflineCompileItemProps {
	/** The project's main document, which the browser compiles once. */
	mainFile?: string;
}

const OfflineCompileItem: React.FC<OfflineCompileItemProps> = ({
	mainFile,
}) => {
	const { data: doc } = useCollab<DocumentList>();
	const { fileTree } = useFileTree();
	const { getSetting } = useSettings();
	const bundle = offlineBundle(getSetting('latex-busytex-bundles')?.value);
	const projectId = fileStoreService.getCurrentProjectId() || undefined;
	const [state, setState] = useState<State>('unknown');
	const [percent, setPercent] = useState<number | null>(null);
	const [failure, setFailure] = useState('');

	useEffect(() => {
		let current = true;
		latexService
			.isBusyTeXBundleCached(bundle)
			.then((cached) => {
				if (!current) return;
				setState(cached && isPreparedOffline(projectId) ? 'ready' : 'missing');
			})
			.catch(() => {
				if (current) setState('missing');
			});
		return () => {
			current = false;
		};
	}, [bundle, projectId]);

	useEffect(() => {
		if (state !== 'downloading') return;
		const progress = (event: Event) => {
			const value = (event as CustomEvent<{ percent?: number }>).detail
				?.percent;
			if (typeof value === 'number') setPercent(Math.round(value));
		};
		document.addEventListener('busytex-download-progress', progress);
		return () =>
			document.removeEventListener('busytex-download-progress', progress);
	}, [state]);

	const prepare = async () => {
		if (state === 'downloading' || state === 'compiling' || state === 'ready') {
			return;
		}
		if (!projectId || !mainFile || !/\.(?:tex|ltx)$/i.test(mainFile)) return;
		setState('downloading');
		setPercent(null);
		try {
			await latexService.initialize(
				await offlineEngine(doc?.projectMetadata, mainFile),
			);
		} catch {
			setFailure(t('The download did not finish.'));
			setState('failed');
			return;
		}
		setState('compiling');
		try {
			const result = await latexService.compileLaTeX(mainFile, fileTree, 'pdf');
			if (result.status !== 0) {
				setFailure(
					t(
						'The compile in the browser failed: offline, this project may not compile. Compiling it in the browser shows why.',
					),
				);
				setState('failed');
				return;
			}
		} catch {
			setFailure(t('The compile in the browser failed.'));
			setState('failed');
			return;
		}
		markPreparedOffline(projectId);
		setState('ready');
	};

	if (state === 'unknown' || !mainFile) return null;

	if (state === 'ready') {
		return (
			<div
				className='ui-menu-item'
				data-role='offline-compile'
				data-state='ready'
				title={t(
					'This browser has what it needs: offline, the project compiles in it, with the same engine.',
				)}
			>
				<CheckIcon />
				{t('Ready to compile offline')}
			</div>
		);
	}

	const busy = state === 'downloading' || state === 'compiling';
	const label =
		state === 'downloading'
			? percent === null
				? t('Downloading for offline compiling...')
				: t('Downloading for offline compiling: {percent} %', { percent })
			: state === 'compiling'
				? t('Compiling once in the browser...')
				: state === 'failed'
					? t('The preparation did not finish: try again')
					: t('Prepare offline compiling');

	return (
		<div
			className='ui-menu-item'
			data-role='offline-compile'
			data-state={state}
			aria-disabled={busy}
			onClick={prepare}
			title={
				state === 'failed'
					? failure
					: t(
							'Downloads, once, the compiler that runs in the browser and {bundle}, then compiles the project in it, which downloads the packages it needs: offline, the project then compiles in this browser, with the same engine.',
							{ bundle: t(BUSYTEX_BUNDLE_LABELS[bundle] ?? bundle) },
						)
			}
		>
			{busy ? <div className='loading-spinner' /> : <DownloadIcon />}
			{label}
		</div>
	);
};

export default OfflineCompileItem;
