// The Word import (src/services/WordImportService.ts): what the editor reads
// of a document before Pandoc converts it on the TeX Live server, and the
// project made of what the server sends back.
import { genericTypesetterService } from '@src/services/GenericTypesetterService';
import { typesetterRegistryService } from '@src/services/TypesetterRegistryService';
import {
	WordImportError,
	latexTitle,
	wordDocumentText,
	wordImportService,
} from '@src/services/WordImportService';
import { createTexliveTypesetterConfig } from '@src/utils/texliveTypesetter';
import JSZip from 'jszip';

const archive = async (parts: Record<string, string>): Promise<Uint8Array> => {
	const zip = new JSZip();
	for (const [name, content] of Object.entries(parts)) zip.file(name, content);
	return zip.generateAsync({ type: 'uint8array' });
};

const FRENCH =
	'Le texte de ce document est écrit en français. Il a été préparé par les membres du groupe pour leurs réunions, et on le lit dans les classes de la ville avec les autres.';

const docx = (text: string) =>
	archive({
		'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Le dra</w:t></w:r><w:r><w:t xml:space="preserve">peau &amp; </w:t></w:r></w:p><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
	});

const asFile = (bytes: Uint8Array, name: string) =>
	({
		name,
		arrayBuffer: async () =>
			bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
	}) as unknown as File;

describe('wordDocumentText', () => {
	it('reads the runs of each paragraph as one text', async () => {
		const text = await wordDocumentText(await docx('Fin.'));
		expect(text).toBe('Le drapeau & \nFin.');
	});

	it('gives nothing for what is not a document', async () => {
		expect(await wordDocumentText(new Uint8Array([1, 2, 3]))).toBe('');
	});
});

describe('latexTitle', () => {
	it('gives the title as plain text, without comments or commands', () => {
		expect(latexTitle('\\title{Les drapeaux}\n\\begin{document}')).toBe('Les drapeaux');
		expect(
			latexTitle(
				"\\title{`<### comment id: a, user: Jean, time: 1, content64: '', responses: [], resolved: false ###>`Les \\emph{drapeaux}`</### comment id: a ###>`}",
			),
		).toBe('Les drapeaux');
		expect(latexTitle('\\begin{document}')).toBeUndefined();
	});
});

describe('wordImportService', () => {
	afterEach(() => jest.restoreAllMocks());

	const serve = (result: Record<string, unknown>) => {
		const config = createTexliveTypesetterConfig('wss://example.org/texlive/');
		jest.spyOn(typesetterRegistryService, 'get').mockReturnValue({
			id: config.id,
			ui: config.ui,
		} as never);
		return jest
			.spyOn(genericTypesetterService, 'compileSeparately')
			.mockResolvedValue({ status: 0, log: '', format: 'latex', ...result } as never);
	};

	it('makes a project of the LaTeX, the pictures and references, and the document', async () => {
		const compile = serve({
			output: new TextEncoder().encode('\\title{Les drapeaux}\n'),
			artifacts: [
				{ id: '0', name: 'images/image1.png', data: new Uint8Array([137, 80]) },
				{ id: '1', name: 'references.bib', data: new TextEncoder().encode('@book{a,}') },
				{ id: '2', name: '../outside.png', data: new Uint8Array([1]) },
			],
		});
		const made = await wordImportService.projectFrom(
			asFile(await docx(FRENCH), 'Mon article.docx'),
		);
		expect(made.name).toBe('Les drapeaux');
		expect(made.mainFile).toBe('/main.tex');
		expect(made.files.map((node) => node.path).sort()).toEqual([
			'/Mon article.docx',
			'/images',
			'/images/image1.png',
			'/main.tex',
			'/references.bib',
		]);
		expect(made.files.find((node) => node.path === '/images')?.type).toBe('directory');
		// The language its text reads in.
		expect(compile).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({
				mainFile: '/Mon article.docx',
				options: { action: 'pandoc', to: 'latex', lang: 'fr' },
			}),
		);
	});

	it('names the project after the file without a title, and says why it failed', async () => {
		serve({ output: new TextEncoder().encode('\\begin{document}') });
		const made = await wordImportService.projectFrom(
			asFile(await docx(''), 'notes.docx'),
		);
		expect(made.name).toBe('notes');

		serve({ status: 1, log: 'Pandoc could not read it.' });
		await expect(
			wordImportService.projectFrom(asFile(await docx(''), 'notes.docx')),
		).rejects.toThrow('Pandoc could not read it.');
		await expect(
			wordImportService.projectFrom(asFile(new Uint8Array(), 'notes.odt')),
		).rejects.toBeInstanceOf(WordImportError);
	});
});
