// The project of an address (Feuillet's templates, archives from the web),
// as the import dialogs open it: made once its files are here, and when they
// do not come, said on the page and not made.
import { act, render, screen, waitFor } from '@testing-library/react';

import AppRouter from '@src/components/app/AppRouter';
import { FileImportError } from '@src/services/FileImportService';
import { projectSeedService } from '@src/services/ProjectSeedService';
import { markInAppProjectLink } from '@src/utils/urlProjectLink';

const mockProject = {
	id: '9084e251-e1a7-4d0a-834f-8195ff10d6c9',
	docUrl: 'yjs:9084e251-e1a7-4d0a-834f-8195ff10d6c9',
};
const mockAuth = {
	isAuthenticated: true,
	isInitializing: false,
	logout: jest.fn(),
	createProject: jest.fn(async () => mockProject),
	getProjects: jest.fn(async () => [mockProject]),
};
const mockDisk = { launchedFiles: [], clearLaunchedFiles: jest.fn() };
jest.mock('@src/hooks/useAuth', () => ({ useAuth: () => mockAuth }));
jest.mock('@src/hooks/useDiskFiles', () => ({ useDiskFiles: () => mockDisk }));
jest.mock('@src/components/app/AuthApp', () => () => null);
jest.mock('@src/components/app/EditorApp', () => () => <p>Editor</p>);
jest.mock('@src/components/app/ProjectApp', () => () => <p>Projects</p>);
jest.mock('@src/components/app/LoadingScreen', () => () => <p>Loading</p>);
jest.mock('@src/components/common/PrivacyModal', () => () => null);
jest.mock('@src/components/project/ShareTargetModal', () => () => null);
jest.mock('@src/components/project/OpenLinkModal', () => () => <p>Asks first</p>);
jest.mock('@src/services/ProjectSeedService', () => ({
	projectSeedService: { filesFromAddress: jest.fn(), storeFiles: jest.fn(async () => {}) },
}));
jest.mock('@src/services/CollabService', () => ({ collabService: {} }));

const seeds = jest.mocked(projectSeedService);
const HASH = '#newProjectName:Thesis&newProjectFiles:https%3A%2F%2Fexample.org%2Fa.zip';

const open = async (mark = true) => {
	window.location.hash = HASH;
	if (mark) markInAppProjectLink(HASH);
	await act(async () => {
		render(<AppRouter />);
	});
};

describe('the project of an address', () => {
	beforeEach(() => {
		sessionStorage.clear();
		jest.clearAllMocks();
	});
	afterEach(() => {
		window.location.hash = '';
	});

	it('is made of its files, and opens', async () => {
		const files = [{ id: 'f', name: 'main.tex', path: '/main.tex', type: 'file' as const }];
		seeds.filesFromAddress.mockResolvedValue(files);
		await open();
		await waitFor(() => expect(screen.getByText('Editor')).toBeInTheDocument());
		expect(seeds.filesFromAddress).toHaveBeenCalledWith('https://example.org/a.zip');
		expect(seeds.storeFiles).toHaveBeenCalledWith(mockProject.id, files);
	});

	it('is not made when they do not come, and the page says why', async () => {
		let refuse: (error: Error) => void = () => {};
		seeds.filesFromAddress.mockReturnValue(
			new Promise((_, reject) => {
				refuse = reject;
			}),
		);
		await open();
		expect(screen.getByText('Loading')).toBeInTheDocument();
		await act(async () => refuse(new FileImportError('This site refuses.')));
		expect(await screen.findByText('This site refuses.')).toBeInTheDocument();
		expect(screen.getByText('Projects')).toBeInTheDocument();
		expect(mockAuth.createProject).not.toHaveBeenCalled();
		expect(window.location.hash).toBe('');
	});

	it('asks first when another page sent the address', async () => {
		await open(false);
		expect(screen.getByText('Asks first')).toBeInTheDocument();
		expect(seeds.filesFromAddress).not.toHaveBeenCalled();
	});
});
