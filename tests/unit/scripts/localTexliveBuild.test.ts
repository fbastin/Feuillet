/**
 * @jest-environment node
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
	LOCAL_TEXLIVE_FILES,
	writeLocalTexlive,
} from '../../../scripts/localTexliveBuild';

const serverDir = path.resolve(__dirname, '../../../server/texlive');

describe('localTexliveBuild', () => {
	it('takes the files the server image holds', () => {
		const dockerfile = readFileSync(path.join(serverDir, 'Dockerfile'), 'utf8');
		const imageFiles = dockerfile
			.split('\n')
			.filter((line) => /^COPY (?!--from|texmf|check-biber)/.test(line))
			.flatMap((line) => line.split(/\s+/).slice(1, -1));
		expect([...LOCAL_TEXLIVE_FILES].sort()).toEqual([...imageFiles].sort());
	});

	it('writes the script, the server and their list', () => {
		const outDir = mkdtempSync(path.join(os.tmpdir(), 'local-texlive-'));
		try {
			writeLocalTexlive(serverDir, outDir);
			const target = path.join(outDir, 'local-texlive');
			expect(readdirSync(target).sort()).toEqual([
				'feuillet-texlive.ps1',
				'feuillet-texlive.sh',
				'server',
			]);
			const listed = readFileSync(
				path.join(target, 'server', 'files.txt'),
				'utf8',
			)
				.split('\n')
				.filter(Boolean);
			expect(listed).toEqual(LOCAL_TEXLIVE_FILES);
			expect(readdirSync(path.join(target, 'server')).sort()).toEqual(
				[...LOCAL_TEXLIVE_FILES, 'files.txt'].sort(),
			);
			// The names the script accepts: no folder, nothing hidden.
			for (const file of listed) expect(file).toMatch(/^[^./][^/]*$/);
		} finally {
			rmSync(outDir, { recursive: true, force: true });
		}
	});

	// Windows PowerShell 5.1 reads what irm downloads as Latin-1.
	it('keeps the Windows script ASCII, its accents escaped', () => {
		const script = readFileSync(path.join(serverDir, 'feuillet-texlive.ps1'));
		expect([...script].filter((byte) => byte > 127)).toEqual([]);
		expect(script.toString()).toContain('\\u00e9');
	});
});
