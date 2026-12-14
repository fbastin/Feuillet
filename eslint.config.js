import js from '@eslint/js';
import { includeIgnoreFile } from '@eslint/compat';
import { fileURLToPath } from 'node:url';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

const gitignorePath = fileURLToPath(new URL('.gitignore', import.meta.url));

// Biome (biome.json) formats the code and checks most of its style; ESLint
// checks what Biome does not: the rules of hooks, the dependencies of
// effects, the servers and the tests, which Biome leaves out.
export default [
	includeIgnoreFile(gitignorePath),
	{
		ignores: [
			'dist',
			'coverage',
			'build',
			'.vite',
			// SwiftLaTeX's engines, as built by Emscripten.
			'public/core/swiftlatex',
		],
	},

	js.configs.recommended,

	...tseslint.configs.recommended,

	{
		rules: {
			'@typescript-eslint/no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_',
					caughtErrorsIgnorePattern: '^_',
					// `({ content, ...rest }) => rest` leaves a field out.
					ignoreRestSiblings: true,
				},
			],
			// Feuillet talks to untyped libraries, workers and engines through
			// `any`; tsc's strict mode checks the rest.
			'@typescript-eslint/no-explicit-any': 'off',
			// Removing control characters from names, paths and mail headers
			// is the point of those patterns.
			'no-control-regex': 'off',
			'no-empty': ['error', { allowEmptyCatch: true }],
			'prefer-const': ['error', { destructuring: 'all' }],
			// It takes `let x = ''` that every branch then sets, and `data = ''`
			// that lets a large message go, for mistakes; TypeScript catches a
			// variable used before it is set.
			'no-useless-assignment': 'off',
			// `const crypto = require('crypto')` in a CommonJS module.
			'no-redeclare': ['error', { builtinGlobals: false }],
		},
	},

	// Where each file runs: the browser (the app), Node (the build scripts,
	// the configuration and the servers), the service worker, or Jest.
	{
		files: ['src/**', 'extras/**', 'scripts/guide/**'],
		languageOptions: { globals: globals.browser },
	},
	{
		files: ['public/sw.js'],
		languageOptions: { globals: globals.serviceworker },
	},
	{
		files: [
			'scripts/**',
			'server/**',
			'.github/**',
			'*.config.{js,cjs,ts}',
			'build.ts',
		],
		ignores: ['scripts/guide/**'],
		languageOptions: { globals: globals.node },
	},
	{
		files: ['**/*.cjs', 'server/**/*.js', 'tests/**/*.js'],
		languageOptions: { sourceType: 'commonjs' },
		rules: {
			'@typescript-eslint/no-require-imports': 'off',
		},
	},
	{
		files: ['tests/**'],
		languageOptions: {
			globals: { ...globals.browser, ...globals.node, ...globals.jest },
		},
		rules: {
			'@typescript-eslint/no-require-imports': 'off',
		},
	},

	{
		files: ['**/*.ts', '**/*.tsx'],

		plugins: {
			'react-hooks': reactHooks,
		},

		rules: {
			// The two rules of hooks; the other rules of the plugin are for
			// the React Compiler, which Feuillet does not use. The effects
			// that leave a dependency out on purpose (run once, on opening)
			// are listed in eslint-suppressions.json; a new one fails.
			'react-hooks/rules-of-hooks': 'error',
			'react-hooks/exhaustive-deps': 'error',

			// TypeScript checks it, and lets a type and a component share a name.
			'no-redeclare': 'off',

			'@typescript-eslint/naming-convention': [
				'error',
				{
					selector: ['variable', 'parameter', 'property'],
					format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
					leadingUnderscore: 'allow',
					trailingUnderscore: 'allow',
				},
				{
					// The constants vite.config.ts defines.
					selector: 'variable',
					modifiers: ['global'],
					filter: '^__[A-Z_]+__$',
					format: null,
				},
				{
					selector: 'function',
					format: ['camelCase', 'PascalCase'],
				},
				{
					selector: ['typeLike', 'class', 'interface', 'enum'],
					format: ['PascalCase'],
				},
				{
					// The names other services give: GitHub's `html_url`, a
					// CSS variable, an event's name.
					selector: ['objectLiteralProperty', 'typeProperty'],
					format: null,
				},
			],
		},
	},
];
