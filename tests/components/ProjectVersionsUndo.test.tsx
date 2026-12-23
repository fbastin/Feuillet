import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('@/i18n', () => ({
	t: (key: string, options: Record<string, unknown> = {}) =>
		key.replace(/\{(\w+)\}/g, (_, name) => String(options[name] ?? '')),
}));

// Texts and files by hash, as the server keeps them.
const stored: Record<string, string> = {
	'main-1': 'Les méthodes sont anciennes.\nElles restent utiles.\n',
	'main-2': 'Les méthodes sont très anciennes.\nElles restent utiles.\n',
	'intro-1': 'Une introduction courte.\n',
	'intro-2': 'Une introduction plus longue.\n',
	'old-1': 'Un vieux chapitre.\n',
	'notes-2': 'Des notes.\n',
	'fig-1': 'PNG version 1',
	'fig-2': 'PNG version 2',
};

const summary = (id: string, time: number, changes: unknown[]) => ({
	id,
	time,
	authors: ['Marie'],
	changes,
});
const v2Changes = [
	{ path: '/fig.png', type: 'modified' },
	{ path: '/intro.tex', type: 'modified' },
	{ path: '/main.tex', type: 'modified' },
	{ path: '/notes.tex', type: 'added' },
	{ path: '/old.tex', type: 'deleted' },
];
const versions = [
	summary('1700000002000-00000002', 1_700_000_002_000, v2Changes),
	summary('1700000001000-00000001', 1_700_000_001_000, [
		{ path: '/main.tex', type: 'added' },
	]),
];
const full: Record<string, unknown> = {
	[versions[0].id]: {
		...versions[0],
		docs: [
			{ id: 'd-main', path: '/main.tex', hash: 'main-2', size: 1 },
			{ id: 'd-intro', path: '/intro.tex', hash: 'intro-2', size: 1 },
			{ id: 'd-notes', path: '/notes.tex', hash: 'notes-2', size: 1 },
		],
		files: [{ path: '/fig.png', hash: 'sum:PNG version 2', size: 1 }],
	},
	[versions[1].id]: {
		...versions[1],
		docs: [
			{ id: 'd-main', path: '/main.tex', hash: 'main-1', size: 1 },
			{ id: 'd-intro', path: '/intro.tex', hash: 'intro-1', size: 1 },
			{ id: 'd-old', path: '/old.tex', hash: 'old-1', size: 1 },
		],
		files: [{ path: '/fig.png', hash: 'sum:PNG version 1', size: 1 }],
	},
};
stored['sum:PNG version 1'] = 'PNG version 1';

// The project as it is now: main.tex changed since elsewhere, intro.tex at
// the same place.
const documents: Record<string, string> = {
	'd-main': 'Les méthodes sont très anciennes.\nElles restent très utiles.\n',
	'd-intro': 'Une introduction bien plus longue.\n',
	'd-notes': 'Des notes.\n',
};
const files: Record<string, { id: string; type: string; content?: string | ArrayBuffer; documentId?: string }> = {
	'/main.tex': { id: 'f-main', type: 'file', content: '', documentId: 'd-main' },
	'/intro.tex': { id: 'f-intro', type: 'file', content: '', documentId: 'd-intro' },
	'/notes.tex': { id: 'f-notes', type: 'file', content: '', documentId: 'd-notes' },
	'/fig.png': { id: 'f-fig', type: 'file', content: new TextEncoder().encode('PNG version 2').buffer },
};
const updated: Record<string, string> = {};
const created: string[] = [];

jest.mock('@src/services/ProjectHistoryService', () => ({
	projectHistoryService: {
		loadHistory: async () => ({ versions, labels: [] }),
		getVersion: async (_base: string, _project: string, id: string) => full[id],
		getText: async (_base: string, _project: string, hash: string) => stored[hash],
		getContent: async (_base: string, _project: string, hash: string) =>
			new TextEncoder().encode(stored[hash]).buffer,
	},
}));
jest.mock('@src/hooks/useCollab', () => ({
	useCollab: () => ({
		data: { documents: Object.keys(documents).map((id) => ({ id })) },
		readOnly: false,
	}),
}));
jest.mock('@src/hooks/useAuth', () => ({ useAuth: () => ({ user: { username: 'marie' } }) }));
jest.mock('@src/hooks/useSettings', () => ({
	useSettings: () => ({
		getSetting: (id: string) =>
			id === 'collab-provider-type'
				? { value: 'websocket' }
				: id === 'collab-websocket-server'
					? { value: 'ws://localhost:1234' }
					: undefined,
	}),
}));
jest.mock('@src/utils/serverFileSyncUtils', () => ({ collabHttpBaseUrl: () => 'http://localhost:1234' }));
jest.mock('@src/services/CollabService', () => ({
	collabService: {
		updateDocumentContent: async (
			_project: string,
			id: string,
			updater: (current: string) => string,
		) => {
			documents[id] = updater(documents[id]);
		},
	},
}));
jest.mock('@src/services/FileStoreService', () => ({
	fileStoreService: {
		getFileByPath: async (path: string) => files[path],
		updateFileContent: async (id: string, content: ArrayBuffer | string) => {
			updated[id] = typeof content === 'string' ? content : new TextDecoder().decode(content);
		},
		createDirectoryPath: async () => {},
		storeFile: async (file: { path: string; content: ArrayBuffer }) => {
			created.push(`${file.path}: ${new TextDecoder().decode(file.content)}`);
			return 'new';
		},
	},
}));
jest.mock('@src/services/FileSyncService', () => ({
	fileSyncService: {
		calculateFileChecksum: async (content: ArrayBuffer) =>
			`sum:${new TextDecoder().decode(content)}`,
	},
}));
jest.mock('@src/utils/archiveUtils', () => ({}));
jest.mock('@src/utils/versionArchive', () => ({}));

import ProjectVersionsPanel from '@src/components/history/ProjectVersionsPanel';

describe('Undoing the changes of one version', () => {
	it('takes them back, keeps those made since, and says what it left', async () => {
		render(
			<ProjectVersionsPanel projectId='p1' onOpenDiff={jest.fn()} onClearDiff={jest.fn()} />,
		);
		await act(async () => {});
		const undo = document.querySelectorAll('[data-action="undo-version"]');
		// Nothing is kept before the oldest version.
		expect(undo.length).toBe(1);
		await act(async () => {
			fireEvent.click(undo[0]);
		});

		expect(documents['d-main']).toBe(
			'Les méthodes sont anciennes.\nElles restent très utiles.\n',
		);
		expect(documents['d-intro']).toBe('Une introduction bien plus longue.\n');
		expect(created).toEqual(['/old.tex: Un vieux chapitre.\n']);
		expect(updated).toEqual({ 'f-fig': 'PNG version 1' });
		expect(documents['d-notes']).toBe('Des notes.\n');

		expect(
			screen.getByText(
				'The changes of this version were undone; those made since are kept. The files this version added are kept: /notes.tex. Delete them if they should go.',
			),
		).toBeTruthy();
		expect(
			screen.getByText(
				'Changed since at the same places, these files were left as they are: /intro.tex.',
			),
		).toBeTruthy();
	});

	it('does not say it undid what it left whole', async () => {
		v2Changes.splice(0, v2Changes.length, { path: '/main.tex', type: 'modified' });
		documents['d-main'] = 'Tout autre chose.\n';
		render(
			<ProjectVersionsPanel projectId='p1' onOpenDiff={jest.fn()} onClearDiff={jest.fn()} />,
		);
		await act(async () => {});
		await act(async () => {
			fireEvent.click(document.querySelectorAll('[data-action="undo-version"]')[0]);
		});

		expect(documents['d-main']).toBe('Tout autre chose.\n');
		expect(
			screen.getByText(
				'Changed since at the same places, these files were left as they are: /main.tex.',
			),
		).toBeTruthy();
		expect(document.querySelector('.ui-message[data-tone="success"]')).toBeNull();
	});
});
