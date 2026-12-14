/**
 * @jest-environment node
 */
import { checkFile, fixFile } from '../../../scripts/lint-import-order';

const lines = (...text: string[]) => text.join('\n');

describe('lint-import-order', () => {
	it('looks for the blank line after an import on several lines', () => {
		const ordered = lines(
			"import { useMemo, useState } from 'react';",
			'import {',
			'\tcreateContext,',
			"} from 'react';",
			'',
			"import { t } from '@/i18n';",
			'',
			'export const a = 1;',
		);
		expect(checkFile('a.ts', ordered)).toEqual([]);

		const unordered = ordered.replace("} from 'react';\n\n", "} from 'react';\n");
		expect(checkFile('a.ts', unordered)).toEqual([
			'a.ts:5: expected blank line between node modules and local imports.',
		]);
	});

	it('moves a comment with the import it is about', () => {
		const text = lines(
			'// a.ts',
			"import { t } from '@/i18n';",
			'// The tickets.',
			"import './tickets';",
			"import { nanoid } from 'nanoid';",
			'',
			'export const a = 1;',
		);
		expect(fixFile(text)).toBe(
			lines(
				'// a.ts',
				"import { nanoid } from 'nanoid';",
				'',
				"import { t } from '@/i18n';",
				'// The tickets.',
				"import './tickets';",
				'',
				'export const a = 1;',
			),
		);
	});

	it('leaves a file alone when code sits among its imports', () => {
		const text = lines(
			"import { t } from '@/i18n';",
			'',
			'// Locals',
			'',
			"import { nanoid } from 'nanoid';",
			'const id = nanoid();',
			"import { b } from './b';",
			'',
			'export const a = [t, id, b];',
		);
		expect(fixFile(text)).toBe(text);
		expect(checkFile('a.ts', text)).not.toEqual([]);
	});
});
