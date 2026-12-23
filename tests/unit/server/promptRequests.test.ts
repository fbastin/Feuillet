/**
 * @jest-environment node
 */
// Requests to assistants (\prompt, feuillet.sty) through the connector
// (server/collab/mcp.js): listed for the assistant they are for, answered
// with a suggestion that replaces them; and answered from Feuillet itself
// by Claude through the API (server/collab/promptRunner.js), here with a
// stand-in for Anthropic's client.
import http from 'node:http';
import type { AddressInfo } from 'node:net';

const { createMcp } = require('../../../server/collab/mcp.js');
const { createPromptRunner, echoed } = require('../../../server/collab/promptRunner.js');
const { annotationsOf, cleanView, scanAll } = require('../../../server/collab/annotations.js');
const { requestsOf } = require('../../../server/collab/prompts.js');

const MAIN = [
	'\\documentclass{article}',
	'\\usepackage{feuillet}',
	'\\begin{document}',
	'\\section{Introduction}',
	'Some text. \\prompt{Write one sentence on fluids.}',
	'',
	'\\prompt[codex]{For another assistant.}',
	'\\end{document}',
].join('\n');

const account = {
	id: 'a1',
	username: 'ada',
	projects: [{ id: 'p1', name: 'Notes', type: 'latex' }],
};

// A stand-in for the TeX Live server: \SI is undefined, as without
// siunitx; the main file's text is kept for the test to read.
const fakeCompiler = (compiled: string[] = []) => ({
	compile: async ({ files }: { files: Array<{ path: string; bytes: Buffer }> }) => {
		const text = files.find((file) => file.path === '/main.tex')?.bytes.toString('utf8') ?? '';
		compiled.push(text);
		const lines = text.split('\n');
		const errors = lines.flatMap((line, index) =>
			line.includes('\\SI{') ? ['! Undefined control sequence.', `l.${index + 1} ${line.slice(0, line.indexOf('\\SI') + 3)}`, ''] : [],
		);
		const log = ['This is pdfTeX, Version 3.141592653-2.6-1.40.26 (TeX Live 2024)', '(./main.tex', ...errors, ')', 'Output written on main.pdf (1 page, 1234 bytes).'].join('\n');
		return { status: errors.length ? 1 : 0, log, pdf: Buffer.from('%PDF') };
	},
});

// One project, its main.tex a shared document.
const setUp = (initial = MAIN, compiler: unknown = null) => {
	const doc = { text: initial };
	const ytext = {
		toString: () => doc.text,
		delete: (at: number, length: number) => {
			doc.text = doc.text.slice(0, at) + doc.text.slice(at + length);
		},
		insert: (at: number, value: string) => {
			doc.text = doc.text.slice(0, at) + value + doc.text.slice(at);
		},
	};
	const mcp = createMcp({
		oauth: { authenticate: () => ({}), challenge: () => 'Bearer' },
		shares: {
			accessOf: (_account: string, id: string) =>
				id === 'p1' ? { project: 'p1', role: 'owner', access: 'edit' } : null,
		},
		files: {
			manifest: async () => new Map([['/main.tex', { id: 'f1', documentId: 'd1' }]]),
			settings: async () => ({ metadata: {} }),
			read: async () => ({ text: doc.text, document: true }),
			changeDocument: async (_project: string, _document: string, change: (y: typeof ytext) => unknown) =>
				change(ytext),
		},
		history: { record: () => {} },
		compiler,
		log: () => {},
	});
	const context = (clientName = 'Claude') => ({ account, username: 'ada', clientName });
	const call = async (name: string, args: Record<string, unknown>, clientName?: string) => {
		const result = await mcp.local.call(name, args, context(clientName));
		return { text: result.content[0].text as string, isError: result.isError as boolean };
	};
	return { doc, mcp, call };
};

const idOf = (text: string, wanted: string) =>
	requestsOf('/main.tex', cleanView(text).text).find((request: { text: string }) => request.text === wanted).id;

describe('requests to assistants, through the connector', () => {
	it('lists the requests for the assistant that asks, and leaves out the others', async () => {
		const { call } = setUp();
		const listed = await call('list_requests', { project: 'p1' });
		expect(listed.isError).toBe(false);
		expect(listed.text).toMatch(/^1 request for you in “Notes”:/);
		expect(listed.text).toContain('/main.tex, line 5, in “Introduction”, for any assistant.');
		expect(listed.text).toContain('Request: Write one sentence on fluids.');
		expect(listed.text).toContain('Left out, for other assistants: 1 for “codex”.');
		const codex = await call('list_requests', { project: 'p1' }, 'Codex');
		expect(codex.text).toMatch(/^2 requests for you/);
	});

	it('answers a request with one suggestion that replaces it, and a note', async () => {
		const { doc, call } = setUp();
		const id = idOf(doc.text, 'Write one sentence on fluids.');
		const answered = await call('answer_request', {
			project: 'p1',
			id,
			answer: 'Fluids flow.',
			note: 'Kept it short.',
		});
		expect(answered.isError).toBe(false);
		expect(answered.text).toMatch(/^Answered the request of \/main\.tex \(line 5\) with a suggestion and a note/);
		// As collaborators read it, the answer in place of the request.
		expect(cleanView(doc.text).text).toContain('Some text. Fluids flow.\n');
		const [review] = scanAll(doc.text).filter((match: { kind: string }) => match.kind === 'review');
		expect(review.openTagContent).toContain(
			`original: '${Buffer.from('\\prompt{Write one sentence on fluids.}').toString('base64')}'`,
		);
		expect(review.openTagContent).toMatch(/user: Claude \(ada\)/);
		expect(review.openTagContent).toMatch(/responses: \[<#### response/);
		// Answered, it is no longer listed.
		expect((await call('list_requests', { project: 'p1' })).text).toMatch(/^No request for you/);
	});

	it('refuses to answer a request for another assistant, or one that is gone', async () => {
		const { doc, call } = setUp();
		const codex = await call('answer_request', { project: 'p1', id: idOf(doc.text, 'For another assistant.'), answer: 'x' });
		expect(codex.isError).toBe(true);
		expect(codex.text).toMatch(/is for “codex”, not for you/);
		const gone = await call('answer_request', { project: 'p1', id: 'nope', answer: 'x' });
		expect(gone.isError).toBe(true);
		expect(gone.text).toMatch(/Call list_requests again/);
	});

	it('tells when the project does not load feuillet.sty, or has its own \\prompt', async () => {
		const { call } = setUp('\\newcommand{\\prompt}[1]{#1}\n\\prompt{a shell}\n\\feuilletprompt{Do this.}');
		const listed = await call('list_requests', { project: 'p1' });
		expect(listed.text).toMatch(/^1 request for you/);
		expect(listed.text).toContain('Request: Do this.');
		expect(listed.text).toContain('defines a \\prompt of its own');
		expect(listed.text).toContain('does not load feuillet.sty');
	});
});

describe('requests to assistants, answered through the API', () => {
	// A stand-in for Anthropic's client: the replies it is given, in turn.
	class AuthenticationError extends Error {}
	const Anthropic = {
		AuthenticationError,
		PermissionDeniedError: class extends Error {},
		NotFoundError: class extends Error {},
		RateLimitError: class extends Error {},
		APIError: class extends Error {},
	};
	const scripted = (replies: Array<unknown | (() => unknown)>, sent: unknown[]) => () => ({
		Anthropic,
		client: {
			beta: {
				messages: {
					stream: (params: { messages: unknown[] }) => {
						sent.push(structuredClone(params));
						const next = replies.shift();
						return {
							finalMessage: async () => {
								if (next instanceof Error) throw next;
								return typeof next === 'function' ? next() : next;
							},
						};
					},
				},
			},
		},
	});

	const serve = async (runner: { handle: (req: http.IncomingMessage, res: http.ServerResponse, url: string) => void }) => {
		const server = http.createServer((req, res) => runner.handle(req, res, (req.url ?? '').split('?')[0]));
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		const request = async (method: string, path: string, body?: unknown) => {
			const response = await fetch(`${base}${path}`, {
				method,
				headers: body ? { 'Content-Type': 'application/json' } : {},
				body: body ? JSON.stringify(body) : undefined,
			});
			return { status: response.status, json: await response.json() };
		};
		return { server, request };
	};
	const accounts = { identify: async () => 'a1', accountById: () => account };
	const waitFor = async (request: (method: string, path: string) => Promise<{ json: { state: string } }>, id: string) => {
		for (let tries = 0; tries < 100; tries++) {
			const { json } = await request('GET', `/prompts/run?id=${id}`);
			if (json.state !== 'running') return json;
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		throw new Error('the run did not end');
	};

	it('lists the requests, then answers them with the tools, on that project alone', async () => {
		const { doc, mcp } = setUp();
		const id = idOf(doc.text, 'Write one sentence on fluids.');
		const sent: Array<{ model: string; tools: Array<{ name: string }>; system: string; fallbacks?: string; betas?: string[] }> = [];
		const runner = createPromptRunner({
			accounts,
			connector: mcp.local,
			log: () => {},
			makeClient: scripted(
				[
					{
						stop_reason: 'tool_use',
						content: [{ type: 'tool_use', id: 't1', name: 'list_requests', input: { project: 'elsewhere' } }],
						usage: { input_tokens: 100, output_tokens: 10 },
					},
					{
						stop_reason: 'tool_use',
						content: [
							{ type: 'text', text: 'Answering.' },
							{ type: 'tool_use', id: 't2', name: 'answer_request', input: { project: 'p2', id, answer: 'Fluids flow.' } },
						],
						usage: { input_tokens: 20, cache_read_input_tokens: 100, output_tokens: 10 },
					},
					{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Answered one request.' }], usage: { input_tokens: 5, output_tokens: 5 } },
				],
				sent,
			),
		});
		const { server, request } = await serve(runner);
		try {
			const listed = await request('GET', '/prompts/requests?project=p1');
			expect(listed.json.requests.map((entry: { text: string; agent: string }) => [entry.text, entry.agent])).toEqual([
				['Write one sentence on fluids.', ''],
				['For another assistant.', 'codex'],
			]);
			const started = await request('POST', '/prompts/run', { project: 'p1', key: 'sk-ant-api03-0123456789abcdef' });
			expect(started.status).toBe(202);
			const run = await waitFor(request, started.json.run);
			expect(run).toEqual(
				expect.objectContaining({
					state: 'done',
					model: 'claude-opus-5-5',
					requests: 1,
					answered: 1,
					turns: 3,
					tokens: { input: 225, output: 25 },
					summary: 'Answered one request.',
				}),
			);
			expect(cleanView(doc.text).text).toContain('Some text. Fluids flow.\n');
			// The tools of the connector, the system prompt naming the project,
			// fallbacks on, and the tool results sent back.
			expect(sent[0].tools.map((tool) => tool.name)).toEqual(
				expect.arrayContaining(['list_requests', 'answer_request', 'read_file', 'compile']),
			);
			expect(sent[0].system).toContain('(id p1)');
			expect(sent[0].fallbacks).toBe('default');
			expect(sent[0].betas).toEqual(['server-side-fallback-2026-07-01']);
			const second = sent[1] as unknown as { messages: Array<{ role: string; content: Array<{ type: string; content?: string }> }> };
			expect(second.messages[2].content[0]).toEqual(
				expect.objectContaining({ type: 'tool_result', content: expect.stringMatching(/^1 request for you in “Notes”/) }),
			);
			// Nothing left for this run's assistant.
			expect((await request('POST', '/prompts/run', { project: 'p1', key: 'sk-ant-api03-0123456789abcdef' })).json).toEqual({ run: null });
		} finally {
			await new Promise((resolve) => server.close(resolve));
		}
	});

	// The run's one answer, then its last words.
	const answering = (id: string, answer: string) => [
		{
			stop_reason: 'tool_use',
			content: [{ type: 'tool_use', id: 't1', name: 'answer_request', input: { project: 'p1', id, answer } }],
			usage: { input_tokens: 10, output_tokens: 10 },
		},
		{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }], usage: { input_tokens: 5, output_tokens: 5 } },
	];

	it('compiles its suggestions, and says in its thread which one brings errors', async () => {
		const compiled: string[] = [];
		const { doc, mcp } = setUp(MAIN, fakeCompiler(compiled));
		const id = idOf(doc.text, 'Write one sentence on fluids.');
		const runner = createPromptRunner({
			accounts,
			connector: mcp.local,
			log: () => {},
			makeClient: scripted(answering(id, 'Fluids flow at \\SI{3}{m/s}.'), []),
		});
		const { server, request } = await serve(runner);
		try {
			const started = await request('POST', '/prompts/run', {
				project: 'p1',
				key: 'sk-ant-api03-0123456789abcdef',
				language: 'fr-CA',
			});
			const run = await waitFor(request, started.json.run);
			expect(run).toEqual(expect.objectContaining({ state: 'done', answered: 1, check: { errors: 1, flagged: 1 } }));
			// As it was, with the suggestion, and without it.
			expect(compiled).toHaveLength(3);
			expect(compiled[1]).toContain('\\SI{3}');
			expect(compiled[2]).toContain('\\prompt{Write one sentence on fluids.}');
			const [suggestion] = annotationsOf(doc.text).filter((note: { kind: string }) => note.kind === 'review');
			expect(suggestion.text).toBe('Fluids flow at \\SI{3}{m/s}.');
			expect(suggestion.responses).toHaveLength(1);
			expect(suggestion.responses[0].content).toBe(
				[
					"Vérification : avec cette suggestion, la compilation donne une erreur que le projet n'avait pas.",
					'- Undefined control sequence. (ligne 5)',
				].join('\n'),
			);
		} finally {
			await new Promise((resolve) => server.close(resolve));
		}
	});

	it('leaves alone the suggestions that compile, and errors the project had', async () => {
		const compiled: string[] = [];
		const { doc, mcp } = setUp(MAIN.replace('\\section{Introduction}', '\\section{At \\SI{1}{s}}'), fakeCompiler(compiled));
		const id = idOf(doc.text, 'Write one sentence on fluids.');
		const runner = createPromptRunner({
			accounts,
			connector: mcp.local,
			log: () => {},
			makeClient: scripted(answering(id, 'Fluids flow.'), []),
		});
		const { server, request } = await serve(runner);
		try {
			const started = await request('POST', '/prompts/run', { project: 'p1', key: 'sk-ant-api03-0123456789abcdef' });
			const run = await waitFor(request, started.json.run);
			expect(run).toEqual(expect.objectContaining({ state: 'done', check: { errors: 0, flagged: 0 } }));
			expect(compiled).toHaveLength(2);
			const [suggestion] = annotationsOf(doc.text).filter((note: { kind: string }) => note.kind === 'review');
			expect(suggestion.responses).toEqual([]);
		} finally {
			await new Promise((resolve) => server.close(resolve));
		}
	});

	describe('when the TeX Live server refuses a compile, or is slow', () => {
		// What a busy server answers, and one that stops a compile.
		const BUSY = { status: 1, log: 'The TeX Live server is busy. Try again in a moment.', pdf: null };
		const CUT = {
			status: 1,
			log: [
				'$ pdflatex main.tex (latexmk)',
				'LOG:',
				'This is pdfTeX, Version 3.141592653-2.6-1.40.26 (TeX Live 2024)',
				'! Compilation stopped after 240 seconds.',
				'==',
			].join('\n'),
			pdf: null,
		};
		const TWO = MAIN.replace('[codex]{For another assistant.}', '{Write one on solids.}');
		// The fake compiler, refusing the compiles `refused` tells.
		const compilerRefusing = (refused: (text: string, index: number) => unknown) => {
			const compiled: string[] = [];
			const real = fakeCompiler(compiled);
			return {
				compile: async (request: { files: Array<{ path: string; bytes: Buffer }> }) => {
					const outcome = await real.compile(request);
					return refused(compiled[compiled.length - 1], compiled.length - 1) ?? outcome;
				},
			};
		};
		const run = async (compiler: unknown, text: string, answers: Record<string, string>) => {
			const { doc, mcp } = setUp(text, compiler);
			const runner = createPromptRunner({
				accounts,
				connector: mcp.local,
				log: () => {},
				makeClient: scripted(
					[
						{
							stop_reason: 'tool_use',
							content: Object.entries(answers).map(([wanted, answer], index) => ({
								type: 'tool_use',
								id: `t${index}`,
								name: 'answer_request',
								input: { project: 'p1', id: idOf(doc.text, wanted), answer },
							})),
						},
						{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] },
					],
					[],
				),
			});
			const { server, request } = await serve(runner);
			try {
				const started = await request('POST', '/prompts/run', { project: 'p1', key: 'sk-ant-api03-0123456789abcdef' });
				const ended = await waitFor(request, started.json.run);
				const notes = annotationsOf(doc.text)
					.filter((note: { kind: string }) => note.kind === 'review')
					.map((note: { text: string; responses: unknown[] }) => [note.text, note.responses.length]);
				return { ended, notes };
			} finally {
				await new Promise((resolve) => server.close(resolve));
			}
		};

		it.each([
			['busy', BUSY],
			['out of time', CUT],
		])('says nothing of the suggestions when their compile is refused (%s)', async (_why, answer) => {
			const { ended, notes } = await run(
				compilerRefusing((_text, index) => (index === 1 ? answer : null)),
				MAIN,
				{ 'Write one sentence on fluids.': 'Fluids flow.' },
			);
			expect(ended).toEqual(expect.objectContaining({ state: 'done', answered: 1 }));
			expect(ended).not.toHaveProperty('check');
			expect(notes).toEqual([['Fluids flow.', 0]]);
		});

		it('does not blame a good suggestion whose compile is refused', async () => {
			const { ended, notes } = await run(
				// Without the good one, the project has \\SI and its request.
				compilerRefusing((text, index) => (index > 1 && text.includes('on solids') ? BUSY : null)),
				TWO,
				{
					'Write one sentence on fluids.': 'Fluids flow at \\SI{3}{m/s}.',
					'Write one on solids.': 'Solids stay.',
				},
			);
			expect(ended).toEqual(expect.objectContaining({ check: { errors: 1, flagged: 1 } }));
			expect(notes).toEqual([
				['Fluids flow at \\SI{3}{m/s}.', 1],
				['Solids stay.', 0],
			]);
		});

		it('stops at once, even while the first compile waits', async () => {
			const { doc, mcp } = setUp(MAIN, { compile: () => new Promise(() => {}) });
			const before = doc.text;
			const id = idOf(doc.text, 'Write one sentence on fluids.');
			const runner = createPromptRunner({
				accounts,
				connector: mcp.local,
				log: () => {},
				makeClient: scripted(answering(id, 'Fluids flow.'), []),
			});
			const { server, request } = await serve(runner);
			try {
				const started = await request('POST', '/prompts/run', { project: 'p1', key: 'sk-ant-api03-0123456789abcdef' });
				// Claude has answered; the answer waits for the compile.
				await new Promise((resolve) => setTimeout(resolve, 50));
				await request('POST', '/prompts/run/stop', { id: started.json.run });
				const ended = await waitFor(request, started.json.run);
				expect(ended).toEqual(expect.objectContaining({ state: 'stopped', answered: 0, turns: 1 }));
				expect(doc.text).toBe(before);
			} finally {
				await new Promise((resolve) => server.close(resolve));
			}
		});
	});

	it('says a refused key in its own words, and checks what it is given', async () => {
		const { mcp } = setUp();
		const runner = createPromptRunner({
			accounts,
			connector: mcp.local,
			log: () => {},
			makeClient: scripted([new AuthenticationError('invalid x-api-key')], []),
		});
		const { server, request } = await serve(runner);
		try {
			expect((await request('POST', '/prompts/run', { project: 'p1', key: 'short' })).json).toEqual({ error: 'invalid_key' });
			expect(
				(await request('POST', '/prompts/run', { project: 'p1', key: 'sk-ant-api03-0123456789abcdef', model: 'gpt' })).json,
			).toEqual({ error: 'unknown_model' });
			expect((await request('POST', '/prompts/run', { project: 'p9', key: 'sk-ant-api03-0123456789abcdef' })).status).toBe(404);
			const started = await request('POST', '/prompts/run', {
				project: 'p1',
				key: 'sk-ant-api03-0123456789abcdef',
				model: 'claude-haiku-5-5',
			});
			const run = await waitFor(request, started.json.run);
			expect(run).toEqual(expect.objectContaining({ state: 'failed', error: { code: 'invalid_key' }, answered: 0 }));
			expect(JSON.stringify(run)).not.toContain('sk-ant');
		} finally {
			await new Promise((resolve) => server.close(resolve));
		}
	});

	it('sends back no thinking nor tool call from before a fallback', () => {
		const content = [
			{ type: 'thinking', thinking: '' },
			{ type: 'tool_use', id: 'x' },
			{ type: 'text', text: 'partial' },
			{ type: 'fallback', from: { model: 'a' }, to: { model: 'b' } },
			{ type: 'thinking', thinking: '' },
			{ type: 'tool_use', id: 'y' },
		];
		expect(echoed(content).map((block: { type: string }) => block.type)).toEqual([
			'text',
			'fallback',
			'thinking',
			'tool_use',
		]);
	});
});
