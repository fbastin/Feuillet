import path from 'node:path';
import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import wasm from 'vite-plugin-wasm';

import { GUIDE_DIR, buildGuide } from './scripts/guideBuild';
import { writeOfflineBuild } from './scripts/offlineBuild';
import { writeLocalTexlive } from './scripts/localTexliveBuild';

const useHttps = process.env.VITE_USE_HTTPS === 'true';

const basePath = '/';
const appName = 'Feuillet';
const appSourceUrl = 'https://github.com/fbastin/Feuillet';
const appVersion = process.env.npm_package_version || '1.0.0';

// What the development server says the guide's files are.
const GUIDE_TYPES: Record<string, string> = {
	css: 'text/css; charset=utf-8',
	js: 'text/javascript; charset=utf-8',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	svg: 'image/svg+xml',
	gif: 'image/gif',
	mp4: 'video/mp4',
	webm: 'video/webm',
};

export default defineConfig({
	base: basePath,

	define: {
		__VUE_OPTIONS_API__: 'false',
		__VUE_PROD_DEVTOOLS__: 'false',
		__VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
		'process.env.npm_package_version': JSON.stringify(appVersion),
		__APP_VERSION__: JSON.stringify(appVersion),
		__APP_NAME__: JSON.stringify(appName),
		__APP_SOURCE_URL__: JSON.stringify(appSourceUrl),
		__BASE_PATH__: JSON.stringify(basePath.slice(0, -1)),
	},

	build: {
		target: 'esnext',
		commonjsOptions: {
			esmExternals: true,
		},
		rollupOptions: {
			input: {
				main: path.resolve(import.meta.dirname, 'index.html'),
			},
			output: {
				manualChunks(id) {
					const normalizedId = id.replace(/\\/g, '/');

					if (!normalizedId.includes('node_modules')) {
						return;
					}

					if (
						normalizedId.includes('/react/') ||
						normalizedId.includes('/react-dom/')
					) {
						return 'vendor';
					}

					if (normalizedId.includes('/pdfjs-dist/')) {
						return 'pdfjs';
					}

					if (
						normalizedId.includes('/@codemirror/state/') ||
						normalizedId.includes('/@codemirror/view/')
					) {
						return 'codemirror';
					}

					if (
						normalizedId.includes('/yjs/') ||
						normalizedId.includes('/y-indexeddb/') ||
						normalizedId.includes('/y-webrtc/')
					) {
						return 'yjs';
					}

					if (
						normalizedId.includes('/@texlyre/typst.ts/') ||
						normalizedId.includes('/@myriaddreamin/typst.ts/')
					) {
						return 'typst';
					}
				},
			},
		},
	},

	plugins: [
		{
			name: 'pico-theme-attr',
			enforce: 'pre',
			transform(code, id) {
				if (id.includes('@picocss/pico') && id.endsWith('.css')) {
					return code.replace(/data-theme(?==|\])/g, 'data-theme-mode');
				}
				return null;
			},
		},
		wasm(),
		react(),
		...(useHttps ? [basicSsl()] : []),
		{
			// Feuillet's guide, from docs/ (scripts/guideBuild.ts), at /guide/:
			// written with the build, before the offline work's list of files;
			// made again at each request of the development server.
			name: 'feuillet-guide',
			generateBundle() {
				const guide = buildGuide(
					path.resolve(import.meta.dirname, 'docs'),
					appSourceUrl,
				);
				for (const [fileName, source] of guide.files) {
					this.emitFile({ type: 'asset', fileName, source });
				}
			},
			configureServer(server) {
				server.middlewares.use((request, response, next) => {
					const address = (request.url ?? '').split(/[?#]/)[0];
					if (!address.startsWith(basePath)) return next();
					const file = decodeURIComponent(
						address.slice(basePath.length),
					).replace(/\/$/, '/index.html');
					if (
						!file.startsWith(`${GUIDE_DIR}/`) &&
						!file.startsWith('assets/guide-')
					) {
						return next();
					}
					const content = buildGuide(
						path.resolve(import.meta.dirname, 'docs'),
						appSourceUrl,
					).files.get(file);
					if (content === undefined) return next();
					const extension = path.extname(file).slice(1);
					response.setHeader(
						'Content-Type',
						GUIDE_TYPES[extension] ?? 'text/html; charset=utf-8',
					);
					response.end(content);
				});
			},
		},
		{
			// The build's id and the files offline work installs (sw.js).
			name: 'feuillet-offline-build',
			apply: 'build',
			closeBundle() {
				const build = writeOfflineBuild(
					path.resolve(import.meta.dirname, 'dist'),
					basePath,
				);
				const bytes = build.precache.reduce((sum, [, size]) => sum + size, 0);
				console.log(
					`Offline: build ${build.id}, ${build.precache.length} files, ${(bytes / 1e6).toFixed(1)} MB`,
				);
			},
		},
		{
			// The compile server feuillet-texlive.sh installs on a computer.
			name: 'feuillet-local-texlive',
			apply: 'build',
			closeBundle() {
				writeLocalTexlive(
					path.resolve(import.meta.dirname, 'server/texlive'),
					path.resolve(import.meta.dirname, 'dist'),
				);
			},
		},
	],

	server: {
		host: true,
		hmr: {
			port: 5173,
			clientPort: 5173,
		},
	},

	worker: {
		format: 'es',
		plugins: () => [wasm()],
	},

	resolve: {
		alias: {
			'@': path.resolve(import.meta.dirname, './src'),
			'@src': path.resolve(import.meta.dirname, './src'),
			'@chelys': path.resolve(import.meta.dirname, './src/chelys'),
			// Spelling dictionaries: their packages only export a Node.js loader.
			'@dictionaries': path.resolve(import.meta.dirname, './node_modules'),
			'@tests': path.resolve(import.meta.dirname, './tests'),
			'@codemirror/state': path.resolve('./node_modules/@codemirror/state'),
			'@codemirror/view': path.resolve('./node_modules/@codemirror/view'),
			yjs: path.resolve('./node_modules/yjs'),
			'y-codemirror.next': path.resolve('./node_modules/y-codemirror.next'),
		},
		dedupe: [
			'@codemirror/state',
			'@codemirror/view',
			'yjs',
			'y-codemirror.next',
		],
	},

	optimizeDeps: {
		include: [
			'@codemirror/state',
			'@codemirror/view',
			'@codemirror/lang-javascript',
			'codemirror',
			'yjs',
			'y-codemirror.next',
			'pdfjs-dist',
		],
		exclude: [
			'@myriaddreamin/typst.ts',
			'@typstyle/typstyle-wasm-bundler',
			'onnxruntime-web',
			'hunspell-wasm',
		],
	},
});
