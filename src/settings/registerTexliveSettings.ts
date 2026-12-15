// src/settings/registerTexliveSettings.ts
// Where LaTeX projects compile with a full TeX Live: Feuillet's server, and
// the one this computer may run (TypesetterConfigContext reads both).
import { useEffect, useRef } from 'react';

import { t } from '@/i18n';
import { useSettings } from '../hooks/useSettings';
import {
	TEXLIVE_LOCAL_SERVER_SETTING,
	TEXLIVE_SERVER_SETTING,
} from '../utils/texliveTypesetter';

export function useRegisterTexliveSettings() {
	const { registerSetting, batchGetSettings } = useSettings();
	const registered = useRef(false);

	useEffect(() => {
		if (registered.current) return;
		registered.current = true;

		const batchedSettings = batchGetSettings([
			TEXLIVE_SERVER_SETTING,
			TEXLIVE_LOCAL_SERVER_SETTING,
		]);

		registerSetting({
			id: TEXLIVE_SERVER_SETTING,
			category: t('Compilation'),
			subcategory: t('LaTeX'),
			type: 'text',
			label: t('TeX Live compile server'),
			description: t(
				'WebSocket URL of the server that compiles LaTeX projects with a full TeX Live. Leave empty to compile in the browser only.',
			),
			defaultValue: (batchedSettings[TEXLIVE_SERVER_SETTING] as string) ?? '',
		});

		registerSetting({
			id: TEXLIVE_LOCAL_SERVER_SETTING,
			category: t('Compilation'),
			subcategory: t('LaTeX'),
			type: 'text',
			label: t('TeX Live server of this computer'),
			description: t(
				'Offline, or when the TeX Live compile server does not answer, LaTeX projects compile with this one, which feuillet-texlive.sh installs (Settings, Connectivity, Offline Mode). Empty: offline, in the browser.',
			),
			defaultValue:
				(batchedSettings[TEXLIVE_LOCAL_SERVER_SETTING] as string) ?? '',
			// TypesetterConfigContext reads it as it changes.
			liveUpdate: true,
		});
	}, [registerSetting, batchGetSettings]);
}
