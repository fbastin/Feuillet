// src/utils/editorNavigator.ts
import type { PendingCite } from '../types/editorTabs';

export type EditorTarget =
	| { kind: 'file'; fileId: string }
	| { kind: 'document'; documentId: string };

interface GotoOptions {
	line?: number;
	position?: number;
	column?: number;
	tabId?: string;
	/** A citation to write at `position`. */
	cite?: PendingCite;
	/** Whether the line gone to is lit for a moment: yes, but for the
	 * cursor a tab had, back when it shows again. */
	flash?: boolean;
}

function dispatchGoto(target: EditorTarget | null, opts: GotoOptions): void {
	const detail = {
		...opts,
		fileId: target?.kind === 'file' ? target.fileId : undefined,
		documentId: target?.kind === 'document' ? target.documentId : undefined,
	};

	const eventName =
		opts.position !== undefined
			? 'codemirror-goto-char'
			: 'codemirror-goto-line';

	document.dispatchEvent(new CustomEvent(eventName, { detail }));
}

export function gotoEditor(
	target: EditorTarget | null,
	opts: GotoOptions,
	options?: {
		waitForReady?: boolean;
		timeoutMs?: number;
		// Without it, a target that never gets ready is not gone to: for one
		// that may already be open, and was gone to directly.
		fallback?: boolean;
	},
): void {
	if (!options?.waitForReady || !target) {
		dispatchGoto(target, opts);
		return;
	}

	const matches = (detail: {
		fileId?: string;
		documentId?: string;
		isEditingFile: boolean;
	}) =>
		target.kind === 'file'
			? detail.isEditingFile && detail.fileId === target.fileId
			: !detail.isEditingFile && detail.documentId === target.documentId;

	const handler = (e: Event) => {
		if (!matches((e as CustomEvent).detail)) return;
		cleanup();
		dispatchGoto(target, opts);
	};

	const fallback = setTimeout(() => {
		cleanup();
		if (options.fallback !== false) dispatchGoto(target, opts);
	}, options.timeoutMs ?? 3000);

	const cleanup = () => {
		document.removeEventListener('editor-ready', handler);
		clearTimeout(fallback);
	};

	document.addEventListener('editor-ready', handler);
}

/** « Cite » in a .bib's entries: the tab shows, and its document cites. */
export const CITE_IN_TAB_EVENT = 'editor-cite-in-tab';

export interface CiteInTabDetail {
	tabId: string;
	cite: PendingCite;
}

export function citeInTab(tabId: string, cite: PendingCite): void {
	document.dispatchEvent(
		new CustomEvent<CiteInTabDetail>(CITE_IN_TAB_EVENT, {
			detail: { tabId, cite },
		}),
	);
}

export function clickWhenReady(
	selectors: string[],
	options?: { timeoutMs?: number; intervalMs?: number },
): Promise<boolean> {
	const timeoutMs = options?.timeoutMs ?? 30000;
	const intervalMs = options?.intervalMs ?? 100;
	const deadline = Date.now() + timeoutMs;

	const tryClick = (): boolean => {
		for (const selector of selectors) {
			const element = document.querySelector(
				selector,
			) as HTMLButtonElement | null;
			// A compile button stops the compile running when clicked.
			if (
				element &&
				!element.disabled &&
				!element.classList.contains('compiling')
			) {
				element.click();
				return true;
			}
		}
		return false;
	};

	return new Promise((resolve) => {
		if (tryClick()) {
			resolve(true);
			return;
		}

		const interval = setInterval(() => {
			if (tryClick()) {
				clearInterval(interval);
				resolve(true);
			} else if (Date.now() >= deadline) {
				clearInterval(interval);
				resolve(false);
			}
		}, intervalMs);
	});
}
