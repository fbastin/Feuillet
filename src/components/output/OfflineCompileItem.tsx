// src/components/output/OfflineCompileItem.tsx
// In the TeX Live compile menu: whether the project compiles offline in
// this browser (offlineCompiler.ts), and what prepares it, once, online,
// with the person's consent, which it asks first, saying what it keeps:
// - Feuillet's own files, for it to open offline (OfflineInstallService);
// - unless the TeX Live server runs on this computer, BusyTeX, the compiler
//   that runs in the browser, with its packages, then a compile of the
//   project in it, which downloads into the project's cache what BusyTeX's
//   packages lack (babel's French…).
// All can be removed in Settings, Connectivity, Offline Mode.
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { t } from '@/i18n';
import { CheckIcon, DownloadIcon } from '../common/Icons';
import { BUSYTEX_BUNDLE_LABELS } from '../../extensions/texlyre-busytex/BusyTeXService';
import { useCollab } from '../../hooks/useCollab';
import { useFileTree } from '../../hooks/useFileTree';
import { useSettings } from '../../hooks/useSettings';
import { fileStoreService } from '../../services/FileStoreService';
import { latexService } from '../../services/LaTeXService';
import {
	canInstallOffline,
	offlineInstallService,
} from '../../services/OfflineInstallService';
import type { DocumentList } from '../../types/documents';
import { formatFileSize } from '../../utils/fileUtils';
import {
	compilesOnThisComputer,
	isPreparedOffline,
	markPreparedOffline,
	offlineBundle,
	offlineEngine,
} from '../../utils/offlineCompiler';

type State =
	| 'unknown'
	| 'missing'
	| 'consent'
	| 'installing'
	| 'downloading'
	| 'compiling'
	| 'ready'
	| 'failed';

/** What this browser still lacks to compile the project offline. */
interface Needs {
	/** Feuillet's files, in bytes; 0 when installed or not installable. */
	app: number;
	/** BusyTeX and its packages. */
	compiler: boolean;
	/** The test compile of the project. */
	project: boolean;
}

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
	const local = compilesOnThisComputer();
	const [state, setState] = useState<State>('unknown');
	const [needs, setNeeds] = useState<Needs | null>(null);
	const [percent, setPercent] = useState<number | null>(null);
	const [failure, setFailure] = useState('');
	// The consent's buttons in view, at the bottom of a long menu.
	const consentRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (state !== 'consent') return;
		// Once the menu took its new height, and scrolls if it must.
		const timer = setTimeout(
			() => consentRef.current?.scrollIntoView({ block: 'nearest' }),
			150,
		);
		return () => clearTimeout(timer);
	}, [state]);

	const assess = useCallback(async (): Promise<Needs> => {
		const status = await offlineInstallService.status();
		const app = status && !status.installed ? status.bytes : 0;
		if (local) return { app, compiler: false, project: false };
		const compiler = canInstallOffline()
			? !(await offlineInstallService.hasBusyTeX(bundle))
			: !(await latexService.isBusyTeXBundleCached(bundle));
		return { app, compiler, project: !isPreparedOffline(projectId) };
	}, [bundle, local, projectId]);

	useEffect(() => {
		let current = true;
		assess()
			.then((found) => {
				if (!current) return;
				setNeeds(found);
				setState(
					found.app || found.compiler || found.project ? 'missing' : 'ready',
				);
			})
			.catch(() => {
				if (current) setState('missing');
			});
		return () => {
			current = false;
		};
	}, [assess]);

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

	const fail = (message: string) => {
		setFailure(message);
		setState('failed');
	};

	const prepare = async () => {
		if (!projectId || !mainFile) return;
		const found = await assess();
		setPercent(null);

		if (found.app) {
			setState('installing');
			try {
				await offlineInstallService.install((done, total) =>
					setPercent(total ? Math.round((done / total) * 100) : null),
				);
			} catch {
				fail(t('Installing Feuillet in this browser did not finish.'));
				return;
			}
		}

		if (!local && /\.(?:tex|ltx)$/i.test(mainFile)) {
			const engine = await offlineEngine(doc?.projectMetadata, mainFile);
			if (found.compiler) {
				setState('downloading');
				setPercent(null);
				try {
					await latexService.initialize(engine);
					if (canInstallOffline()) {
						await offlineInstallService.keepBusyTeX(bundle);
					}
				} catch {
					fail(t('The download did not finish.'));
					return;
				}
			}

			setState('compiling');
			try {
				// With the engine it will have offline, whichever compiled last:
				// each needs its own packages.
				await latexService.setEngine(engine);
				const result = await latexService.compileLaTeX(
					mainFile,
					fileTree,
					'pdf',
				);
				if (result.status !== 0) {
					fail(
						t(
							'The compile in the browser failed: offline, this project may not compile. Compiling it in the browser shows why.',
						),
					);
					return;
				}
			} catch {
				fail(t('The compile in the browser failed.'));
				return;
			}
			markPreparedOffline(projectId);
		}

		setState('ready');
	};

	if (state === 'unknown' || !mainFile) return null;

	if (state === 'ready') {
		return (
			<div
				className='ui-menu-item'
				data-role='offline-compile'
				data-state='ready'
				title={
					local
						? t(
								'Offline, the project compiles with the TeX Live server of this computer.',
							)
						: t(
								'This browser has what it needs: offline, the project compiles in it, with the same engine.',
							)
				}
			>
				<CheckIcon />
				{local
					? t('Ready offline, with the TeX Live of this computer')
					: t('Ready to compile offline')}
			</div>
		);
	}

	if (state === 'consent' && needs) {
		const bundleLabel = t(BUSYTEX_BUNDLE_LABELS[bundle] ?? bundle);
		return (
			<div
				ref={consentRef}
				className='ui-stack'
				data-gap='sm'
				data-role='offline-compile-consent'
			>
				<strong>{t('Prepare offline compiling')}</strong>
				<div className='ui-note'>
					{t(
						'For this project to compile without a connection, this browser downloads and keeps:',
					)}
				</div>
				<ul className='ui-note'>
					{needs.app > 0 && (
						<li>
							{t(
								'Feuillet itself ({size}), for it to open without a connection;',
								{ size: formatFileSize(needs.app) },
							)}
						</li>
					)}
					{needs.compiler && (
						<li>
							{t(
								'BusyTeX, the LaTeX compiler that runs in the browser (about 45 MB), and {bundle};',
								{ bundle: bundleLabel },
							)}
						</li>
					)}
					{needs.project && (
						<li>
							{t(
								'the LaTeX packages this project needs besides, through a test compile in the browser.',
							)}
						</li>
					)}
				</ul>
				{local && (
					<div className='ui-note'>
						{t(
							'Offline, the project compiles with the TeX Live server of this computer: nothing else to download.',
						)}
					</div>
				)}
				<div className='ui-note'>
					{t('You can remove them in Settings, Connectivity, Offline Mode.')}
				</div>
				<div className='ui-toolbar' data-gap='sm'>
					<button
						type='button'
						className='button'
						data-size='sm'
						data-role='offline-compile-accept'
						onClick={prepare}
					>
						{t('Download and install')}
					</button>
					<button
						type='button'
						className='button'
						data-size='sm'
						data-variant='ghost'
						onClick={() => setState('missing')}
					>
						{t('Cancel')}
					</button>
				</div>
			</div>
		);
	}

	const busy =
		state === 'installing' || state === 'downloading' || state === 'compiling';
	const label =
		state === 'installing'
			? percent === null
				? t('Installing Feuillet...')
				: t('Installing Feuillet: {percent} %', { percent })
			: state === 'downloading'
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
			onClick={() => {
				if (!busy) setState('consent');
			}}
			title={
				state === 'failed'
					? failure
					: t(
							'Asks first: says what this browser would download and keep for the project to compile offline.',
						)
			}
		>
			{busy ? <div className='loading-spinner' /> : <DownloadIcon />}
			{label}
		</div>
	);
};

export default OfflineCompileItem;
