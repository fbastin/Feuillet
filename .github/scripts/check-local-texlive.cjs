// .github/scripts/check-local-texlive.cjs
// Checks the compile server feuillet-texlive.ps1 installed (windows-texlive
// workflow), as Feuillet's page uses it: a document with a glossary (the
// latexmk rules, given as a file) and a chapter in a folder, then a compile
// that never ends, stopped.
//
//   node check-local-texlive.cjs <ws module> <port> <origin>
const WebSocket = require(process.argv[2]);
const [port, origin] = process.argv.slice(3);

const files = {
	'main.tex': String.raw`\documentclass{article}
\usepackage[acronym]{glossaries}
\makeglossaries
\newglossaryentry{tex}{name=TeX,description={a typesetting system}}
\newacronym{lnl}{LNL}{linear logic}
\begin{document}
\gls{tex} and \gls{lnl}.
\include{chapters/one}
\printglossaries
\end{document}
`,
	'chapters/one.tex': 'A chapter in a folder.\n',
	'loop.tex': String.raw`\documentclass{article}
\begin{document}
\loop\iftrue\repeat
\end{document}
`,
};
const encode = (name) => ({
	path: name,
	content: Buffer.from(files[name]).toString('base64'),
});

const problems = [];
const check = (ok, what) => {
	console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
	if (!ok) problems.push(what);
};

const ws = new WebSocket(`ws://127.0.0.1:${port}/`, {
	headers: { Origin: origin },
});
let loopStarted = 0;
const timer = setTimeout(
	() => {
		check(false, 'answers within 5 minutes');
		process.exit(1);
	},
	5 * 60 * 1000,
);

ws.on('error', (error) => {
	check(false, `connects (${error.message})`);
	process.exit(1);
});
ws.on('open', () => {
	ws.send(
		JSON.stringify({
			requestId: 'main',
			mainFile: 'main.tex',
			format: 'pdf',
			options: {},
			files: [encode('main.tex'), encode('chapters/one.tex')],
		}),
	);
});
ws.on('message', (data) => {
	const reply = JSON.parse(String(data));
	if (reply.requestId === 'main') {
		const pdf = reply.output ? Buffer.from(reply.output, 'base64') : null;
		check(reply.status === 0, `compiles (status ${reply.status})`);
		check(
			pdf?.subarray(0, 5).toString() === '%PDF-',
			`makes a PDF (${pdf?.length ?? 0} bytes)`,
		);
		const listed = (reply.artifacts ?? []).find(
			(artifact) => artifact.name === 'output-files.json',
		);
		const names = listed
			? Buffer.from(listed.data, 'base64').toString('utf8')
			: '';
		check(
			names.includes('"main.gls"') && names.includes('"main.acr"'),
			'makes the glossaries with the rules file (main.gls, main.acr)',
		);
		check(names.includes('chapters/one.aux'), 'lists chapters/one.aux');
		check(!names.includes('\\\\'), 'names files with / only');
		if (problems.length)
			console.log(reply.log.split('\n').slice(-60).join('\n'));
		loopStarted = Date.now();
		ws.send(
			JSON.stringify({
				requestId: 'loop',
				mainFile: 'loop.tex',
				format: 'pdf',
				options: {},
				files: [encode('loop.tex')],
			}),
		);
		setTimeout(() => ws.send(JSON.stringify({ action: 'stop' })), 5000);
	} else if (reply.requestId === 'loop') {
		const seconds = (Date.now() - loopStarted) / 1000;
		check(
			reply.status !== 0 && seconds < 20,
			`stops a compile (after ${seconds.toFixed(1)} s)`,
		);
		clearTimeout(timer);
		ws.close();
		process.exit(problems.length ? 1 : 0);
	}
});
