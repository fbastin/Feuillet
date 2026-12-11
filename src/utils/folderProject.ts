// src/utils/folderProject.ts
// A folder of the computer as a new project's files (FolderProjectService):
// the folder's name becomes the project's, its contents the project's root.
// What a compile wrote beside a .tex file (main.aux, main.log, main.pdf,
// main.synctex.gz...) stays behind, as for arXiv: Feuillet compiles again,
// and a PDF named after a .tex file is only its old output. The .bbl, the
// index and the glossaries stay with the sources, which may need them.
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

/** The project a folder makes; null when the tree is not one folder. */
export async function folderProjectFiles(
	tree: UploadTree,
): Promise<FolderProjectFiles | null> {
	const root = rootOf(tree);
	if (!root) return null;

	const inside = (path: string) => path.slice(root.length + 1);
	const paths = new Set(tree.files.map((entry) => inside(entry.path)));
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
		if (writtenByCompile(path, paths)) {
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
