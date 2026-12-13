/*
 * TeXlyre - A local-first LaTeX & Typst collaborative web editor
 * Copyright (C) 2026 TeXlyre
 * Maintainer: Fares Abawi <fares@abawi.me> (https://abawi.me)
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published
 * by the Free Software Foundation, either version 3 of the License, or
 * any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */
// src/main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { openDB } from 'idb';

import { createNamedLogger } from '@/logging';
import './i18n';
import App from './App';
import { accountPreferencesService } from './services/AccountPreferencesService';
import { appUpdateService } from './services/AppUpdateService';
import { authService } from './services/AuthService';
import { moveEnginesToBusyTeX } from './utils/browserEngineMigration';
import { isMobileUserAgent } from './utils/browserUtils';
import { markServiceWorkerRegistered } from './utils/serviceWorkerState';
import { FORCED_DEFAULTS_KEY } from './utils/userDataUtils';
import { applyStoredViewport } from './utils/viewportUtils';

const moduleLog = createNamedLogger('main');

const BASE_PATH = __BASE_PATH__;

const isMobileDevice = (): boolean => {
	return isMobileUserAgent() || window.innerWidth <= 768;
};

// The Guest account cleanup runs every hour when app is active
const setupGuestCleanup = () => {
	let cleanupInterval: NodeJS.Timeout;

	const runCleanup = async () => {
		try {
			const { authService } = await import('./services/AuthService');
			await authService.cleanupExpiredGuests();
		} catch (error) {
			moduleLog.warn('Guest cleanup failed:', error);
		}
	};

	const startCleanup = () => {
		cleanupInterval = setInterval(runCleanup, 60 * 60 * 1000); // Every hour
	};

	const stopCleanup = () => {
		if (cleanupInterval) {
			clearInterval(cleanupInterval);
		}
	};
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') {
			runCleanup();
		}
	});
	startCleanup();
	runCleanup();
	return stopCleanup;
};

async function clearExistingServiceWorkers() {
	if ('serviceWorker' in navigator) {
		const registrations = await navigator.serviceWorker.getRegistrations();
		moduleLog.info('Found existing service workers:', registrations.length);
		for (const registration of registrations) {
			moduleLog.info(
				'Unregistering existing service worker:',
				registration.scope,
			);
			await registration.unregister();
		}
	}
}

// Register the service worker (public/sw.js), in HTTPS mode: it keeps
// nothing until the person installs Feuillet for offline work, and tells the
// tabs when a newer version is published (AppUpdateService).
const isHttpsMode =
	window.location.protocol === 'https:' &&
	window.location.hostname !== 'localhost';

const enableServiceWorkerForHttps = true; // Set to false to disable SW in HTTPS mode
// Over HTTP, for trying it on this computer only: localStorage
// 'feuillet-sw-http' set to 'on' (http://localhost is a secure context).
const enableServiceWorkerForHttp =
	localStorage.getItem('feuillet-sw-http') === 'on';
const clearServiceWorkerOnLoad = false; // Set to true to clear existing SWs on load

if (
	'serviceWorker' in navigator &&
	((isHttpsMode && enableServiceWorkerForHttps) ||
		(!isHttpsMode && enableServiceWorkerForHttp))
) {
	(async () => {
		if (clearServiceWorkerOnLoad) {
			moduleLog.info('Clearing existing service workers...');
			await clearExistingServiceWorkers();
		} else {
			moduleLog.info('Skipping clearing existing service workers');
		}

		const swPath = `${BASE_PATH}/sw.js`;
		const scope = `${BASE_PATH}/`;

		moduleLog.info('Service Worker Registration ===');
		moduleLog.info('Service Worker Path:', swPath);
		moduleLog.info('Scope:', scope);
		moduleLog.info('Full Service Worker URL:', window.location.origin + swPath);

		try {
			moduleLog.info('Attempting service worker registration...');
			const registration = await navigator.serviceWorker.register(swPath, {
				scope,
			});
			moduleLog.info(
				'Service worker registered successfully:',
				registration.scope,
			);
			markServiceWorkerRegistered();
			appUpdateService.start(registration);
		} catch (error) {
			moduleLog.error('Service worker registration failed:', error);
		}
	})();
}

function applyUserDataVersion(
	store: 'settings' | 'properties',
	defaults: Record<string, unknown>,
	forced: string[],
	version: string,
): Record<string, unknown> {
	const overrides = Object.fromEntries(
		forced.filter((id) => id in defaults).map((id) => [id, defaults[id]]),
	);

	const globalKey = `texlyre-${store}`;
	const existingRaw = localStorage.getItem(globalKey);
	const existing = existingRaw ? JSON.parse(existingRaw) : {};
	if (existingRaw && existing._version === version) return overrides;

	localStorage.setItem(
		globalKey,
		JSON.stringify({ ...existing, ...defaults, _version: version }),
	);

	const suffix = `-${store}`;
	for (const key of Object.keys(localStorage)) {
		if (!key.startsWith('texlyre-user-') || !key.endsWith(suffix)) continue;
		try {
			const stored = JSON.parse(localStorage.getItem(key) ?? '{}');
			localStorage.setItem(
				key,
				JSON.stringify({
					...defaults,
					...stored,
					...overrides,
					_version: version,
				}),
			);
		} catch {
			localStorage.removeItem(key);
		}
	}

	moduleLog.info(
		`${store} updated from version ${existing._version || 'none'} to ${version}`,
	);

	return overrides;
}

async function initUserData(): Promise<void> {
	try {
		const isMobile = isMobileDevice();
		const userdataFile = isMobile ? 'userdata.mobile.json' : 'userdata.json';

		const response = await fetch(`${BASE_PATH}/${userdataFile}`);
		const userData = await response.json();
		const version = userData.version || '1.0.0';

		const settings = applyUserDataVersion(
			'settings',
			userData.settings ?? {},
			userData.forceUpdate?.settings ?? [],
			version,
		);
		const properties = applyUserDataVersion(
			'properties',
			userData.properties ?? {},
			userData.forceUpdate?.properties ?? [],
			version,
		);

		localStorage.setItem(
			FORCED_DEFAULTS_KEY,
			JSON.stringify({ version, settings, properties }),
		);
	} catch (error) {
		moduleLog.warn('Failed to load default user data:', error);
	}
	// Once: from SwiftLaTeX (TeX Live 2020, files from TeXlyre's server) to
	// BusyTeX (TeX Live 2026, files from this site).
	try {
		const moved = moveEnginesToBusyTeX(localStorage);
		if (moved) moduleLog.info(`Browser compiler moved to BusyTeX (${moved})`);
	} catch (error) {
		moduleLog.warn('Could not move the browser compiler to BusyTeX:', error);
	}
}

async function initDatabases() {
	try {
		await openDB('texlyre-auth', 1, {
			upgrade(db) {
				if (!db.objectStoreNames.contains('users')) {
					const userStore = db.createObjectStore('users', { keyPath: 'id' });
					userStore.createIndex('username', 'username', { unique: true });
					userStore.createIndex('email', 'email', { unique: true });
				}

				if (!db.objectStoreNames.contains('projects')) {
					const projectStore = db.createObjectStore('projects', {
						keyPath: 'id',
					});
					projectStore.createIndex('ownerId', 'ownerId', { unique: false });
					projectStore.createIndex('tags', 'tags', {
						unique: false,
						multiEntry: true,
					});
				}
			},
		});
	} catch (error) {
		moduleLog.error('Failed to initialize databases:', error);
	}
}

function setupDirection() {
	const settingsKey = 'texlyre-settings';
	const existingSettings = localStorage.getItem(settingsKey);

	let direction = 'ltr';

	if (existingSettings) {
		try {
			const settings = JSON.parse(existingSettings);
			const directionSetting = settings['text-direction'];

			if (directionSetting === 'auto') {
				const languageSetting = settings.language || 'en';
				direction = localStorage.getItem('text-direction') || 'ltr';
			} else if (directionSetting) {
				direction = directionSetting;
			}
		} catch (error) {
			moduleLog.warn('Failed to parse settings for direction:', error);
		}
	}

	document.documentElement.setAttribute('dir', direction);
}

// Feuillet's palettes took the place of TeXlyre's Atom Light and Tomorrow
// Night Blue as the light and dark ones (userdata 1.3.9). The accounts left
// on those, as the light and dark button set them, take Feuillet's, once in
// each browser: a palette chosen afterwards stays.
const FEUILLET_PALETTES_KEY = 'feuillet-palettes';

function moveToFeuilletPalettes(): void {
	try {
		if (localStorage.getItem(FEUILLET_PALETTES_KEY)) return;
		accountPreferencesService.renameSettingValues('theme-variant', {
			atom_light: 'feuillet_light',
			tomorrow_night_blue: 'feuillet_dark',
		});
		localStorage.setItem(FEUILLET_PALETTES_KEY, '1');
	} catch (error) {
		moduleLog.warn("Could not move to Feuillet's palettes:", error);
	}
}

async function startApp() {
	try {
		await Promise.all([
			initDatabases(),
			authService.initialize(),
			initUserData(),
		]);
	} catch (error) {
		moduleLog.error('Error during initialization:', error);
	}
	moveToFeuilletPalettes();

	ReactDOM.createRoot(document.getElementById('root')!).render(
		<React.StrictMode>
			<App />
		</React.StrictMode>,
	);
}

applyStoredViewport();
setupDirection();
setupGuestCleanup();
startApp();
