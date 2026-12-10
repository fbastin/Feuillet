// src/utils/profileName.ts
// The name one gives oneself in the profile, as Overleaf's first and last
// names: it follows the account (accountPreferences.ts), and the emails
// Feuillet sends name one by it rather than by one's username. The server
// shows none that reads as an address or a link, since whoever one invites
// reads it (server/collab/accounts.js, LINK_LIKE): the profile says so first.

export const MAX_PROFILE_NAME_CHARS = 100;

const LINK_LIKE = /[@<>/\\:]|www\.|\.\p{L}{2,}(?=\s|$)/iu;

// Line breaks and other controls, which become spaces.
// biome-ignore lint/suspicious/noControlCharactersInRegex: the controls are what it finds.
const CONTROLS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;

/** The name as kept: one line, without spaces around it. */
export const cleanProfileName = (raw: string): string =>
	raw.replace(CONTROLS, ' ').replace(/\s+/g, ' ').trim();

/** Why the emails could not show this name, or null. */
export const profileNameProblem = (name: string): 'too_long' | 'link' | null =>
	name.length > MAX_PROFILE_NAME_CHARS
		? 'too_long'
		: LINK_LIKE.test(name)
			? 'link'
			: null;

/** The name of this user's profile, if the emails can show it, or null. */
export const profileNameOf = (user: { name?: string }): string | null => {
	const name = cleanProfileName(user.name ?? '');
	return name && !profileNameProblem(name) ? name : null;
};

/** How the emails name this user: the name of the profile, or the username. */
export const displayNameOf = (user: {
	username: string;
	name?: string;
}): string => profileNameOf(user) ?? user.username;
