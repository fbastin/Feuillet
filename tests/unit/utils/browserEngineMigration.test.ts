// SwiftLaTeX, the former compiler in the browser, is gone
// (src/utils/browserEngineMigration.ts): every kept engine setting that
// names one of its engines gets the same engine of BusyTeX, at each start.
import { moveEnginesToBusyTeX } from '@src/utils/browserEngineMigration';
import { latexEngineOf } from '@src/types/latex';

describe('the move of the browser compiler to BusyTeX', () => {
	beforeEach(() => localStorage.clear());

	it("moves each account's SwiftLaTeX engine to BusyTeX's", () => {
		localStorage.setItem('texlyre-settings', JSON.stringify({ 'latex-engine': 'pdftex', _version: '1.3.9' }));
		localStorage.setItem('texlyre-user-a-settings', JSON.stringify({ 'latex-engine': 'xetex', other: 1 }));
		localStorage.setItem('texlyre-user-b-settings', JSON.stringify({ 'latex-engine': 'busytex-luatex' }));
		localStorage.setItem('texlyre-user-c-properties', JSON.stringify({ 'latex-engine': 'pdftex' }));

		expect(moveEnginesToBusyTeX(localStorage)).toBe(2);
		expect(JSON.parse(localStorage.getItem('texlyre-settings') ?? '{}')).toEqual({
			'latex-engine': 'busytex-pdftex',
			_version: '1.3.9',
		});
		expect(JSON.parse(localStorage.getItem('texlyre-user-a-settings') ?? '{}')).toEqual({
			'latex-engine': 'busytex-xetex',
			other: 1,
		});
		expect(JSON.parse(localStorage.getItem('texlyre-user-b-settings') ?? '{}')['latex-engine']).toBe('busytex-luatex');
		// Properties (a project's choice) are read through latexEngineOf.
		expect(JSON.parse(localStorage.getItem('texlyre-user-c-properties') ?? '{}')['latex-engine']).toBe('pdftex');

		// Come back from the account afterwards: moved again.
		localStorage.setItem('texlyre-user-a-settings', JSON.stringify({ 'latex-engine': 'pdftex' }));
		expect(moveEnginesToBusyTeX(localStorage)).toBe(1);
		expect(JSON.parse(localStorage.getItem('texlyre-user-a-settings') ?? '{}')['latex-engine']).toBe('busytex-pdftex');
	});

	it("reads SwiftLaTeX's engines as BusyTeX's, and nothing else as an engine", () => {
		expect(latexEngineOf('pdftex')).toBe('busytex-pdftex');
		expect(latexEngineOf('xetex')).toBe('busytex-xetex');
		expect(latexEngineOf('busytex-luatex')).toBe('busytex-luatex');
		expect(latexEngineOf('lualatex')).toBeUndefined();
		expect(latexEngineOf(undefined)).toBeUndefined();
	});
});
