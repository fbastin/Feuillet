// scripts/localTexliveBuild.ts
// After each build (vite.config.ts): the TeX Live compile server that
// server/texlive/feuillet-texlive.sh installs on a person's computer, which
// it downloads from the site that it serves:
//
//   dist/local-texlive/feuillet-texlive.sh       the script (Linux, macOS)
//   dist/local-texlive/feuillet-texlive.ps1      the script (Windows)
//   dist/local-texlive/server/files.txt          what follows, a name a line
//   dist/local-texlive/server/<file>             the server's files
//
// The server's files are those its image holds (server/texlive/Dockerfile).
// Feuillet's package, feuillet.sty, which the image adds to TeX Live, comes
// with each compile instead (ExternalTypesetterContext).
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** The server's files, in server/texlive. */
export const LOCAL_TEXLIVE_FILES = [
	'server.js',
	'sharedDirs.js',
	'texliveFiles.js',
	'docx.lua',
	'docx-biblatex.lua',
	'docx-title.lua',
	'docx-macros.tex',
	'word-import.lua',
	'package.json',
	'package-lock.json',
];

export const LOCAL_TEXLIVE_DIR = 'local-texlive';

/** The scripts that install it, in server/texlive. */
export const LOCAL_TEXLIVE_SCRIPTS = [
	'feuillet-texlive.sh',
	'feuillet-texlive.ps1',
];

/** Copies the script and the server from serverDir into outDir. */
export function writeLocalTexlive(serverDir: string, outDir: string): void {
	const target = path.join(outDir, LOCAL_TEXLIVE_DIR);
	rmSync(target, { recursive: true, force: true });
	mkdirSync(path.join(target, 'server'), { recursive: true });
	for (const script of LOCAL_TEXLIVE_SCRIPTS) {
		copyFileSync(path.join(serverDir, script), path.join(target, script));
	}
	for (const file of LOCAL_TEXLIVE_FILES) {
		copyFileSync(path.join(serverDir, file), path.join(target, 'server', file));
	}
	writeFileSync(
		path.join(target, 'server', 'files.txt'),
		`${LOCAL_TEXLIVE_FILES.join('\n')}\n`,
	);
}
