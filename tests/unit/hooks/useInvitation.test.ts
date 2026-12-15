// The invitation in the page's address (#invite:<token>): what the sign-in
// page tells of it, once the server said what it says, as its email does.
import { act, renderHook, waitFor } from '@testing-library/react';

import '@/i18n';
import { invitationNotice } from '@/components/auth/invitationNotice';
import { useInvitation } from '@/hooks/useInvitation';
import { accountSyncService } from '@/services/AccountSyncService';

const TOKEN = 'ab'.repeat(24);
const OTHER = 'cd'.repeat(24);

describe('an invitation link', () => {
	afterEach(() => {
		jest.restoreAllMocks();
		window.location.hash = '';
	});

	it('says who invites to what, by the role', () => {
		const invitation = {
			name: 'Thèse',
			inviter: 'Ada Lovelace',
			email: 'camille@example.org',
		};
		expect(invitationNotice({ ...invitation, role: 'reviewer' })).toBe(
			'Ada Lovelace invites you to review the project "Thèse": to comment on it and suggest changes. Sign in, or create an account, to join it.',
		);
		expect(invitationNotice({ ...invitation, role: 'editor' })).toMatch(
			/^Ada Lovelace invites you to edit the project "Thèse"\./,
		);
		expect(invitationNotice({ ...invitation, role: 'reader' })).toMatch(
			/^Ada Lovelace invites you to read the project "Thèse"\./,
		);
	});

	it('says what it can when the server does not tell, or the link is spent', () => {
		const generic =
			'You were invited to work on a project. Sign in, or create an account, to join it.';
		expect(invitationNotice(null)).toBe(generic);
		expect(
			invitationNotice({ name: '', inviter: 'ada', role: 'editor' }),
		).toBe(generic);
		expect(invitationNotice('expired')).toBe(
			'This invitation has expired. Ask for a new one.',
		);
		expect(invitationNotice('unknown')).toBe(
			'This invitation was already used or taken back.',
		);
	});

	it('asks the server once per link, and follows the address', async () => {
		const ask = jest
			.spyOn(accountSyncService, 'invitation')
			.mockImplementation(async (invite) =>
				invite === TOKEN
					? { name: 'Thèse', inviter: 'ada', role: 'reviewer' }
					: 'expired',
			);
		window.location.hash = `#invite:${TOKEN}`;
		const first = renderHook(() => useInvitation());
		expect(first.result.current.invite).toBe(TOKEN);
		await waitFor(() =>
			expect(first.result.current.invitation).toMatchObject({ name: 'Thèse' }),
		);
		// Another part of the page asks too: the same answer.
		const second = renderHook(() => useInvitation());
		await waitFor(() =>
			expect(second.result.current.invitation).toMatchObject({ name: 'Thèse' }),
		);
		expect(ask).toHaveBeenCalledTimes(1);

		act(() => {
			window.location.hash = `#invite:${OTHER}`;
			window.dispatchEvent(new HashChangeEvent('hashchange'));
		});
		await waitFor(() => expect(first.result.current.invitation).toBe('expired'));
		expect(first.result.current.invite).toBe(OTHER);

		act(() => {
			window.location.hash = '';
			window.dispatchEvent(new HashChangeEvent('hashchange'));
		});
		await waitFor(() => expect(first.result.current.invite).toBeNull());
		expect(first.result.current.invitation).toBeNull();
	});
});
