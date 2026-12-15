// src/settings/registerFileSyncSettings.ts
import { useEffect, useRef } from 'react';

import { t } from '@/i18n';
import { useSettings } from '../hooks/useSettings';

export function useRegisterFileSyncSettings() {
	const { registerSetting, getSetting } = useSettings();
	const registered = useRef(false);

	useEffect(() => {
		if (registered.current) return;
		registered.current = true;

		const initialEnable =
			(getSetting('file-sync-enable')?.value as boolean) ?? false;
		const initialAutoInterval =
			(getSetting('file-sync-auto-interval')?.value as number) ?? 10;

		registerSetting({
			id: 'file-sync-enable',
			category: t('Connectivity'),
			subcategory: t('File Synchronization'),
			type: 'checkbox',
			label: t('Enable file synchronization with peers'),
			defaultValue: initialEnable,
		});

		registerSetting({
			id: 'file-sync-auto-interval',
			category: t('Connectivity'),
			subcategory: t('File Synchronization'),
			type: 'number',
			label: t('Auto-sync interval (seconds)'),
			description: t('How often to check for file changes and sync'),
			defaultValue: initialAutoInterval,
			dependsOn: { id: 'file-sync-enable', value: true, nest: true },
			disabledReason: t('Requires: File synchronization'),
			min: 5,
			max: 300,
		});

		registerSetting({
			id: 'file-sync-notifications',
			category: t('Connectivity'),
			subcategory: t('File Synchronization'),
			type: 'select',
			label: t('Sync notifications'),
			description: t('Choose which file sync notifications to show'),
			defaultValue: 'all',
			options: [
				{ label: t('All notifications'), value: 'all' },
				{ label: t('Errors only'), value: 'errors' },
				{ label: t('Off'), value: 'off' },
			],
			dependsOn: { id: 'file-sync-enable', value: true, nest: true },
			disabledReason: t('Requires: File synchronization'),
		});
	}, [registerSetting, getSetting]);
}
