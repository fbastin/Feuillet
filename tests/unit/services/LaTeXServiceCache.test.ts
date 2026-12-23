// « Clear Cache » of the browser's LaTeX compiler: what it removes online,
// and what it keeps offline.
import { latexService } from '@src/services/LaTeXService';
import {
	isPreparedOffline,
	markPreparedOffline,
} from '@src/utils/offlineCompiler';

jest.mock('@/i18n', () => ({ t: (key: string) => key }));
const clearCache = jest.fn(async (_keepDownloads: boolean) => {});
jest.mock('@src/extensions/texlyre-busytex/BusyTeXService', () => ({
	busyTexService: { clearCache: (keep: boolean) => clearCache(keep) },
}));
jest.mock('@src/services/FileStoreService', () => ({
	fileStoreService: { getCurrentProjectId: () => 'thesis' },
}));
jest.mock('@src/services/NotificationService', () => ({
	notificationService: { showLoading: () => {}, showSuccess: () => {}, showError: () => {} },
	shouldShowNotification: () => true,
}));
let isOnline = true;
jest.mock('@src/services/OfflineService', () => ({
	offlineService: { getStatus: () => ({ isOnline }) },
}));

describe('clearing the cache of the browser compiler', () => {
	beforeEach(() => {
		clearCache.mockClear();
		markPreparedOffline('thesis');
		markPreparedOffline('article');
	});

	it('removes the downloaded packages, so the project is no longer ready offline', async () => {
		isOnline = true;
		await latexService.clearCacheDirectories();
		expect(clearCache).toHaveBeenCalledWith(false);
		expect(isPreparedOffline('thesis')).toBe(false);
		expect(isPreparedOffline('article')).toBe(true);
	});

	it('keeps them offline, where they could not come back', async () => {
		isOnline = false;
		await latexService.clearCacheDirectories();
		expect(clearCache).toHaveBeenCalledWith(true);
		expect(isPreparedOffline('thesis')).toBe(true);
	});
});
