// src/utils/versionUndo.ts
// « Undo these changes » of a version, as ColTex and git revert do: what the
// version changed in a text is taken back from the text as it is now, and
// what changed since stays. The three texts are merged by lines; lines that
// both changed are merged again by words, since a LaTeX paragraph is often
// one line, and two people change different words of it. A text whose
// changes meet is left as it is (null).

import { diff3Merge } from 'node-diff3';

// Lines with their line feed, so that the pieces join back as they were.
const lines = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

// Commands, words, runs of spaces and single signs.
const words = (text: string): string[] =>
	text.match(/\\[A-Za-z@]+|[\p{L}\p{N}]+|\s+|[^\s\p{L}\p{N}]/gu) ?? [];

// Beyond this, merging by words takes too long: the passage is left.
const MAX_WORDS = 20_000;

const merge = (
	current: string,
	base: string,
	target: string,
	split: (text: string) => string[],
	refine?: (current: string, base: string, target: string) => string | null,
): string | null => {
	const pieces: string[] = [];
	const regions = diff3Merge(split(current), split(base), split(target), {
		excludeFalseConflicts: true,
	});
	for (const region of regions) {
		if (region.ok) {
			pieces.push(region.ok.join(''));
			continue;
		}
		if (!region.conflict || !refine) return null;
		const { a, o, b } = region.conflict;
		const piece = refine(a.join(''), o.join(''), b.join(''));
		if (piece === null) return null;
		pieces.push(piece);
	}
	return pieces.join('');
};

const mergeWords = (
	current: string,
	base: string,
	target: string,
): string | null =>
	current.length + base.length + target.length > MAX_WORDS * 8
		? null
		: merge(current, base, target, words);

/**
 * The text as it is now, without what a version changed: `before` is the
 * text in the version before it, `after` in that version. Null when what
 * changed since meets what the version changed.
 */
export const undoText = (
	current: string,
	before: string,
	after: string,
): string | null => {
	if (before === after || current === before) return current;
	if (current === after) return before;
	return merge(current, after, before, lines, mergeWords);
};
