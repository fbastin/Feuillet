// The name one gives oneself in the profile, which the emails Feuillet sends
// give rather than one's username (src/utils/profileName.ts); the server
// refuses the same names (tests/unit/server/profileNames.test.ts).
import {
	cleanProfileName,
	displayNameOf,
	profileNameProblem,
} from '../../../src/utils/profileName';

describe('profile names', () => {
	it('keeps one line, without spaces around', () => {
		expect(cleanProfileName('  Fabian\n  Bastin  ')).toBe('Fabian Bastin');
		expect(cleanProfileName('   ')).toBe('');
	});

	it.each(['Fabian Bastin', 'Xuanyu Li', 'Stéphane Côté-Lévesque', 'J. R. R. Tolkien', "Seán O'Brien Jr."])(
		'accepts %s',
		(name) => expect(profileNameProblem(name)).toBeNull(),
	);

	it.each([
		['www.example.org', 'link'],
		['example.com', 'link'],
		['Ada <ada@example.org>', 'link'],
		['https://example.org', 'link'],
		['x'.repeat(101), 'too_long'],
	])('refuses %s', (name, problem) => expect(profileNameProblem(name)).toBe(problem));

	it('names a user by the profile, or else the username', () => {
		expect(displayNameOf({ username: 'bastin', name: ' Fabian Bastin ' })).toBe('Fabian Bastin');
		expect(displayNameOf({ username: 'bastin' })).toBe('bastin');
		expect(displayNameOf({ username: 'bastin', name: 'evil.com' })).toBe('bastin');
	});
});
