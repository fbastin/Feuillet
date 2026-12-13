// src/services/AppUpdateService.ts
// A tab tells when a newer Feuillet was published, rather than the person
// having to know to reload: the new build's service worker says so when it
// takes over (public/sw.js), and the tab asks the server for one now and
// then. The build's id is in index.html (scripts/offlineBuild.ts).

// How often, at most, a tab asks for a newer worker.
const CHECK_EVERY_MS = 30 * 60 * 1000;
const CHECK_AGAIN_AFTER_MS = 5 * 60 * 1000;

type Listener = () => void;

class AppUpdateService {
	/** This tab's build; none in development. */
	readonly build =
		typeof document === 'undefined'
			? null
			: (document
					.querySelector('meta[name="feuillet-build"]')
					?.getAttribute('content') ?? null);

	private newer: string | null = null;
	private listeners = new Set<Listener>();
	private lastCheck = 0;

	start(registration: ServiceWorkerRegistration): void {
		if (!this.build) return;

		navigator.serviceWorker.addEventListener('message', (event) => {
			const data = event.data as { type?: string; build?: string } | null;
			if (data?.type !== 'FEUILLET_BUILD' || !data.build) return;
			if (data.build === this.build || data.build === this.newer) return;
			this.newer = data.build;
			for (const listener of this.listeners) listener();
		});

		const check = () => {
			if (Date.now() - this.lastCheck < CHECK_AGAIN_AFTER_MS) return;
			this.lastCheck = Date.now();
			registration.update().catch(() => undefined);
		};
		setInterval(check, CHECK_EVERY_MS);
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') check();
		});
	}

	/** The newer build published since this tab opened, if any. */
	newerBuild = (): string | null => this.newer;

	subscribe = (listener: Listener): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};
}

export const appUpdateService = new AppUpdateService();
