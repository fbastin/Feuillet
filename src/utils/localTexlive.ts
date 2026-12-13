// src/utils/localTexlive.ts
// The TeX Live compile server feuillet-texlive.sh installs on a person's
// computer (server/texlive/feuillet-texlive.sh), which Feuillet compiles with
// offline, or when its own server does not answer: the commands that install
// and remove it, and whether it answers.
import { TEXLIVE_LOCAL_DEFAULT, texliveHealthUrl } from './texliveTypesetter';

/** Feuillet's address, which the script downloads the server from. */
export const siteAddress = (): string => `${location.origin}${__BASE_PATH__}`;

/** Whether this computer is a Windows one, where PowerShell installs it. */
export const onWindows = (): boolean => /Windows/i.test(navigator.userAgent);

export const localTexliveScript = (windows = onWindows()): string =>
	`${siteAddress()}/local-texlive/feuillet-texlive.${windows ? 'ps1' : 'sh'}`;

/** The command that installs the server, or removes it. */
export const localTexliveCommand = (
	uninstall = false,
	windows = onWindows(),
): string =>
	windows
		? `& ([scriptblock]::Create((irm ${localTexliveScript(true)}))) ${
				uninstall ? '-Uninstall' : siteAddress()
			}`
		: `curl -fsSL ${localTexliveScript(false)} | sh -s -- ${
				uninstall ? '--uninstall' : siteAddress()
			}`;

export interface LocalTexliveAnswer {
	year: number | null;
}

/**
 * What the server at url says, or null when it does not answer. The browser
 * may first ask the person to let the site reach this computer (Local
 * Network Access, in Chrome and Firefox): the request waits for the answer.
 */
export async function localTexliveAnswer(
	url = TEXLIVE_LOCAL_DEFAULT,
): Promise<LocalTexliveAnswer | null> {
	const health = texliveHealthUrl(url);
	if (!health) return null;
	try {
		const response = await fetch(health, {
			cache: 'no-store',
			signal: AbortSignal.timeout(60_000),
		});
		if (!response.ok) return null;
		const json = (await response.json()) as { year?: unknown };
		return { year: typeof json.year === 'number' ? json.year : null };
	} catch {
		return null;
	}
}
