// src/utils/wordExport.ts
// The Word export's choices (ExternalTypesetterContext.exportWord), as
// ColTex's: a .docx of the project lends its styles (a journal's Word
// template), a .csl its citation style; and what the conversion reads of
// the compile when it ran on another year's server.

export const DOCX_MIME =
	'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const TEMPLATE_NAME = /template|mod[eè]le|reference|vorlage|plantilla/i;

const plain = (path: string) => path.replace(/^\/+/, '');

/**
 * The .docx whose styles the document takes: the only one, or the one
 * whose name says it is a template; none when several say nothing.
 */
export const wordTemplate = (paths: string[]): string | undefined => {
	const documents = paths
		.map(plain)
		// Word's lock files, ~$name.docx, are not documents.
		.filter((path) => /\.docx$/i.test(path) && !/(^|\/)~\$/.test(path));
	if (documents.length === 1) return documents[0];
	const named = documents.filter((path) =>
		TEMPLATE_NAME.test(path.split('/').pop() ?? ''),
	);
	return named.length === 1 ? named[0] : undefined;
};

/** The project's CSL style, when it holds one. */
export const wordStyle = (paths: string[]): string | undefined => {
	const styles = paths.map(plain).filter((path) => /\.csl$/i.test(path));
	return styles.length === 1 ? styles[0] : undefined;
};

/**
 * Whether the compile ran on another year's server (options.version), whose
 * .aux and .bbl the conversion, on the latest's, must be given.
 */
export const compilesElsewhere = (version: unknown): boolean =>
	typeof version === 'string' && version !== '' && version !== 'latest';

/** What the conversion reads of a compile: its .aux and .bbl files. */
export const isConversionInput = (path: string): boolean =>
	/\.(aux|bbl)$/i.test(path);
