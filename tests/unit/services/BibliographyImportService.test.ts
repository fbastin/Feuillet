import {
	linkedBibText,
	updatedBibText,
	withoutOuterGroup,
} from '../../../src/services/BibliographyImportService';

const FILE = `@string{sm = "Scientific Memoirs"}

@article{lovelace1843,
  author  = {Lovelace, Ada},
  title   = {Notes on the {Analytical Engine}},
  journal = sm,
  year    = 1843,
}

% A comment kept as it is.
@book{knuth1984,
  title = {The {\\TeX}book},
  external-id = {OLD},
}
`;

describe('linkedBibText', () => {
	it('adds the link to each entry, and nothing else', () => {
		const text = linkedBibText(FILE, [
			{ entryKey: 'lovelace1843', remoteId: 'ABCD1234' },
			{ entryKey: 'knuth1984', remoteId: 'KNUTH001' },
			{ entryKey: 'missing', remoteId: 'X' },
		]);
		expect(text).toBe(
			FILE.replace(
				'  year    = 1843,\n',
				'  year    = 1843,\n  remote-id = {ABCD1234},\n',
			).replace('external-id = {OLD}', 'external-id = {KNUTH001}'),
		);
	});
});

describe('updatedBibText', () => {
	it('writes the copy as it came, under the key the file gives it', () => {
		const text = updatedBibText(
			linkedBibText(FILE, [{ entryKey: 'lovelace1843', remoteId: 'ABCD1234' }]),
			[
				{
					entryKey: 'Lovelace1843Note',
					rawEntry:
						'@article{Lovelace1843Note,\n  title = {Notes on the {Analytical Engine}},\n  month = mar,\n  remote-id = {ABCD1234}\n}',
					remoteId: 'ABCD1234',
				},
			],
		);
		expect(text).toContain(
			'@article{lovelace1843,\n  title = {Notes on the {Analytical Engine}},\n  month = mar,\n  remote-id = {ABCD1234}\n}',
		);
		expect(text).toContain('@string{sm = "Scientific Memoirs"}');
		expect(text).toContain('% A comment kept as it is.\n@book{knuth1984,');
	});

	it('keeps the name the entry links with', () => {
		const text = updatedBibText(FILE, [
			{
				entryKey: 'knuth1984',
				rawEntry: '@book{Knuth1984TeXb,\n  title = {The TeXbook},\n  remote-id = {KNUTH001}\n}',
				remoteId: 'OLD',
			},
		]);
		expect(text).toContain(
			'@book{knuth1984,\n  title = {The TeXbook},\n  external-id = {OLD},\n}',
		);
	});
});

describe('withoutOuterGroup', () => {
	it('takes off the groups around all of a value, and only those', () => {
		expect(withoutOuterGroup('{Title}')).toBe('Title');
		expect(withoutOuterGroup('{{Title}}')).toBe('Title');
		expect(withoutOuterGroup('Notes on the {Analytical Engine}')).toBe(
			'Notes on the {Analytical Engine}',
		);
		expect(withoutOuterGroup('{DNA} and {RNA}')).toBe('{DNA} and {RNA}');
		expect(withoutOuterGroup('{\\{} braces')).toBe('{\\{} braces');
	});
});
