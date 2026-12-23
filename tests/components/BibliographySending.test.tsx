// Sending entries to a reference manager (BibliographyContext): only once
// its whole library is known, and to the item each entry is linked to.
import { act, render } from '@testing-library/react';

import {
	type BibliographyContextType,
	BibliographyProvider,
} from '@src/contexts/BibliographyContext';
import { useBibliography } from '@src/hooks/useBibliography';
import type { BibEntry } from '@src/types/bibliography';

jest.mock('@/i18n', () => ({
	t: (key: string, options: Record<string, unknown> = {}) =>
		key.replace(/\{(\w+)\}/g, (_, name) => String(options[name] ?? '')),
}));

const BIB = `@article{Knuth1984Lite,
  title = {Literate Programming},
  journal = {The Computer Journal},
  volume = {27},
  remote-id = {ARTICLE}
}

@article{Lovelace1843Note,
  title = {Notes on the Engine},
  remote-id = {LOVELACE}
}
`;

const item = (remoteId: string, key: string, fields: Record<string, string>) => ({
	remoteId,
	key,
	entryType: 'article',
	fields,
	rawEntry: '',
});
// The preprint first: the key made for it is the article's too.
const LIBRARY = [
	item('PREPRINT', 'Knuth1984Lite', { title: 'Literate Programming', journal: 'Report' }),
	item('ARTICLE', 'Knuth1984Lite', { title: 'Literate Programming', journal: 'The Computer Journal' }),
	item('LOVELACE', 'Lovelace1843Note', { title: 'Notes on the Engine' }),
];

// The library's requests, answered when the test says.
let requests: Array<(entries: unknown[]) => void> = [];
let status = 'connected';
const provider = {
	id: 'manager',
	name: 'Manager',
	getConnectionStatus: () => status,
	getBibliographyEntries: jest.fn(
		() => new Promise((resolve) => requests.push(resolve)),
	),
	compareEntries: jest.fn(async (entries: Array<{ remoteId: string }>) =>
		Object.fromEntries(
			entries.map(({ remoteId }) => [
				remoteId,
				{ changed: remoteId === 'LOVELACE' ? [] : ['volume'], missing: [] },
			]),
		),
	),
	exportEntries: jest.fn(async () => ({ exported: [], failed: [] })),
	pushEntries: jest.fn(async (_entries: Array<{ key: string; remoteId: string }>) => ({
		exported: [],
		failed: [],
	})),
};

jest.mock('@src/plugins/PluginRegistry', () => ({
	pluginRegistry: { getAllBibliographyPlugins: () => [provider] },
}));
jest.mock('@src/hooks/useSettings', () => {
	const settings = { getSetting: () => undefined };
	return { useSettings: () => settings };
});
jest.mock('@src/hooks/useProperties', () => {
	const properties = { getProperty: () => undefined, setProperty: () => {} };
	return { useProperties: () => properties };
});
jest.mock('@src/services/FileStoreService', () => ({
	fileStoreService: {
		getAllFiles: async () => [
			{ name: 'refs.bib', path: '/refs.bib', type: 'file', content: BIB },
		],
	},
}));
jest.mock('@src/services/GenericLSPService', () => ({
	genericLSPService: {
		updateConfig: () => {},
		getConnectionStatus: () => 'connected',
		onStatusChange: () => () => {},
		reconnect: () => {},
	},
}));
jest.mock('@src/services/BibliographyImportService', () => {
	const { fieldText, parseBibDocument } = jest.requireActual('@src/utils/bibDocument');
	const parser = {
		parse: (text: string) => {
			const bib = parseBibDocument(text);
			return bib.entries.map((entry: { key: string; type: string; fields: Array<{ name: string }> }) => ({
				key: entry.key,
				entryType: entry.type,
				fields: Object.fromEntries(entry.fields.map((field) => [field.name, fieldText(bib, field)])),
				rawEntry: '',
			}));
		},
	};
	return {
		bibliographyImportService: {
			getParser: () => parser,
			readFile: async () => BIB,
			setRemoteIds: async () => {},
		},
	};
});
jest.mock('@src/services/NotificationService', () => ({
	notificationService: { showLoading: () => {}, showSuccess: () => {}, showError: () => {} },
}));
jest.mock('@src/services/FilePathCacheService', () => ({
	filePathCacheService: {
		onBibliographyFilesUpdate: () => {},
		offBibliographyFilesUpdate: () => {},
		updateCache: async () => {},
	},
}));

let bibliography: BibliographyContextType;
const Probe = () => {
	bibliography = useBibliography();
	return null;
};

const settle = () => act(async () => void (await jest.advanceTimersByTimeAsync(400)));
const answer = async (request: number, entries: unknown[]) => {
	await act(async () => requests[request](entries));
	await settle();
};
const local = (key: string) =>
	bibliography.localEntries.find((entry) => entry.key === key) as BibEntry;

describe('sending entries to a reference manager', () => {
	beforeEach(async () => {
		jest.useFakeTimers();
		jest.clearAllMocks();
		requests = [];
		status = 'connected';
		render(
			<BibliographyProvider>
				<Probe />
			</BibliographyProvider>,
		);
		await act(async () => bibliography.handleProviderSelect('manager'));
		await settle();
	});
	afterEach(() => jest.useRealTimers());

	it('waits for its whole library', async () => {
		expect(bibliography.localEntries).toHaveLength(2);
		expect(requests).toHaveLength(1);

		// Connected, but its entries are on their way: nothing is new yet.
		expect(bibliography.canExport).toBe(false);
		expect(bibliography.localEntries.filter(bibliography.isExportable)).toEqual([]);
		await act(async () => bibliography.sendEntries(bibliography.localEntries));
		expect(provider.exportEntries).not.toHaveBeenCalled();

		await answer(0, LIBRARY.slice(0, 2));
		expect(bibliography.canExport).toBe(true);
		expect(
			bibliography.localEntries.filter(bibliography.isExportable).map((entry) => entry.key),
		).toEqual(['Lovelace1843Note']);
	});

	it('does not send to a library it could not read', async () => {
		status = 'error';
		await answer(0, []);
		expect(bibliography.canExport).toBe(false);
		status = 'connected';
		await act(async () => bibliography.sendEntries(bibliography.localEntries));
		expect(provider.exportEntries).not.toHaveBeenCalled();
	});

	it('gives the changes to the linked item, not to another of the same key', async () => {
		await answer(0, LIBRARY);
		expect(bibliography.copyOf(local('Knuth1984Lite'))?.remoteId).toBe('ARTICLE');
		await act(async () => {
			void bibliography.sendEntries(bibliography.localEntries);
			await jest.advanceTimersByTimeAsync(10);
		});
		expect(provider.exportEntries).not.toHaveBeenCalled();
		expect(provider.pushEntries.mock.calls[0][0]).toEqual([
			expect.objectContaining({ key: 'Knuth1984Lite', remoteId: 'ARTICLE' }),
		]);
	});

	it('leaves out what answers a request made before the last', async () => {
		await act(async () => {
			void bibliography.handleRefresh();
			await jest.advanceTimersByTimeAsync(10);
		});
		expect(requests).toHaveLength(2);
		await answer(1, LIBRARY);
		await answer(0, []);
		expect(bibliography.externalEntries).toHaveLength(3);
		expect(bibliography.canExport).toBe(true);
	});
});
