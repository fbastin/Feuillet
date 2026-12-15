// src/hooks/useInvitation.ts
// What the personal invitation in the page's address says (#invite:<token>),
// asked of the server once per link: who invites, to which project, as
// what, and the address it was mailed to. The sign-in page tells it, and
// the sign-up form fills that address in.
import { useEffect, useState } from 'react';

import {
	type InvitationInfo,
	accountSyncService,
} from '../services/AccountSyncService';
import { inviteOf } from '../utils/urlUtils';

export type Invitation = InvitationInfo | 'expired' | 'unknown' | null;

const asked = new Map<string, Promise<Invitation>>();

const ask = (invite: string): Promise<Invitation> => {
	let answer = asked.get(invite);
	if (!answer) {
		answer = accountSyncService.invitation(invite);
		asked.set(invite, answer);
	}
	return answer;
};

/** The invitation in the address, and what it says once the server told:
 * null before, or when there is none or the server does not tell. */
export function useInvitation(): {
	invite: string | null;
	invitation: Invitation;
} {
	const [invite, setInvite] = useState(() => inviteOf(window.location.hash));
	const [invitation, setInvitation] = useState<Invitation>(null);

	useEffect(() => {
		const update = () => setInvite(inviteOf(window.location.hash));
		window.addEventListener('hashchange', update);
		return () => window.removeEventListener('hashchange', update);
	}, []);

	useEffect(() => {
		setInvitation(null);
		if (!invite) return;
		let current = true;
		void ask(invite).then((answer) => {
			if (current) setInvitation(answer);
		});
		return () => {
			current = false;
		};
	}, [invite]);

	return { invite, invitation };
}
