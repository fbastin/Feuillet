import { render, waitFor } from '@testing-library/react';

import '@/i18n';
import AdminModal from '@/components/profile/AdminModal';
import {
	type AdminOverview,
	accountSyncService,
} from '@/services/AccountSyncService';

// The administration page's alerts and restore check (server/collab/
// alerts.js, deploy/restore-check.sh).
const overviewWith = (extra: Partial<AdminOverview>): AdminOverview => ({
	you: 'me',
	server: {
		startedAt: Date.now() - 60_000,
		documents: 1,
		connections: 1,
		projects: 2,
		unowned: 0,
		disk: { documents: 1, files: 1, versions: 1, accounts: 1, free: 10 ** 10 },
	},
	mail: { sent: 3, limit: 200, invitationLimit: 150, since: Date.now() - 2 * 86_400_000 },
	backup: {
		last: { time: Date.now() - 3_600_000, bytes: 4_000_000, kept: 14, copy: 'done' },
	},
	compile: null,
	grammar: null,
	accounts: [],
	orphans: [],
	...extra,
});

const show = async (overview: AdminOverview) => {
	jest.spyOn(accountSyncService, 'adminOverview').mockResolvedValue(overview);
	jest
		.spyOn(accountSyncService, 'adminSignUpLinks')
		.mockResolvedValue({ mode: 'invitation', domains: [], links: [] } as never);
	render(<AdminModal isOpen onClose={() => {}} />);
	await waitFor(() =>
		expect(document.querySelector('[data-role="admin-backup"]')).toBeTruthy(),
	);
	return document.body;
};

describe('the administration page', () => {
	afterEach(() => jest.restoreAllMocks());

	it('shows the email alerts in a card of their own, and whom they reach', async () => {
		const page = await show(
			overviewWith({
				alerts: { recipients: 1 },
				restore: { time: Date.now(), ok: true, error: '', backup: '2026-12-13T201548' },
			}),
		);
		const card = page.querySelector('[data-role="admin-alerts"]');
		expect(card?.querySelector('h3')?.textContent).toBe('Email alerts');
		expect(card?.querySelector('[data-role="admin-alerts-recipients"]')?.textContent).toBe(
			'1',
		);
		expect(card?.textContent).toContain('Checked every 15 minutes');
		expect(page.querySelector('[data-role="admin-restore-ok"]')?.textContent).toContain(
			'the backup 2026-12-13T201548 was restored apart',
		);
	});

	it('warns when no administrator has a confirmed address', async () => {
		const page = await show(overviewWith({ alerts: { recipients: 0 } }));
		expect(page.querySelector('[data-role="admin-alerts-none"]')).toBeTruthy();
	});

	it('says a restore check failed', async () => {
		const page = await show(
			overviewWith({
				alerts: { recipients: 1 },
				restore: { time: Date.now(), ok: false, error: 'data.tar.gz is damaged', backup: 'x' },
			}),
		);
		expect(page.querySelector('[data-role="admin-restore-failed"]')?.textContent).toContain(
			'data.tar.gz is damaged',
		);
	});

	it('shows the last refresh of the images, and a new year of TeX Live', async () => {
		const page = await show(
			overviewWith({
				alerts: { recipients: 1 },
				images: {
					time: Date.now(),
					ok: true,
					error: '',
					rolledBack: false,
					texlive: 2026,
					newTexlive: 2027,
				},
			}),
		);
		expect(page.querySelector('[data-role="admin-images-time"]')).toBeTruthy();
		expect(page.querySelector('[data-role="admin-images-texlive"]')?.textContent).toContain(
			'TeX Live 2027 is out: the main server stays on 2026',
		);
		expect(page.querySelector('[data-role="admin-images-failed"]')).toBeNull();
	});

	it('says a refresh of the images failed and was undone', async () => {
		const page = await show(
			overviewWith({
				images: {
					time: Date.now(),
					ok: false,
					error: 'the build failed',
					rolledBack: true,
					texlive: 2026,
					newTexlive: null,
				},
			}),
		);
		const message = page.querySelector('[data-role="admin-images-failed"]')?.textContent;
		expect(message).toContain('the build failed');
		expect(message).toContain('The previous images run again.');
	});

	it('shows no alerts card for an older server', async () => {
		const page = await show(overviewWith({}));
		expect(page.querySelector('[data-role="admin-alerts"]')).toBeNull();
	});
});
