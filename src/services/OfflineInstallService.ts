// src/services/OfflineInstallService.ts
// Feuillet installed in this browser for offline work, with the person's
// consent only (public/sw.js keeps nothing until then): its own files, and
// BusyTeX's, the compiler that runs in the browser. Each can be removed.
import {
	BUSYTEX_BUNDLE_URLS,
	busyTexService,
} from '../extensions/texlyre-busytex/BusyTeXService';
import { forgetPreparedOffline } from '../utils/offlineCompiler';
import { isServiceWorkerRegistered } from '../utils/serviceWorkerState';

export interface OfflineInstallStatus {
	/** The installed worker's build. */
	build: string;
	installed: boolean;
	/** What installing downloads, in bytes. */
	bytes: number;
}

export type InstallProgress = (done: number, total: number) => void;

const BUSYTEX_DIR = `${__BASE_PATH__}/core/busytex`;

/** BusyTeX's files that its worker loads; its packages (.data) apart. */
export function busyTeXFiles(bundle: string): string[] {
	return [
		'busytex_worker.js',
		'busytex_biber.js',
		'busytex_pipeline.js',
		'busytex.js',
		'busytex.wasm',
		'biber.js',
		'biber.wasm',
	]
		.map((name) => `${BUSYTEX_DIR}/${name}`)
		.concat(BUSYTEX_BUNDLE_URLS[bundle] ? [BUSYTEX_BUNDLE_URLS[bundle]] : []);
}

/** Whether this browser runs Feuillet's service worker. */
export function canInstallOffline(): boolean {
	return (
		typeof navigator !== 'undefined' &&
		'serviceWorker' in navigator &&
		(isServiceWorkerRegistered() || !!navigator.serviceWorker.controller)
	);
}

async function worker(): Promise<ServiceWorker> {
	const registration = await navigator.serviceWorker.ready;
	const active = navigator.serviceWorker.controller ?? registration.active;
	if (!active) throw new Error('No service worker');
	return active;
}

interface Reply<T> {
	done?: boolean;
	result?: T;
	error?: string;
	progress?: { done: number; total: number };
}

async function ask<T>(
	message: Record<string, unknown>,
	onProgress?: InstallProgress,
): Promise<T> {
	const target = await worker();
	return new Promise<T>((resolve, reject) => {
		const channel = new MessageChannel();
		channel.port1.onmessage = (event: MessageEvent<Reply<T>>) => {
			const data = event.data;
			if (data.progress) {
				onProgress?.(data.progress.done, data.progress.total);
				return;
			}
			if (!data.done) return;
			channel.port1.close();
			if (data.error) reject(new Error(data.error));
			else resolve(data.result as T);
		};
		target.postMessage(message, [channel.port2]);
	});
}

class OfflineInstallService {
	async status(): Promise<OfflineInstallStatus | null> {
		if (!canInstallOffline()) return null;
		try {
			return await ask<OfflineInstallStatus>({
				type: 'FEUILLET_OFFLINE_STATUS',
			});
		} catch {
			return null;
		}
	}

	/**
	 * Installs Feuillet's files. The browser is asked to keep them when space
	 * runs short (Firefox asks the person).
	 */
	async install(onProgress?: InstallProgress): Promise<void> {
		await navigator.storage?.persist?.().catch(() => false);
		await ask({ type: 'FEUILLET_OFFLINE_INSTALL' }, onProgress);
	}

	/** Removes everything installed: Feuillet's files and BusyTeX's. */
	async uninstall(): Promise<void> {
		await ask({ type: 'FEUILLET_OFFLINE_UNINSTALL' });
	}

	/** Keeps BusyTeX's files, for an installed Feuillet. */
	async keepBusyTeX(bundle: string, onProgress?: InstallProgress) {
		await ask(
			{ type: 'FEUILLET_KEEP_FILES', urls: busyTeXFiles(bundle) },
			onProgress,
		);
	}

	async hasBusyTeX(bundle: string): Promise<boolean> {
		if (!canInstallOffline()) return false;
		try {
			const { kept } = await ask<{ kept: boolean }>({
				type: 'FEUILLET_HAS_FILES',
				urls: busyTeXFiles(bundle),
			});
			return kept && (await busyTexService.isBundleCached(bundle));
		} catch {
			return false;
		}
	}

	/** Removes BusyTeX: its files, its packages, and the prepared projects. */
	async removeBusyTeX(): Promise<void> {
		if (canInstallOffline()) {
			await ask({ type: 'FEUILLET_FORGET_FILES', prefix: `${BUSYTEX_DIR}/` });
		}
		await busyTexService.removeAllPackages();
		forgetPreparedOffline();
	}

	/** Whether BusyTeX's packages are in this browser, by bundle. */
	async busyTeXBundles(): Promise<string[]> {
		const bundles = Object.keys(BUSYTEX_BUNDLE_URLS);
		const cached = await Promise.all(
			bundles.map((bundle) => busyTexService.isBundleCached(bundle)),
		);
		return bundles.filter((_, index) => cached[index]);
	}
}

export const offlineInstallService = new OfflineInstallService();
