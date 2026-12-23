// The compile and export buttons of the TeX Live server: an automatic
// compile waits for the end of an export, and an export takes the compiler
// the document needs, as a compile does.
import { act, render, waitFor } from '@testing-library/react';

import ExternalCompileButton from '@src/components/output/ExternalCompileButton';
import ExternalExportButton from '@src/components/output/ExternalExportButton';
import { EXPORT_WORD } from '@src/utils/workspaceEvents';

jest.mock('@/i18n', () => ({ t: (key: string) => key }));

const mockTypesetter = {
	isCompiling: false,
	isExporting: false,
	compileDocument: jest.fn(async () => {}),
	clearCache: jest.fn(),
	stopCompilation: jest.fn(),
	showOutputOf: jest.fn(async () => {}),
	exportDocument: jest.fn(),
	exportArxivPackage: jest.fn(),
	exportMarkdown: jest.fn(),
	exportWord: jest.fn(async () => ({ error: 'none' })),
};
jest.mock('@src/hooks/useExternalTypesetter', () => ({
	useExternalTypesetter: () => ({ ...mockTypesetter }),
}));
const mockTree = {
	selectedFileId: null,
	fileTree: [{ id: 'f', name: 'main.tex', path: '/main.tex', type: 'file' }],
	getFile: async () => null,
};
jest.mock('@src/hooks/useFileTree', () => ({ useFileTree: () => mockTree }));
const mockSettings = { getSetting: () => undefined };
jest.mock('@src/hooks/useSettings', () => ({ useSettings: () => mockSettings }));
const mockProperties = {
	// « Compile on save », on.
	getProperty: (id: string) => (id.endsWith('auto-compile-on-save') ? true : undefined),
	setProperty: jest.fn(),
	registerProperty: jest.fn(),
};
jest.mock('@src/hooks/useProperties', () => ({ useProperties: () => mockProperties }));
const mockShared = {
	mainFile: '/main.tex',
	canEdit: true,
	isShared: (key: string) => key === 'engine',
	readShared: () => undefined,
	writeShared: jest.fn(),
	setMainFile: jest.fn(),
};
jest.mock('@src/hooks/useProjectCompileSettings', () => ({
	useProjectCompileSettings: () => mockShared,
}));
jest.mock('@src/services/FileStoreService', () => ({
	fileStoreService: {
		getCurrentProjectId: () => 'p',
		isRootLatexFile: async () => true,
		getAllFiles: async () => [
			{
				path: '/main.tex',
				type: 'file',
				content: Uint8Array.from(
					Buffer.from('\\documentclass{article}\n\\usepackage{fontspec}\n\\begin{document}\nx\n\\end{document}\n'),
				).buffer,
			},
		],
	},
}));
jest.mock('@src/services/GenericTypesetterService', () => ({
	genericTypesetterService: { getConnectionStatus: () => 'connected' },
}));
jest.mock('@src/components/output/OfflineCompileItem', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@src/components/output/PopoutViewerToggleButton', () => ({
	__esModule: true,
	default: () => null,
}));

const provider = {
	id: 'texlive',
	label: 'TeX Live',
	source: 'server',
	projectType: 'latex',
	inputExtensions: ['tex'],
	outputFormats: [{ id: 'pdf', label: 'PDF', mimeType: 'application/pdf' }],
	capabilities: { stop: true },
	ui: { compile: { fields: [] }, export: { fields: [] } },
} as never;

describe('exports of the TeX Live server', () => {
	it('keep an automatic compile waiting until they end', async () => {
		mockTypesetter.isExporting = true;
		const button = <ExternalCompileButton provider={provider} useSharedSettings />;
		const { rerender } = render(button);
		await act(async () => {
			document.dispatchEvent(new CustomEvent('file-saved'));
			document.dispatchEvent(new CustomEvent('file-saved'));
		});
		expect(mockTypesetter.compileDocument).not.toHaveBeenCalled();

		mockTypesetter.isExporting = false;
		rerender(<ExternalCompileButton provider={provider} useSharedSettings className='ended' />);
		await waitFor(() => expect(mockTypesetter.compileDocument).toHaveBeenCalledTimes(1));
	});

	it('take the compiler the document needs', async () => {
		render(<ExternalExportButton provider={provider} />);
		await act(async () => {
			document.dispatchEvent(new CustomEvent(EXPORT_WORD));
		});
		await waitFor(() =>
			expect(mockTypesetter.exportWord).toHaveBeenCalledWith('texlive', '/main.tex', { engine: 'xelatex' }),
		);
		expect(mockShared.writeShared).toHaveBeenCalledWith('engine', 'xelatex');
	});
});
