// src/utils/serviceWorkerState.ts
// Whether main.tsx registered the service worker (public/sw.js): on a
// first visit it does not control the page yet, but answers its messages.
let registered = false;

export function markServiceWorkerRegistered(): void {
	registered = true;
}

export function isServiceWorkerRegistered(): boolean {
	return registered;
}
