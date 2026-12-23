// « Prepare offline compiling »: the project is compiled once in the
// browser, with the engine it will have offline.
import { act, fireEvent, render, screen } from '@testing-library/react';

import OfflineCompileItem from '@src/components/output/OfflineCompileItem';
import { isPreparedOffline } from '@src/utils/offlineCompiler';

jest.mock('@/i18n', () => ({ t: (key: string) => key }));
jest.mock('@src/hooks/useCollab', () => {
	const data = {
		projectMetadata: { typesetterOptions: { texlive: { engine: 'xelatex' } } },
	};
	return { useCollab: () => ({ data }) };
});
jest.mock('@src/hooks/useFileTree', () => {
	const fileTree: unknown[] = [];
	return { useFileTree: () => ({ fileTree }) };
});
jest.mock('@src/hooks/useSettings', () => {
	const settings = { getSetting: () => undefined };
	return { useSettings: () => settings };
});
jest.mock('@src/services/FileStoreService', () => ({
	fileStoreService: { getCurrentProjectId: () => 'project' },
}));
let hasCompiler = true;
jest.mock('@src/services/OfflineInstallService', () => ({
	canInstallOffline: () => false,
	offlineInstallService: { status: async () => null },
}));
const steps: string[] = [];
jest.mock('@src/services/LaTeXService', () => ({
	latexService: {
		isBusyTeXBundleCached: async () => hasCompiler,
		initialize: async (engine: string) => void steps.push(`load ${engine}`),
		setEngine: async (engine: string) => void steps.push(`use ${engine}`),
		compileLaTeX: async (file: string) => {
			steps.push(`compile ${file}`);
			return { status: 0 };
		},
	},
}));

async function prepare() {
	render(<OfflineCompileItem mainFile='/main.tex' />);
	fireEvent.click(await screen.findByText('Prepare offline compiling'));
	await act(async () => void fireEvent.click(screen.getByText('Download and install')));
	await screen.findByText('Ready to compile offline');
}

describe('OfflineCompileItem', () => {
	beforeEach(() => {
		localStorage.clear();
		steps.length = 0;
	});

	it('compiles with the engine of the project when the compiler is there already', async () => {
		hasCompiler = true;
		await prepare();
		expect(steps).toEqual(['use busytex-xetex', 'compile /main.tex']);
		expect(isPreparedOffline('project')).toBe(true);
	});

	it('loads the compiler first when it is not', async () => {
		hasCompiler = false;
		await prepare();
		expect(steps).toEqual([
			'load busytex-xetex',
			'use busytex-xetex',
			'compile /main.tex',
		]);
	});
});
