// src/components/settings/OfflineInstallPanel.tsx
// What this browser keeps for working offline, each part installed only
// with the person's consent, and removable here:
// - Feuillet's own files, for it to open offline (OfflineInstallService);
// - BusyTeX, the LaTeX compiler that runs in the browser, and its packages;
// - none of these for compiling when the TeX Live server runs on this
//   computer, with the TeX Live installed on it.
// The projects stay in the browser in any case.
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';

import { t } from '@/i18n';
import { BUSYTEX_BUNDLE_LABELS } from '../../extensions/texlyre-busytex/BusyTeXService';
import { useSettings } from '../../hooks/useSettings';
import {
	canInstallOffline,
	type OfflineInstallStatus,
	offlineInstallService,
} from '../../services/OfflineInstallService';
import { formatFileSize } from '../../utils/fileUtils';
import { compilesOnThisComputer } from '../../utils/offlineCompiler';
import { TEXLIVE_SERVER_SETTING } from '../../utils/texliveTypesetter';

type Busy = 'install' | 'uninstall' | 'compiler' | null;

const OfflineInstallPanel: React.FC = () => {
	const { getSetting } = useSettings();
	const server = String(getSetting(TEXLIVE_SERVER_SETTING)?.value ?? '');
	const local = compilesOnThisComputer();
	const [status, setStatus] = useState<OfflineInstallStatus | null>(null);
	const [bundles, setBundles] = useState<string[]>([]);
	const [usage, setUsage] = useState<number | null>(null);
	const [busy, setBusy] = useState<Busy>(null);
	const [percent, setPercent] = useState<number | null>(null);
	const [problem, setProblem] = useState('');
	const [removed, setRemoved] = useState(false);

	const refresh = useCallback(async () => {
		setStatus(await offlineInstallService.status());
		setBundles(await offlineInstallService.busyTeXBundles());
		const estimate = await navigator.storage?.estimate?.().catch(() => null);
		setUsage(estimate?.usage ?? null);
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	const run = async (kind: Busy, work: () => Promise<void>, fails: string) => {
		setBusy(kind);
		setPercent(null);
		setProblem('');
		try {
			await work();
			if (kind !== 'install') setRemoved(true);
		} catch {
			setProblem(fails);
		}
		setBusy(null);
		await refresh();
	};

	const install = () =>
		run(
			'install',
			() =>
				offlineInstallService.install((done, total) =>
					setPercent(total ? Math.round((done / total) * 100) : null),
				),
			t('Installing Feuillet in this browser did not finish.'),
		);

	const uninstall = () =>
		run(
			'uninstall',
			() => offlineInstallService.uninstall(),
			t('Uninstalling did not finish: try again.'),
		);

	const removeCompiler = () =>
		run(
			'compiler',
			() => offlineInstallService.removeBusyTeX(),
			t('Removing the compiler did not finish: try again.'),
		);

	return (
		<div className='ui-field' data-role='offline-install'>
			<strong>{t('Working offline in this browser')}</strong>
			<div className='ui-meta'>
				{t(
					'Your projects are kept in this browser in any case. What follows is downloaded only once you ask for it, and can be removed here.',
				)}
			</div>

			<div className='ui-stack' data-gap='md' data-role='offline-install-parts'>
				<div className='ui-stack' data-gap='xs' data-part='app'>
					<strong>Feuillet</strong>
					{!canInstallOffline() ? (
						<div className='ui-meta'>
							{t(
								'This browser cannot install Feuillet for offline work here (it takes the site in HTTPS, and a browser that allows it).',
							)}
						</div>
					) : status?.installed ? (
						<>
							<div className='ui-meta' data-state='installed'>
								{t(
									'Installed: Feuillet opens without a connection in this browser, which updates it with each new version.',
								)}
							</div>
							<div className='ui-toolbar' data-gap='sm'>
								<button
									type='button'
									className='button secondary'
									data-action='offline-uninstall'
									onClick={uninstall}
									disabled={busy !== null}
								>
									{busy === 'uninstall' ? t('Uninstalling...') : t('Uninstall')}
								</button>
							</div>
						</>
					) : (
						<>
							<div className='ui-meta' data-state='missing'>
								{t(
									'Not installed: without a connection, Feuillet does not open in this browser. Installing downloads its files ({size}) and keeps them; the browser may ask you to allow storing them persistently, so that it does not clear them when space runs short.',
									{ size: formatFileSize(status?.bytes) },
								)}
							</div>
							<div className='ui-toolbar' data-gap='sm'>
								<button
									type='button'
									className='button'
									data-action='offline-install'
									onClick={install}
									disabled={busy !== null || !status}
								>
									{busy === 'install'
										? percent === null
											? t('Installing Feuillet...')
											: t('Installing Feuillet: {percent} %', { percent })
										: t('Install ({size})', {
												size: formatFileSize(status?.bytes),
											})}
								</button>
							</div>
						</>
					)}
				</div>

				<div className='ui-stack' data-gap='xs' data-part='compiler'>
					<strong>{t('LaTeX compiler of the browser (BusyTeX)')}</strong>
					{bundles.length > 0 ? (
						<>
							<div className='ui-meta' data-state='installed'>
								{t(
									'Downloaded: {bundles}. Offline, the projects that compile on TeX Live compile with it.',
									{
										bundles: bundles
											.map((bundle) =>
												t(BUSYTEX_BUNDLE_LABELS[bundle] ?? bundle),
											)
											.join(', '),
									},
								)}
							</div>
							<div className='ui-toolbar' data-gap='sm'>
								<button
									type='button'
									className='button secondary'
									data-action='offline-remove-compiler'
									onClick={removeCompiler}
									disabled={busy !== null}
								>
									{busy === 'compiler' ? t('Removing...') : t('Remove')}
								</button>
							</div>
						</>
					) : (
						<div className='ui-meta' data-state='missing'>
							{t(
								'Not downloaded. "{action}", in the compile menu of a project that compiles on TeX Live, downloads it after asking you.',
								{ action: t('Prepare offline compiling') },
							)}
						</div>
					)}
				</div>

				<div className='ui-stack' data-gap='xs' data-part='local-texlive'>
					<strong>{t('TeX Live of this computer')}</strong>
					<div className='ui-meta' data-state={local ? 'installed' : 'missing'}>
						{local
							? t(
									'Offline, the projects that compile on TeX Live compile with the TeX Live server of this computer ({server}): the compiler of the browser is not needed for them.',
									{ server },
								)
							: t(
									'If TeX Live is installed on this computer, Feuillet can compile with it, online and offline, rather than download the compiler of the browser: start Feuillet\'s compile server on this computer, and give its address as "TeX Live compile server" (Compilation, LaTeX). The documentation explains it: "Compiling with your own TeX Live".',
								)}
					</div>
				</div>
			</div>

			{problem && (
				<div className='ui-message' data-tone='warning' role='status'>
					{problem}
				</div>
			)}
			{usage !== null && (
				<div className='ui-meta' data-role='offline-usage'>
					{t(
						'Space used by Feuillet in this browser, projects included: {size}',
						{
							size: formatFileSize(usage),
						},
					)}
					{removed &&
						` ${t('The browser frees the space of what was removed at once, or the next time Feuillet opens.')}`}
				</div>
			)}
		</div>
	);
};

export default OfflineInstallPanel;
