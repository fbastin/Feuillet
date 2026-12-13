import {
	compilesElsewhere,
	isConversionInput,
	wordStyle,
	wordTemplate,
} from '@src/utils/wordExport';

describe('The Word export', () => {
	it('takes its styles from the only .docx, or the one named a template', () => {
		expect(wordTemplate(['/main.tex', '/journal.docx'])).toBe('journal.docx');
		expect(
			wordTemplate(['/main.tex', '/notes/commentaires.docx', '/elsevier-template.docx']),
		).toBe('elsevier-template.docx');
		expect(wordTemplate(['/modèle revue.docx', '/relecture.docx'])).toBe('modèle revue.docx');
		// Several, none named so: none, rather than a co-author's notes.
		expect(wordTemplate(['/a.docx', '/b.docx'])).toBeUndefined();
		expect(wordTemplate(['/main.tex'])).toBeUndefined();
		// Word's lock file is no document.
		expect(wordTemplate(['/journal.docx', '/~$journal.docx'])).toBe('journal.docx');
	});

	it('takes the project’s CSL style when it holds one', () => {
		expect(wordStyle(['/main.tex', '/styles/apa.csl'])).toBe('styles/apa.csl');
		expect(wordStyle(['/a.csl', '/b.csl'])).toBeUndefined();
	});

	it('brings the .aux and .bbl along when another year compiled', () => {
		expect(compilesElsewhere('2025')).toBe(true);
		expect(compilesElsewhere('latest')).toBe(false);
		expect(compilesElsewhere(undefined)).toBe(false);
		expect(isConversionInput('chapters/one.aux')).toBe(true);
		expect(isConversionInput('main.bbl')).toBe(true);
		expect(isConversionInput('main.log')).toBe(false);
	});
});
