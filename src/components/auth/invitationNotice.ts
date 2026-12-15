// src/components/auth/invitationNotice.ts
import { t } from '@/i18n';
import type { Invitation } from '../../hooks/useInvitation';

/** What the page tells of an invitation in its address, as its email does
 * when the server told what it says. */
export const invitationNotice = (invitation: Invitation): string => {
	if (invitation === 'expired') {
		return t('This invitation has expired. Ask for a new one.');
	}
	if (invitation === 'unknown') {
		return t('This invitation was already used or taken back.');
	}
	if (invitation?.name && invitation.inviter) {
		const names = { inviter: invitation.inviter, project: invitation.name };
		return invitation.role === 'reviewer'
			? t(
					'{inviter} invites you to review the project "{project}": to comment on it and suggest changes. Sign in, or create an account, to join it.',
					names,
				)
			: invitation.role === 'reader'
				? t(
						'{inviter} invites you to read the project "{project}". Sign in, or create an account, to join it.',
						names,
					)
				: t(
						'{inviter} invites you to edit the project "{project}". Sign in, or create an account, to join it.',
						names,
					);
	}
	return t(
		'You were invited to work on a project. Sign in, or create an account, to join it.',
	);
};
