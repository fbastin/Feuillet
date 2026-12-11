import { folderChanges, isFingerprints } from '@src/utils/folderChanges';

describe('folderChanges', () => {
	it('finds the changed, new and removed files, by path', () => {
		expect(
			folderChanges(
				{ 'main.tex': 'a', 'refs.bib': 'b', 'sections/intro.tex': 'c', 'old.tex': 'd' },
				{ 'main.tex': 'a2', 'refs.bib': 'b', 'sections/intro.tex': 'c2', 'new.tex': 'e' },
			),
		).toEqual({
			changed: ['main.tex', 'sections/intro.tex'],
			added: ['new.tex'],
			removed: ['old.tex'],
		});
	});

	it('finds nothing when nothing changed', () => {
		expect(folderChanges({ 'main.tex': 'a' }, { 'main.tex': 'a' })).toEqual({
			changed: [],
			added: [],
			removed: [],
		});
	});

	it('takes a rename for a removal and an addition', () => {
		expect(folderChanges({ 'a.tex': 'x' }, { 'b.tex': 'x' })).toEqual({
			changed: [],
			added: ['b.tex'],
			removed: ['a.tex'],
		});
	});

	it('reads paths like toString as files', () => {
		expect(folderChanges({}, { toString: 'x', constructor: 'y' }).added).toEqual([
			'constructor',
			'toString',
		]);
	});
});

describe('isFingerprints', () => {
	it('accepts a record of strings only', () => {
		expect(isFingerprints({ 'main.tex': 'a' })).toBe(true);
		expect(isFingerprints({})).toBe(true);
		expect(isFingerprints({ 'main.tex': 1 })).toBe(false);
		expect(isFingerprints(['a'])).toBe(false);
		expect(isFingerprints(null)).toBe(false);
	});
});
