// src/services/WordImportService.ts
// A project from a Word document (.docx), as Overleaf's import of Word
// documents (LibreOffice's texts once saved as such): Pandoc, on Feuillet's TeX Live server,
// makes a LaTeX document of it (server/texlive/word-import.lua), with its
// pictures in images/, its Zotero or Mendeley references in
// references.bib, and its comments and tracked changes as Feuillet's. The
// document stays beside it: the Word export takes its styles.
import JSZip from 'jszip';
import { nanoid } from 'nanoid';

import { t } from '@/i18n';
import type { FileNode } from '../types/files';
import { latexPathFor } from '../utils/markdownConversion';
import { guessLanguage } from '../utils/spellingUtils';
import { TEXLIVE_TYPESETTER_ID } from '../utils/texliveTypesetter';
import { genericTypesetterService } from './GenericTypesetterService';
import { fileNode, type MarkdownProject } from './MarkdownImportService';
import { typesetterRegistryService } from './TypesetterRegistryService';

export class WordImportError extends Error {}

/** What to pick: a Word document. */
export const WORD_IMPORT_ACCEPT = '.docx';

const WORD_FILE = /\.docx$/i;
// Enough of the text to tell its language.
const MAX_TEXT_CHARS = 200_000;

export const isWordFile = (name: string): boolean => WORD_FILE.test(name);

const decodeXml = (text: string): string =>
	text.replace(
		/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
		(_, entity: string) => {
			const lower = entity.toLowerCase();
			if (lower.startsWith('#x'))
				return String.fromCodePoint(Number.parseInt(lower.slice(2), 16));
			if (lower.startsWith('#'))
				return String.fromCodePoint(Number.parseInt(lower.slice(1), 10));
			return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[lower] ?? '';
		},
	);

/** The document's text, paragraph by paragraph, as far as needed. */
export async function wordDocumentText(bytes: Uint8Array): Promise<string> {
	try {
		const archive = await JSZip.loadAsync(bytes);
		const xml = await archive.file('word/document.xml')?.async('string');
		if (!xml) return '';
		const paragraphs = xml
			.split('</w:p>')
			.map((paragraph) =>
				[...paragraph.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)]
					.map((match) => match[1])
					.join(''),
			);
		return decodeXml(paragraphs.join('\n')).trim().slice(0, MAX_TEXT_CHARS);
	} catch {
		return '';
	}
}

/** The title of the LaTeX Pandoc made, as plain text. */
export function latexTitle(latex: string): string | undefined {
	const title = latex.match(/\\title\{((?:[^{}]|\{[^{}]*\})*)\}/)?.[1];
	if (!title) return undefined;
	const plain = title
		.replace(/`?<\/?###[\s\S]*?###>`?/g, '')
		.replace(/\\[a-zA-Z]+\*?/g, ' ')
		.replace(/[{}\\]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return plain || undefined;
}

const bufferOf = (bytes: Uint8Array): ArrayBuffer =>
	bytes.buffer.slice(
		bytes.byteOffset,
		bytes.byteOffset + bytes.byteLength,
	) as ArrayBuffer;

// A file the server wrote: a relative path, without going up.
const isProjectPath = (name: string): boolean =>
	!name.startsWith('/') &&
	name.split('/').every((part) => part !== '' && part !== '.' && part !== '..');

class WordImportService {
	/** The files of a new project made from `file`, converted. */
	async projectFrom(file: File): Promise<MarkdownProject> {
		if (!isWordFile(file.name)) {
			throw new WordImportError(t('Choose a Word document (.docx).'));
		}
		const provider = typesetterRegistryService.get(TEXLIVE_TYPESETTER_ID);
		if (!provider) {
			throw new WordImportError(
				t('Converting a Word document needs the TeX Live compile server.'),
			);
		}
		const content = await file.arrayBuffer();
		const bytes = new Uint8Array(content);
		const sourcePath = `/${file.name.replace(/[\\/]/g, '-')}`;
		// The language its text reads in; Word's own declaration says which
		// variety (the server's filter), or the language when this cannot.
		const language = guessLanguage(await wordDocumentText(bytes));

		const result = await genericTypesetterService
			.compileSeparately(provider.id, {
				mainFile: sourcePath,
				format: 'latex',
				files: [{ path: sourcePath, content: bytes }],
				options: {
					action: 'pandoc',
					to: 'latex',
					...(language ? { lang: language } : {}),
				},
			})
			.catch((error: unknown) => {
				throw new WordImportError(
					error instanceof Error
						? error.message
						: t('The TeX Live compile server could not be reached.'),
				);
			});
		if (result.status !== 0 || !result.output) {
			throw new WordImportError(
				t('Pandoc could not convert {name}: {reason}', {
					name: file.name,
					reason: result.log.trim() || t('no reason given'),
				}),
			);
		}

		const nodes: FileNode[] = [fileNode(sourcePath, content)];
		// Each folder the files are in (images), as the file tree shows it.
		const folders = new Set<string>();
		for (const artifact of result.artifacts ?? []) {
			if (!isProjectPath(artifact.name)) continue;
			const path = `/${artifact.name}`;
			if (nodes.some((node) => node.path === path)) continue;
			const parts = artifact.name.split('/');
			for (let depth = 1; depth < parts.length; depth++) {
				const folder = `/${parts.slice(0, depth).join('/')}`;
				if (folders.has(folder)) continue;
				folders.add(folder);
				nodes.push({
					id: nanoid(),
					name: parts[depth - 1],
					path: folder,
					type: 'directory',
					lastModified: Date.now(),
				});
			}
			nodes.push(fileNode(path, bufferOf(artifact.data)));
		}
		const mainFile = latexPathFor(
			sourcePath,
			nodes.map((node) => node.path),
		);
		nodes.push(fileNode(mainFile, bufferOf(result.output)));
		const name =
			latexTitle(new TextDecoder().decode(result.output)) ??
			(file.name.replace(WORD_FILE, '') || file.name);
		return { name, files: nodes, mainFile };
	}
}

export const wordImportService = new WordImportService();
