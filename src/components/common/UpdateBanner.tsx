// src/components/common/UpdateBanner.tsx
// A newer Feuillet was published (AppUpdateService): reloading uses it,
// after the open documents are saved.
import type React from 'react';
import { useState, useSyncExternalStore } from 'react';

import { t } from '@/i18n';
import { appUpdateService } from '../../services/AppUpdateService';
import { saveOpenDocuments } from '../../utils/autoCompile';
import { CloseIcon, RefreshIcon } from './Icons';

const UpdateBanner: React.FC = () => {
	const newer = useSyncExternalStore(
		appUpdateService.subscribe,
		appUpdateService.newerBuild,
	);
	const [dismissed, setDismissed] = useState<string | null>(null);
	const [reloading, setReloading] = useState(false);

	if (!newer || dismissed === newer) return null;

	const reload = async () => {
		setReloading(true);
		await saveOpenDocuments();
		window.location.reload();
	};

	return (
		<div
			className='ui-message'
			data-role='banner'
			data-tone='info'
			data-banner='update'
		>
			<div className='ui-actions'>
				<button
					className='button icon-only'
					data-role='banner-dismiss'
					data-variant='ghost'
					type='button'
					onClick={() => setDismissed(newer)}
					title={t('Later')}
					aria-label={t('Later')}
				>
					<CloseIcon />
				</button>
				<span className='ui-icon'>
					<RefreshIcon />
				</span>
				<div className='ui-stack' data-gap='xs'>
					<strong>{t('A new version of Feuillet is available')}</strong>
					<div className='ui-note'>
						{t(
							'This tab still runs the previous one. Reloading saves the open documents, then opens the new version.',
						)}
					</div>
				</div>
				<button
					type='button'
					className='button primary'
					onClick={reload}
					disabled={reloading}
				>
					{t('Reload')}
				</button>
			</div>
		</div>
	);
};

export default UpdateBanner;
