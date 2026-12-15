// src/extensions/codemirror/CollaboratorFlashExtension.ts
// A line lit for a moment, so that the eye finds where the editor went: the
// line a collaborator is on, in their color, when one goes to them from
// their avatar; and the line one jumps to, from the PDF, an error, the
// outline, a search result, a comment or a change.
import { type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';

import type { CollaboratorJump } from '../../services/CollaboratorJumpService';
import { collaboratorJumpService } from '../../services/CollaboratorJumpService';

const FLASH_MS = 1800;

const flashLine = StateEffect.define<{
	pos: number;
	color?: string;
	/** Every other flash: another animation, so that a line lit again,
	 * while still lit, starts it anew. */
	again: boolean;
} | null>();

const flashField = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(value, tr) {
		for (const effect of tr.effects) {
			if (!effect.is(flashLine)) continue;
			if (!effect.value) return Decoration.none;
			const { pos, color, again } = effect.value;
			const line = tr.state.doc.lineAt(Math.min(pos, tr.state.doc.length));
			return Decoration.set([
				Decoration.line({
					class: again ? 'cm-line-flash cm-line-flash-again' : 'cm-line-flash',
					...(color ? { attributes: { style: `--line-flash: ${color}` } } : {}),
				}).range(line.from),
			]);
		}
		return value.map(tr.changes);
	},
	provide: (field) => EditorView.decorations.from(field),
});

export const collaboratorFlashExtension: Extension = flashField;

// The latest flash of each editor: an earlier one's end leaves it lit.
const latest = new WeakMap<EditorView, number>();

/**
 * Lights for a moment the line at `pos`, in `color` or else the theme's.
 * Gives whether the editor can.
 */
export function flashLineAt(
	view: EditorView,
	pos: number,
	color?: string,
): boolean {
	if (!view.state.field(flashField, false)) return false;
	const at = Math.max(0, Math.min(pos, view.state.doc.length));
	const flash = (latest.get(view) ?? 0) + 1;
	latest.set(view, flash);
	view.dispatch({
		effects: flashLine.of({ pos: at, color, again: flash % 2 === 0 }),
	});
	window.setTimeout(() => {
		if (
			latest.get(view) === flash &&
			view.dom.isConnected &&
			view.state.field(flashField, false)
		) {
			view.dispatch({ effects: flashLine.of(null) });
		}
	}, FLASH_MS);
	return true;
}

/**
 * Shows a collaborator's cursor: the editor scrolls to it and lights its
 * line. Gives whether it was shown.
 */
export function showCollaborator(
	view: EditorView,
	jump: CollaboratorJump,
	pos: number,
	color: string,
): boolean {
	if (!view.state.field(flashField, false)) return false;
	const at = Math.max(0, Math.min(pos, view.state.doc.length));
	view.dispatch({ effects: EditorView.scrollIntoView(at, { y: 'center' }) });
	flashLineAt(view, at, color);
	collaboratorJumpService.done(jump);
	return true;
}
