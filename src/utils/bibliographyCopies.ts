// src/utils/bibliographyCopies.ts
// Which item of a reference manager is a local entry's copy there. The
// entry's remote-id says so. An entry without one, or whose item has left
// the library (merged with a duplicate, which gives it another id; another
// library chosen), has for copy the item of the same key, if both are the
// same work: the keys made for items that have none (author, year, start of
// the title) are the same for an article and its preprint, or for two papers
// of a year, and changes sent to the wrong one would write over it.
import type { BibEntry } from '../types/bibliography';
import { normalDoi, normalTitle, similarTitles } from './bibDuplicates';

type Described = Pick<BibEntry, 'key' | 'remoteId' | 'fields'>;

const titleOf = ({ fields }: Described): string =>
	normalTitle([fields.title, fields.subtitle].filter(Boolean).join(' '));

/** Whether two entries of the same key are the same work: their DOIs say
 * so, or else their titles, one of which may lack the subtitle. */
function sameWork(entry: Described, item: Described): boolean {
	const mine = normalDoi(entry.fields.doi ?? '');
	const theirs = normalDoi(item.fields.doi ?? '');
	if (mine && theirs) return mine === theirs;
	const [a, b] = [titleOf(entry), titleOf(item)];
	if (!a || !b) return true;
	return similarTitles(a, b) || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}

const compared = (text: string | undefined): string =>
	(text ?? '')
		.replace(/[{}\s]+/g, ' ')
		.trim()
		.toLowerCase();

/** How many fields of the entry the item says the same of. */
const agreement = (entry: Described, item: Described): number =>
	Object.entries(entry.fields).filter(
		([name, text]) =>
			compared(text) !== '' && compared(text) === compared(item.fields[name]),
	).length;

export interface BibliographyCopies {
	/** The item that is this local entry's copy, if there is one. */
	of: (entry: Described) => BibEntry | undefined;
}

/** The items of a reference manager, to find entries' copies among them. */
export function indexCopies(items: BibEntry[]): BibliographyCopies {
	const byId = new Map<string, BibEntry>();
	const byKey = new Map<string, BibEntry[]>();
	for (const item of items) {
		if (item.remoteId && !byId.has(item.remoteId)) {
			byId.set(item.remoteId, item);
		}
		const others = byKey.get(item.key);
		if (others) others.push(item);
		else byKey.set(item.key, [item]);
	}

	return {
		of: (entry) => {
			const linked = entry.remoteId ? byId.get(entry.remoteId) : undefined;
			if (linked) return linked;
			// Several of the same key and work (an article and its preprint):
			// the one that says most of what the entry does.
			let best: BibEntry | undefined;
			let most = -1;
			for (const item of byKey.get(entry.key) ?? []) {
				if (!sameWork(entry, item)) continue;
				const score = agreement(entry, item);
				if (score > most) {
					best = item;
					most = score;
				}
			}
			return best;
		},
	};
}
