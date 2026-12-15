// The line the editor goes to, lit for a moment so that the eye finds it:
// after a jump from the PDF, an error, the outline… (codemirror-goto-line,
// codemirror-goto-char), but not when a tab shows again with its cursor.
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import {
	collaboratorFlashExtension,
	flashLineAt,
} from '@src/extensions/codemirror/CollaboratorFlashExtension';
import { registerEditorEventHandlers } from '@src/hooks/editor/EditorEvents';

const DOC = 'one\ntwo\nthree\nfour';

let view: EditorView;
let cleanup: () => void;

// jsdom measures no text; CodeMirror does when it scrolls.
beforeAll(() => {
	Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
	Range.prototype.getBoundingClientRect = () => new DOMRect();
});

beforeEach(() => {
	jest.useFakeTimers();
	view = new EditorView({
		state: EditorState.create({ doc: DOC, extensions: [collaboratorFlashExtension] }),
		parent: document.body,
	});
	cleanup = registerEditorEventHandlers({ current: view } as never, {
		isViewOnly: false,
		isEditingFile: true,
		currentFileId: 'file-1',
		documentId: undefined,
		enableComments: true,
		saveFileToStorage: jest.fn(),
		saveDocumentToLinkedFile: jest.fn(),
		setShowSaveIndicator: jest.fn(),
	} as never);
});

afterEach(() => {
	cleanup();
	view.destroy();
	jest.useRealTimers();
});

const lit = () =>
	[...view.dom.querySelectorAll('.cm-line.cm-line-flash')].map((line) => ({
		text: line.textContent,
		again: line.classList.contains('cm-line-flash-again'),
	}));

const goto = (name: string, detail: Record<string, unknown>) =>
	document.dispatchEvent(new CustomEvent(name, { detail: { fileId: 'file-1', ...detail } }));

it('lights the line gone to, then not', () => {
	goto('codemirror-goto-line', { line: 3 });
	expect(lit()).toEqual([{ text: 'three', again: false }]);
	jest.advanceTimersByTime(2000);
	expect(lit()).toEqual([]);

	goto('codemirror-goto-char', { position: DOC.indexOf('two') + 1 });
	expect(lit()).toEqual([{ text: 'two', again: true }]);
});

it('starts anew on a line lit again, and a later flash outlasts an earlier one', () => {
	flashLineAt(view, 0);
	jest.advanceTimersByTime(1000);
	flashLineAt(view, 0);
	// Another animation's name: it starts again.
	expect(lit()).toEqual([{ text: 'one', again: true }]);
	jest.advanceTimersByTime(1000);
	// The first flash's end leaves the second one lit.
	expect(lit()).toEqual([{ text: 'one', again: true }]);
	jest.advanceTimersByTime(1000);
	expect(lit()).toEqual([]);
});

it('leaves a tab shown again with its cursor unlit', () => {
	goto('codemirror-goto-char', { position: DOC.indexOf('four'), flash: false });
	expect(view.state.selection.main.head).toBe(DOC.indexOf('four'));
	expect(lit()).toEqual([]);
});
