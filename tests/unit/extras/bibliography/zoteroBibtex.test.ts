import {
	bibtexToZotero,
	latexToZoteroText,
	readExtra,
	type ZoteroItemData,
	type ZoteroItemSchema,
	zoteroItemType,
	zoteroName,
	zoteroToBibtex,
} from '@extras/bibliography/zotero/zoteroBibtex';

// Zotero's own field and creator lists (api.zotero.org, December 2026).
const SCHEMAS: Record<string, ZoteroItemSchema> = {
	journalArticle: {
		itemType: 'journalArticle',
		fields: new Set([
			'title',
			'abstractNote',
			'publicationTitle',
			'publisher',
			'place',
			'date',
			'volume',
			'issue',
			'section',
			'partNumber',
			'partTitle',
			'pages',
			'series',
			'seriesTitle',
			'seriesText',
			'journalAbbreviation',
			'DOI',
			'citationKey',
			'url',
			'accessDate',
			'PMID',
			'PMCID',
			'ISSN',
			'archive',
			'archiveLocation',
			'shortTitle',
			'language',
			'libraryCatalog',
			'callNumber',
			'rights',
			'extra',
		]),
		creatorTypes: [
			'author',
			'contributor',
			'editor',
			'reviewedAuthor',
			'translator',
		],
	},
	thesis: {
		itemType: 'thesis',
		fields: new Set([
			'title',
			'abstractNote',
			'thesisType',
			'university',
			'place',
			'date',
			'series',
			'seriesNumber',
			'numPages',
			'DOI',
			'ISBN',
			'citationKey',
			'url',
			'accessDate',
			'ISSN',
			'archive',
			'archiveLocation',
			'shortTitle',
			'language',
			'libraryCatalog',
			'callNumber',
			'rights',
			'extra',
		]),
		creatorTypes: ['author', 'contributor'],
	},
	bookSection: {
		itemType: 'bookSection',
		fields: new Set([
			'title',
			'abstractNote',
			'bookTitle',
			'series',
			'seriesNumber',
			'volume',
			'numberOfVolumes',
			'edition',
			'date',
			'publisher',
			'place',
			'originalDate',
			'originalPublisher',
			'originalPlace',
			'format',
			'pages',
			'ISBN',
			'DOI',
			'citationKey',
			'url',
			'accessDate',
			'ISSN',
			'archive',
			'archiveLocation',
			'shortTitle',
			'language',
			'libraryCatalog',
			'callNumber',
			'rights',
			'extra',
		]),
		creatorTypes: [
			'author',
			'bookAuthor',
			'contributor',
			'editor',
			'seriesEditor',
			'translator',
		],
	},
};

/** An entry sent to Zotero, then read back as Zotero would give it. */
const roundTrip = (entry: {
	key: string;
	type: string;
	fields: Record<string, string>;
}) => {
	const item = bibtexToZotero(
		entry,
		SCHEMAS[zoteroItemType(entry.type)] as ZoteroItemSchema,
	);
	return zoteroToBibtex(item as unknown as ZoteroItemData);
};

describe('latexToZoteroText', () => {
	it('writes accents and letters as characters', () => {
		expect(latexToZoteroText('K{\\"o}rper')).toBe('Körper');
		expect(latexToZoteroText("{\\'E}cole")).toBe('École');
		expect(latexToZoteroText('Stra\\ss e')).toBe('Straße');
		expect(latexToZoteroText('\\c{c}a, \\v{S}koda')).toBe('ça, Škoda');
		expect(latexToZoteroText('na\\"{\\i}ve')).toBe('naïve');
		expect(latexToZoteroText('Smith \\& Jones, 50\\%')).toBe(
			'Smith & Jones, 50%',
		);
		expect(latexToZoteroText('A~B')).toBe('A\u00a0B');
		expect(latexToZoteroText('a \\~{} b')).toBe('a ~ b');
		expect(latexToZoteroText('1990--2000 --- end')).toBe('1990–2000 — end');
		expect(latexToZoteroText('``quoted\'\'')).toBe('“quoted”');
		expect(latexToZoteroText('The {\\TeX}book')).toBe('The TeXbook');
	});

	it('keeps math as written', () => {
		expect(latexToZoteroText('The $\\alpha$-stable law')).toBe(
			'The $\\alpha$-stable law',
		);
	});

	it('gives titles Zotero rich text, and keeps protected case', () => {
		expect(
			latexToZoteroText('Notes on the {Analytical Engine} by {\\"O}', true),
		).toBe('Notes on the <span class="nocase">Analytical Engine</span> by Ö');
		expect(latexToZoteroText('\\emph{In vivo} study of {DNA}', true)).toBe(
			'<i>In vivo</i> study of <span class="nocase">DNA</span>',
		);
		expect(latexToZoteroText('{\\em Nota} bene', true)).toBe('<i>Nota</i> bene');
		expect(latexToZoteroText('H\\textsubscript{2}O', true)).toBe('H<sub>2</sub>O');
		// Without rich text, only the words.
		expect(latexToZoteroText('\\emph{In vivo} {DNA}')).toBe('In vivo DNA');
	});

	it('reads links as their address', () => {
		expect(latexToZoteroText('\\url{https://x.org/a_b}')).toBe(
			'https://x.org/a_b',
		);
		expect(latexToZoteroText('\\href{https://x.org}{the site}')).toBe(
			'the site',
		);
	});
});

describe('zoteroName', () => {
	it('reads the ways BibTeX writes names', () => {
		expect(zoteroName('Lovelace, Ada')).toEqual({
			lastName: 'Lovelace',
			firstName: 'Ada',
		});
		expect(zoteroName('Ada Lovelace')).toEqual({
			firstName: 'Ada',
			lastName: 'Lovelace',
		});
		expect(zoteroName('Ludwig van Beethoven')).toEqual({
			firstName: 'Ludwig',
			lastName: 'van Beethoven',
		});
		expect(zoteroName('G{\\"o}del, Kurt')).toEqual({
			lastName: 'Gödel',
			firstName: 'Kurt',
		});
		expect(zoteroName('Smith, Jr, John')).toEqual({
			lastName: 'Smith, Jr',
			firstName: 'John',
		});
		expect(zoteroName('{World Health Organization}')).toEqual({
			name: 'World Health Organization',
		});
		expect(zoteroName('Plato')).toEqual({ lastName: 'Plato', firstName: '' });
	});
});

describe('bibtexToZotero', () => {
	const article = {
		key: 'lovelace1843',
		type: 'article',
		fields: {
			title: 'Notes on the {Analytical Engine}',
			author: 'Lovelace, Ada and Menabrea, Luigi F.',
			journal: 'Scientific Memoirs',
			year: '1843',
			month: 'mar',
			volume: '3',
			number: '2',
			pages: '666--731',
			doi: 'https://doi.org/10.1000/xyz',
			keywords: 'history, computing',
			note: 'Translated by {A. A. L.}',
			'remote-id': 'OLDKEY',
		},
	};

	it('fills the fields Zotero has for the type', () => {
		const item = bibtexToZotero(article, SCHEMAS.journalArticle);
		expect(item).toEqual({
			itemType: 'journalArticle',
			title: 'Notes on the <span class="nocase">Analytical Engine</span>',
			creators: [
				{ creatorType: 'author', lastName: 'Lovelace', firstName: 'Ada' },
				{ creatorType: 'author', lastName: 'Menabrea', firstName: 'Luigi F.' },
			],
			date: '1843-03',
			publicationTitle: 'Scientific Memoirs',
			volume: '3',
			issue: '2',
			pages: '666-731',
			DOI: '10.1000/xyz',
			tags: [{ tag: 'history' }, { tag: 'computing' }],
			citationKey: 'lovelace1843',
			extra: 'tex.note: Translated by {A. A. L.}',
		});
	});

	it('gives a thesis its kind, and a creator the type it allows', () => {
		const item = bibtexToZotero(
			{
				key: 'doe2020',
				type: 'phdthesis',
				fields: {
					title: 'A thesis',
					author: 'Doe, Jane',
					editor: 'Roe, Rick',
					school: 'Universit{\\\'e} de Montr{\\\'e}al',
					year: '2020',
					month: 'juillet',
				},
			},
			SCHEMAS.thesis,
		);
		expect(item.thesisType).toBe('PhD thesis');
		expect(item.university).toBe('Université de Montréal');
		expect(item.date).toBe('2020-07');
		expect(item.creators).toEqual([
			{ creatorType: 'author', lastName: 'Doe', firstName: 'Jane' },
			{ creatorType: 'contributor', lastName: 'Roe', firstName: 'Rick' },
		]);
		expect(item.extra).toBeUndefined();
	});

	it('keeps in Extra what Zotero has no field for', () => {
		const item = bibtexToZotero(
			{
				key: 'k',
				type: 'inbook',
				fields: {
					title: 'Chapter',
					booktitle: 'The Book',
					chapter: '3',
					crossref: 'thebook',
				},
			},
			SCHEMAS.bookSection,
		);
		expect(item.bookTitle).toBe('The Book');
		expect(item.extra).toBe(
			'tex.entrytype: inbook\ntex.chapter: 3\ntex.crossref: thebook',
		);
	});

	it('says the key in Extra for a type without citationKey', () => {
		const schema = {
			...SCHEMAS.thesis,
			fields: new Set(['title', 'extra']),
		};
		const item = bibtexToZotero(
			{ key: 'doe2020', type: 'phdthesis', fields: { title: 'T' } },
			schema,
		);
		expect(item.extra).toBe('Citation Key: doe2020');
	});
});

describe('zoteroToBibtex', () => {
	it('reads Zotero items as BibTeX, in LaTeX', () => {
		const entry = zoteroToBibtex(
			{
				itemType: 'journalArticle',
				title: 'R&D on <i>E. coli</i> and <span class="nocase">DNA</span>',
				creators: [
					{ creatorType: 'author', lastName: 'Smith', firstName: 'Ann' },
					{ creatorType: 'author', name: 'World Health Organization' },
				],
				date: 'March 2001',
				publicationTitle: 'Nature',
				pages: '10-20',
				citationKey: '',
				extra: 'PMID: 123\ntex.note: In press',
				tags: [{ tag: 'biology' }, { tag: 'Auto tag', type: 1 }],
			},
			['To read'],
		);
		expect(entry).toEqual({
			key: null,
			type: 'article',
			fields: {
				title: 'R\\&D on \\emph{E. coli} and {DNA}',
				author: 'Smith, Ann and {World Health Organization}',
				year: '2001',
				month: 'mar',
				journal: 'Nature',
				pages: '10--20',
				keywords: 'biology',
				groups: 'To read',
				note: 'In press',
			},
		});
	});

	it('takes the key Zotero keeps, in its field or in Extra', () => {
		expect(
			zoteroToBibtex({ itemType: 'book', citationKey: 'knuth1984' }).key,
		).toBe('knuth1984');
		expect(
			zoteroToBibtex({ itemType: 'book', extra: 'Citation Key: knuth84' }).key,
		).toBe('knuth84');
		expect(readExtra('tex.Chapter: 3\nbiblatex.addendum: x')).toEqual({
			citationKey: undefined,
			fields: { chapter: '3', addendum: 'x' },
		});
	});
});

describe('an entry sent to Zotero and read back', () => {
	it('says what it said', () => {
		const back = roundTrip({
			key: 'lovelace1843',
			type: 'article',
			fields: {
				title: 'Notes on the {Analytical Engine}: {\\"U}ber \\emph{alles}',
				author: 'Lovelace, Ada and {Royal Society}',
				journal: 'Scientific Memoirs',
				year: '1843',
				month: 'mar',
				volume: '3',
				number: '2',
				pages: '666--731',
				doi: '10.1000/xyz',
				keywords: 'history, computing',
				note: 'Translated by {A. A. L.}',
				eprint: '1234.5678',
			},
		});
		expect(back).toEqual({
			key: 'lovelace1843',
			type: 'article',
			fields: {
				title: 'Notes on the {Analytical Engine}: Über \\emph{alles}',
				author: 'Lovelace, Ada and {Royal Society}',
				year: '1843',
				month: 'mar',
				journal: 'Scientific Memoirs',
				volume: '3',
				number: '2',
				pages: '666--731',
				doi: '10.1000/xyz',
				keywords: 'history, computing',
				note: 'Translated by {A. A. L.}',
				eprint: '1234.5678',
			},
		});
	});

	it('keeps its type when Zotero has no such type', () => {
		const back = roundTrip({
			key: 'k',
			type: 'inbook',
			fields: { title: 'Chapter', booktitle: 'The Book', chapter: '3' },
		});
		expect(back.type).toBe('inbook');
		expect(back.fields).toEqual({
			title: 'Chapter',
			booktitle: 'The Book',
			chapter: '3',
		});

		const masters = roundTrip({
			key: 'm',
			type: 'mastersthesis',
			fields: { title: 'T', school: 'HEC Montr{\\\'e}al', year: '2019' },
		});
		expect(masters.type).toBe('mastersthesis');
		expect(masters.fields).toEqual({
			title: 'T',
			school: 'HEC Montréal',
			year: '2019',
		});
	});
});
