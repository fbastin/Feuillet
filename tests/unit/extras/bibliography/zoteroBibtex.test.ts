import {
	bibtexToZotero,
	latexToZoteroText,
	linkedItemType,
	readExtra,
	type ZoteroItemData,
	type ZoteroItemSchema,
	zoteroItemType,
	zoteroName,
	zoteroToBibtex,
	zoteroUpdate,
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

describe('zoteroUpdate', () => {
	// A Zotero copy as Zotero gives it back, with what Zotero adds.
	const copy = (): ZoteroItemData => ({
		key: 'ABCD1234',
		version: 7,
		itemType: 'journalArticle',
		title: 'Notes on the <span class="nocase">Analytical Engine</span>',
		creators: [
			{ creatorType: 'author', lastName: 'Lovelace', firstName: 'Ada' },
			{ creatorType: 'reviewedAuthor', lastName: 'Babbage', firstName: 'C.' },
		],
		date: 'March 15, 1843',
		publicationTitle: 'Scientific Memoirs',
		pages: '666–731',
		abstractNote: 'Written in Zotero.',
		citationKey: '',
		extra: 'PMID: 42\ntex.note: Translated',
		tags: [{ tag: 'history' }, { tag: 'Auto', type: 1 }],
		collections: ['COLL1'],
		relations: {},
		dateAdded: '2026-01-01T00:00:00Z',
		dateModified: '2026-01-02T00:00:00Z',
	});
	const entry = {
		key: 'lovelace1843',
		type: 'article',
		fields: {
			title: 'Notes on the {Analytical Engine}',
			author: 'Lovelace, Ada',
			journal: 'Scientific Memoirs',
			year: '1843',
			month: 'mar',
			pages: '666--731',
			keywords: 'history',
			note: 'Translated',
		},
	};

	it('finds nothing to change in a copy that says the same', () => {
		const update = zoteroUpdate(entry, copy(), SCHEMAS.journalArticle);
		expect(update.changed).toEqual([]);
		// Zotero knows more: what Update would bring.
		expect(update.missing).toEqual(['abstract']);
		// Zotero has no key for it: the entry's rides along.
		expect(update.item.citationKey).toBe('lovelace1843');
	});

	it('changes what the entry changed, and keeps what Zotero knows more', () => {
		const update = zoteroUpdate(
			{
				...entry,
				fields: {
					...entry.fields,
					title: 'Notes on the {Analytical Engine}, revised',
					author: 'Lovelace, Ada and Menabrea, Luigi',
					pages: '666--740',
					keywords: 'history, computing',
					note: 'Translated by A.A.L.',
					eprint: '1234',
				},
			},
			copy(),
			SCHEMAS.journalArticle,
		);
		expect(update.changed.sort()).toEqual(
			['author', 'eprint', 'keywords', 'note', 'pages', 'title'].sort(),
		);
		expect(update.item).toEqual({
			key: 'ABCD1234',
			version: 7,
			itemType: 'journalArticle',
			title:
				'Notes on the <span class="nocase">Analytical Engine</span>, revised',
			creators: [
				{ creatorType: 'author', lastName: 'Lovelace', firstName: 'Ada' },
				{ creatorType: 'author', lastName: 'Menabrea', firstName: 'Luigi' },
				{ creatorType: 'reviewedAuthor', lastName: 'Babbage', firstName: 'C.' },
			],
			date: 'March 15, 1843',
			publicationTitle: 'Scientific Memoirs',
			pages: '666-740',
			abstractNote: 'Written in Zotero.',
			citationKey: 'lovelace1843',
			extra: 'PMID: 42\ntex.note: Translated by A.A.L.\ntex.eprint: 1234',
			tags: [{ tag: 'Auto', type: 1 }, { tag: 'history' }, { tag: 'computing' }],
			collections: ['COLL1'],
			relations: {},
		});
	});

	it("leaves Zotero's names behind « and others »", () => {
		const authors = ['Vaswani', 'Shazeer', 'Parmar'].map((lastName, index) => ({
			creatorType: 'author',
			lastName,
			firstName: ['Ashish', 'Noam', 'Niki'][index],
		}));
		const current = { ...copy(), creators: [...authors, copy().creators![1]] };
		const send = (author: string) =>
			zoteroUpdate(
				{ ...entry, fields: { ...entry.fields, author } },
				current,
				SCHEMAS.journalArticle,
			);

		// It says the same, only less: Update would bring the rest.
		const same = send('Vaswani, Ashish and others');
		expect(same.changed).toEqual([]);
		expect(same.missing).toContain('author');
		expect(same.item.creators).toEqual(current.creators);

		// The names it has are its own; the next ones stay.
		const corrected = send('Vaswani, A. and Shazeer, Noam and others');
		expect(corrected.changed).toEqual(['author']);
		expect(corrected.item.creators).toEqual([
			{ ...authors[0], firstName: 'A.' },
			...current.creators.slice(1),
		]);

		// Without « and others », the list is the entry's.
		expect(send('Vaswani, Ashish').changed).toEqual(['author']);
		expect(send('Vaswani, Ashish').item.creators).toEqual([
			authors[0],
			current.creators[3],
		]);
	});

	it("keeps Extra's lines of fields the entry has not", () => {
		const current = {
			...copy(),
			citationKey: 'lovelace1843',
			extra: 'tex.shortauthor: NASA\nPMID: 42\ntex.note: Translated\nbiblatex.addendum: Kept',
		};
		const same = zoteroUpdate(entry, current, SCHEMAS.journalArticle);
		expect(same.changed).toEqual([]);
		expect(same.missing).toEqual(
			expect.arrayContaining(['shortauthor', 'addendum']),
		);
		expect(same.item.extra).toBe(current.extra);

		const update = zoteroUpdate(
			{ ...entry, fields: { ...entry.fields, note: 'Revised' } },
			current,
			SCHEMAS.journalArticle,
		);
		expect(update.changed).toEqual(['note']);
		expect(update.item.extra).toBe(
			'tex.shortauthor: NASA\nPMID: 42\nbiblatex.addendum: Kept\ntex.note: Revised',
		);

		// The type is always the entry's: a former one goes.
		const typed = { ...current, extra: 'tex.entrytype: online\nPMID: 42' };
		expect(
			zoteroUpdate(entry, typed, SCHEMAS.journalArticle).item.extra,
		).toBe('PMID: 42\ntex.note: Translated');
	});

	it('changes the type when the entry has another', () => {
		const current = copy();
		const changed = {
			key: 'lovelace1843',
			type: 'inproceedings',
			fields: { ...entry.fields, booktitle: 'Proc.' },
		};
		expect(linkedItemType(changed, current)).toBe('conferencePaper');
		expect(linkedItemType(entry, { ...current, itemType: 'magazineArticle' })).toBe(
			'magazineArticle',
		);
		const schema: ZoteroItemSchema = {
			itemType: 'conferencePaper',
			fields: new Set(['title', 'proceedingsTitle', 'date', 'pages', 'extra', 'citationKey']),
			creatorTypes: ['author', 'contributor', 'editor'],
		};
		const update = zoteroUpdate(changed, current, schema);
		expect(update.changed).toContain('type');
		expect(update.item.itemType).toBe('conferencePaper');
		expect(update.item.publicationTitle).toBeUndefined();
		expect(update.item.proceedingsTitle).toBe('Proc.');
	});

	it('finds nothing either way for an entry imported unchanged', () => {
		const items: Array<[ZoteroItemData, ZoteroItemSchema]> = [
			[
				{
					...copy(),
					citationKey: 'lovelace1843',
					DOI: '10.1000/xyz',
					url: 'https://example.org/notes',
					volume: '3',
					issue: '2',
					language: 'en',
					extra: 'PMID: 42\ntex.note: Translated',
				},
				SCHEMAS.journalArticle,
			],
			[
				{
					key: 'THESIS01',
					version: 3,
					itemType: 'thesis',
					title: 'On <i>Things</i>',
					creators: [{ creatorType: 'author', lastName: 'Roy', firstName: 'Léa' }],
					thesisType: 'PhD Thesis',
					university: 'HEC Montréal',
					place: 'Montréal',
					date: '2019',
					citationKey: 'roy2019',
					tags: [],
					collections: [],
					relations: {},
				},
				SCHEMAS.thesis,
			],
			[
				{
					key: 'CHAPTER1',
					version: 5,
					itemType: 'bookSection',
					title: 'A Chapter',
					creators: [
						{ creatorType: 'author', lastName: 'Doe', firstName: 'J.' },
						{ creatorType: 'editor', lastName: 'Poe', firstName: 'E.' },
					],
					bookTitle: 'The Book',
					publisher: 'Pub',
					pages: '1-10',
					date: '2001-05',
					citationKey: 'doe2001',
					tags: [],
					collections: ['COLL1'],
					relations: {},
				},
				SCHEMAS.bookSection,
			],
		];
		for (const [item, schema] of items) {
			const imported = zoteroToBibtex(item, ['A collection']);
			const update = zoteroUpdate(
				{ ...imported, key: imported.key as string },
				item,
				schema,
			);
			expect({ key: item.key, ...update, item: undefined }).toEqual({
				key: item.key,
				changed: [],
				missing: [],
				item: undefined,
			});
		}
	});

	it('takes a key Zotero has as a change', () => {
		const update = zoteroUpdate(
			entry,
			{ ...copy(), citationKey: 'Lovelace1843Note' },
			SCHEMAS.journalArticle,
		);
		expect(update.changed).toEqual(['key']);
	});
});
