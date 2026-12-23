// src/utils/folderProject.ts
// A folder of the computer as a new project's files (FolderProjectService):
// the folder's name becomes the project's, its contents the project's root.
// What a compile wrote beside a .tex file (main.aux, main.log, main.pdf,
// main.synctex.gz...) stays behind, as for arXiv: Feuillet compiles again,
// and a PDF named after a .tex file is only its old output, unless it is a
// figure compiled apart (figures/schema.tex) that the documents show. The
// .bbl, the index and the glossaries stay with the sources, which may need
// them.
import { nanoid } from 'nanoid';

import type { FileNode } from '../types/files';
import { WRITTEN_BY_COMPILE } from './arxivPackage';
import { getMimeType, isBinaryFile } from './fileUtils';
import type { UploadTree } from './folderUpload';

export interface FolderProjectFiles {
	/** The folder's own name. */
	name: string;
	/** Its subfolders and files, at the project's root: /main.tex. */
	files: FileNode[];
	/** The files a compile wrote, left on the computer. */
	leftOut: string[];
}

/** The folder every path of the tree is in, if there is one. */
const rootOf = (tree: UploadTree): string | null => {
	const firsts = new Set(
		[...tree.files.map((entry) => entry.path), ...tree.directories].map(
			(path) => path.split('/')[0],
		),
	);
	if (firsts.size !== 1) return null;
	const [root] = firsts;
	// A file on its own is no folder.
	return tree.files.every((entry) => entry.path.startsWith(`${root}/`))
		? root
		: null;
};

/** Whether a compile of a .tex file beside it (in `paths`) wrote it. */
export const writtenByCompile = (path: string, paths: Set<string>): boolean =>
	WRITTEN_BY_COMPILE.some((extension) => {
		const suffix = `.${extension}`;
		return (
			path.endsWith(suffix) && paths.has(`${path.slice(0, -suffix.length)}.tex`)
		);
	});

const readBytes = (file: File): Promise<ArrayBuffer> =>
	typeof file.arrayBuffer === 'function'
		? file.arrayBuffer()
		: new Promise((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(reader.result as ArrayBuffer);
				reader.onerror = () => reject(reader.error);
				reader.readAsArrayBuffer(file);
			});

// Texts that may show a picture.
const SOURCE = /\.(?:tex|ltx|latex|sty|cls|tikz|pgf|typ|rnw|md)$/i;

// A command, with its options, whose argument is no picture's name.
const NO_PICTURE =
	/^\\(?:input|include|includeonly|subfile|subfileinclude|bibliography|addbibresource|usepackage|RequirePackage|documentclass|begin|end|label|[a-zA-Z]*ref|[a-zA-Z]*cite[a-zA-Z]*)\b/;

const stemOf = (path: string): string =>
	(path.split('/').pop() ?? path).replace(/\.pdf$/i, '').normalize('NFC');

/** The names, without folder nor .pdf, that a text gives to a command that
 * may show a picture: \includegraphics{figures/schema}, \fig{schema}. */
const picturesNamedIn = (text: string): string[] =>
	[
		...text.matchAll(
			/(\\[a-zA-Z]+\*?(?:\s*\[[^\]]*\])*\s*)?\{\s*([^{}]+?)\s*\}/g,
		),
	]
		.filter(([, command]) => !command || !NO_PICTURE.test(command))
		.map(([, , name]) => stemOf(name));

/** Of PDFs beside a .tex file of the same name, those the sources need. */
async function figuresAmong(
	pdfs: string[],
	files: Map<string, File>,
): Promise<Set<string>> {
	if (pdfs.length === 0) return new Set();
	const texts = new Map<string, string>();
	for (const [path, file] of files) {
		if (!SOURCE.test(path)) continue;
		texts.set(path, new TextDecoder().decode(await readBytes(file)));
	}
	const named = new Set([...texts.values()].flatMap(picturesNamedIn));
	return new Set(
		pdfs.filter(
			(pdf) =>
				named.has(stemOf(pdf)) ||
				// Made to be shown in another document, under whatever name.
				/\\documentclass\s*(?:\[[^\]]*\]\s*)?\{\s*standalone\s*\}/.test(
					texts.get(pdf.replace(/\.pdf$/, '.tex')) ?? '',
				),
		),
	);
}

/** The project a folder makes; null when the tree is not one folder. */
export async function folderProjectFiles(
	tree: UploadTree,
): Promise<FolderProjectFiles | null> {
	const root = rootOf(tree);
	if (!root) return null;

	const inside = (path: string) => path.slice(root.length + 1);
	const entries = new Map(
		tree.files.map((entry) => [inside(entry.path), entry.file] as const),
	);
	const paths = new Set(entries.keys());
	const figures = await figuresAmong(
		[...paths].filter(
			(path) => path.endsWith('.pdf') && writtenByCompile(path, paths),
		),
		entries,
	);
	const nameOf = (path: string) => path.split('/').pop() ?? path;
	const now = Date.now();
	const files: FileNode[] = [];
	const leftOut: string[] = [];

	for (const directory of tree.directories) {
		if (directory === root) continue;
		const path = inside(directory);
		files.push({
			id: nanoid(),
			name: nameOf(path),
			path: `/${path}`,
			type: 'directory',
			lastModified: now,
		});
	}
	for (const entry of tree.files) {
		const path = inside(entry.path);
		if (writtenByCompile(path, paths) && !figures.has(path)) {
			leftOut.push(path);
			continue;
		}
		const name = nameOf(path);
		files.push({
			id: nanoid(),
			name,
			path: `/${path}`,
			type: 'file',
			content: await readBytes(entry.file),
			lastModified: entry.file.lastModified || now,
			size: entry.file.size,
			mimeType: getMimeType(name),
			isBinary: isBinaryFile(name),
		});
	}

	return { name: root, files, leftOut };
}
