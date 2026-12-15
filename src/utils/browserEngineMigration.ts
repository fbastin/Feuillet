// src/utils/browserEngineMigration.ts
// SwiftLaTeX, the compiler in the browser of TeX Live 2020, which took its
// files from TeXlyre's server (down for hours on 2026-11-25), moved to
// BusyTeX (TeX Live 2026, its files from Feuillet's own site) in 2026-11,
// and is gone since 2026-12. A kept setting that still names one of its
// engines, in this browser or come back from the account, gets the same
// engine of BusyTeX at each start; a project's own choice is read as
// BusyTeX's where it is used (latexEngineOf, types/latex.ts).

const MOVES: Record<string, string> = {
	pdftex: 'busytex-pdftex',
	xetex: 'busytex-xetex',
};

const isSettingsKey = (key: string) =>
	key === 'texlyre-settings' ||
	(key.startsWith('texlyre-user-') && key.endsWith('-settings'));

/** Moves the kept engine settings off SwiftLaTeX; gives how many moved. */
export function moveEnginesToBusyTeX(storage: Storage): number {
	const keys: string[] = [];
	for (let index = 0; index < storage.length; index++) {
		const key = storage.key(index);
		if (key && isSettingsKey(key)) keys.push(key);
	}
	let moved = 0;
	for (const key of keys) {
		try {
			const settings = JSON.parse(storage.getItem(key) ?? 'null');
			const engine = settings?.['latex-engine'];
			if (typeof engine !== 'string' || !MOVES[engine]) continue;
			storage.setItem(
				key,
				JSON.stringify({ ...settings, 'latex-engine': MOVES[engine] }),
			);
			moved++;
		} catch {
			// Unreadable settings are left as they are.
		}
	}
	return moved;
}
