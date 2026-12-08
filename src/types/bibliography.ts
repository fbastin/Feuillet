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

/** An entry linked to its copy in a reference manager. */
export interface BibLinkedEntry extends BibExportEntry {
	remoteId: string;
}

/** How a linked entry and its copy in a reference manager differ. */
export interface BibDifference {
	/** Fields the entry has otherwise, or that the copy lacks: sending the
	 * entry would change the copy. */
	changed: string[];
	/** Fields only the copy has: updating the entry would bring them. */
	missing: string[];
}

/** How entries are sent to a reference manager. */
export interface BibExportOptions {
	/** Ids of copies it has already (the entries were linked to them by
	 * DOI), to file where the new ones go. */
	alsoFile?: string[];
}

/** What a reference manager did with entries sent to it. */
export interface BibExportResult {
	/** The entries it added (or changed), with their ids there. */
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
