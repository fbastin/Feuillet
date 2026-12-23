import type { BibEntry } from '@src/types/bibliography';
import { indexCopies } from '@src/utils/bibliographyCopies';

const item = (remoteId: string, key: string, fields: Record<string, string>): BibEntry => ({
	key,
	remoteId,
	entryType: 'article',
	fields,
	rawEntry: '',
	source: 'external',
});

// A preprint and its article: the keys Feuillet makes for them are the same.
const preprint = item('PREPRINT', 'Knuth1984Lite', {
	title: 'Literate Programming',
	author: 'Knuth, Donald E.',
	year: '1984',
	journal: 'Technical report',
});
const article = item('ARTICLE', 'Knuth1984Lite', {
	title: 'Literate Programming',
	author: 'Knuth, Donald E.',
	year: '1984',
	journal: 'The Computer Journal',
	volume: '27',
});

describe("a local entry's copy in the reference manager", () => {
	const entry = (over: Partial<BibEntry> = {}) => ({
		key: 'Knuth1984Lite',
		fields: article.fields,
		...over,
	});

	it('is the item its remote-id names, wherever it stands in the list', () => {
		for (const items of [
			[preprint, article],
			[article, preprint],
		]) {
			expect(indexCopies(items).of(entry({ remoteId: 'ARTICLE' }))).toBe(article);
			expect(indexCopies(items).of(entry({ remoteId: 'PREPRINT' }))).toBe(preprint);
		}
		// Under whatever key.
		expect(indexCopies([article]).of(entry({ key: 'mine', remoteId: 'ARTICLE' }))).toBe(article);
	});

	it('is, without a remote-id there, the closest item of the same key', () => {
		const copies = indexCopies([preprint, article]);
		expect(copies.of(entry())).toBe(article);
		expect(copies.of(entry({ remoteId: 'MERGED' }))).toBe(article);
		expect(copies.of(entry({ fields: preprint.fields }))).toBe(preprint);
		expect(copies.of(entry({ key: 'other' }))).toBeUndefined();
	});

	it('is never another work of the same key', () => {
		const rates = item('RATES', 'Smith2020Conv', {
			title: 'Convergence rates of stochastic methods',
			year: '2020',
		});
		const smith = {
			key: 'Smith2020Conv',
			remoteId: 'DELETED',
			fields: { title: 'Convergence of the simplex method', year: '2020' },
		};
		expect(indexCopies([rates]).of(smith)).toBeUndefined();
		// The same title, but another DOI.
		const withDoi = (from: BibEntry, doi: string) => ({
			...from,
			fields: { ...from.fields, doi },
		});
		expect(
			indexCopies([withDoi(preprint, '10.1/preprint')]).of(
				entry({ fields: { ...article.fields, doi: 'https://doi.org/10.1/ARTICLE' } }),
			),
		).toBeUndefined();
		expect(
			indexCopies([withDoi(article, '10.1/article')]).of(
				entry({ fields: { doi: 'https://doi.org/10.1/ARTICLE', title: 'Another title' } }),
			)?.remoteId,
		).toBe('ARTICLE');
	});

	it('may differ by LaTeX, a typo or the subtitle', () => {
		const notes = item('NOTES', 'k', {
			title: 'Notes on the {Analytical Engine}: a commentary',
		});
		const of = (fields: Record<string, string>) =>
			indexCopies([notes]).of({ key: 'k', fields })?.remoteId;
		expect(of({ title: 'Notes on the Analytical Engine' })).toBe('NOTES');
		expect(of({ title: 'Notes on the Analytical Engine', subtitle: 'A commentary' })).toBe('NOTES');
		expect(of({ title: 'Notes on the analitical engine: a commentary' })).toBe('NOTES');
		expect(of({ title: 'Sketch of the Analytical Engine' })).toBeUndefined();
	});
});
