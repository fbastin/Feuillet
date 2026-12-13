import { undoText } from '@src/utils/versionUndo';

const before = [
	'\\section{Introduction}',
	'Les méthodes de combinaison sont anciennes.',
	'Elles restent utiles.',
	'',
	'\\section{Résultats}',
	'Nous montrons trois résultats.',
	'',
].join('\n');

// The version under undo: a word changed in the second line.
const after = before.replace('sont anciennes', 'sont très anciennes');

describe('undoText', () => {
	it('gives back the text before the version when nothing changed since', () => {
		expect(undoText(after, before, after)).toBe(before);
	});

	it('keeps what changed since in other lines', () => {
		const now = after.replace('trois résultats', 'quatre résultats');
		expect(undoText(now, before, after)).toBe(
			before.replace('trois résultats', 'quatre résultats'),
		);
	});

	// A paragraph is often one line: two people change different words of it.
	it('keeps what changed since in the same line, elsewhere in it', () => {
		const now = after.replace('Les méthodes', 'Ces méthodes');
		expect(undoText(now, before, after)).toBe(
			before.replace('Les méthodes', 'Ces méthodes'),
		);
	});

	it('leaves a text whose changes since meet those of the version', () => {
		const now = after.replace('très anciennes', 'vraiment très anciennes');
		expect(undoText(now, before, after)).toBeNull();
	});

	it('takes back added and removed lines, around lines added since', () => {
		const added = after.replace(
			'Elles restent utiles.\n',
			'Elles restent utiles.\nUne ligne ajoutée.\n',
		);
		const now = added.replace('\\section{Résultats}\n', '\\section{Résultats}\n\\label{sec:res}\n');
		expect(undoText(now, after, added)).toBe(
			after.replace('\\section{Résultats}\n', '\\section{Résultats}\n\\label{sec:res}\n'),
		);
		const removed = before.replace('Elles restent utiles.\n', '');
		expect(undoText(removed, before, removed)).toBe(before);
	});

	it('changes nothing when the version is already undone, or changed nothing', () => {
		expect(undoText(before, before, after)).toBe(before);
		const now = after.replace('trois', 'quatre');
		expect(undoText(now, before, before)).toBe(now);
	});

	// Suggestions are tags in the text: undoing a version that accepted one
	// brings it back, as it was.
	it('brings back the tags of a suggestion the version accepted', () => {
		const suggested =
			"Elles <### review id: r1, user: 'claude' ###>restent très<### /review id: r1 ###> utiles.";
		const withTag = before.replace('Elles restent utiles.', suggested);
		const accepted = before.replace('Elles restent utiles.', 'Elles restent très utiles.');
		const now = accepted.replace('trois', 'quatre');
		expect(undoText(now, withTag, accepted)).toBe(withTag.replace('trois', 'quatre'));
	});
});
