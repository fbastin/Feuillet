// src/utils/profileName.ts
// The name one gives oneself in the profile, as Overleaf's first and last
// names: it follows the account (accountPreferences.ts), and the emails
// Feuillet sends name one by it rather than by one's username. The server
// shows none that reads as an address or a link, since whoever one invites
// reads it (server/collab/accounts.js, readsAsLink): the profile says so
// first.

export const MAX_PROFILE_NAME_CHARS = 100;

// A dot and two letters or more, whatever follows ("example.com!"), but not
// the initials nor the degrees of a name (J.R.R. Tolkien, M.Sc.).
const LINK_LIKE =
	/[@<>/\\:]|www\.|[\p{L}\p{N}-]{2}\.\p{L}{2,}(?!\p{L})|\.\p{L}{2,}(?![\p{L}.])/iu;

// Read without what one does not see (zero-width characters), and with the
// full-width forms of letters and signs as the usual ones.
const readsAsLink = (name: string): boolean =>
	LINK_LIKE.test(
		name
			.replace(/\p{Default_Ignorable_Code_Point}/gu, '')
			.normalize('NFKC')
			.replace(/\u3002/g, '.'),
	);

// Line breaks and other controls, which become spaces.
// biome-ignore lint/suspicious/noControlCharactersInRegex: the controls are what it finds.
const CONTROLS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;

// Characters that turn or hide text, as those of writing direction: never
// shown. The joiners that Persian and Indic names need stay.
const UNSEEN = /(?![\u200c\u200d])\p{Cf}/gu;

/** The name as kept: one line, without spaces around it. */
export const cleanProfileName = (raw: string): string =>
	raw.replace(CONTROLS, ' ').replace(UNSEEN, '').replace(/\s+/g, ' ').trim();

/** Why the emails could not show this name, or null. */
export const profileNameProblem = (name: string): 'too_long' | 'link' | null =>
	name.length > MAX_PROFILE_NAME_CHARS
		? 'too_long'
		: readsAsLink(name)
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
