// src/types/bibliography.ts

export interface BibEntry {
	key: string;
	entryType: string;
	fields: Record<string, string>;
	rawEntry: string;
	source?: 'local' | 'external';
	isImported?: boolean;
	filePath?: string;
	providerId?: string;
	providerName?: string;
	remoteId?: string;
}

/** An entry to send to a reference manager, as its .bib file has it: field
 * names in lower case, values in LaTeX, @string macros replaced. */
export interface BibExportEntry {
	key: string;
	type: string;
	fields: Record<string, string>;
}

/** What a reference manager did with entries sent to it. */
export interface BibExportResult {
	/** The entries it added, with their ids there. */
	exported: Array<{ key: string; remoteId: string }>;
	/** The entries it refused, and why. */
	failed: Array<{ key: string; message: string }>;
	/** Why nothing was sent, when nothing was (a message for the user). */
	error?: string;
}

export interface BibliographyFile {
	path: string;
	name: string;
	id: string;
}
