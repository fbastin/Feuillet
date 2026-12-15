// texlyre.config.ts
import type { TexlyreConfig } from '@/types/texlyre';

const config: TexlyreConfig = {
    title: 'Feuillet',
    tagline: 'A local-first LaTeX & Typst collaborative web editor with GitHub sync',
    url: 'https://feuillet.slashbin.net',
    baseUrl: '/',
    organizationName: 'fbastin',
    projectName: 'Feuillet',
    favicon: '/favicon.ico',


    airgap: {
        allowedDomains: [
            'typst.org',
        ],
        allowedProtocols: [
            'https:',
            'http:',
            // Collaboration is blocked by airgap but allow ws anyway
            'wss:',
            'ws:',
        ],
    },

    pwa: {
        enabled: true,
        themeColor: {
            light: '#fafafa',
            dark: '#11191f',
            fallback: '#11191f',
        },
        manifest: './manifest.json',
        startUrl: './',
        backgroundColor: {
            light: '#fafafa',
            dark: '#11191f',
            fallback: '#11191f',
        },
        icons: [
            {
                src: './assets/images/feuillet-192.png',
                sizes: '192x192',
                type: 'image/png',
                purpose: 'any',
            },
            {
                src: './assets/images/feuillet-512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any',
            },
            {
                src: './assets/images/feuillet-maskable-512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable',
            },
        ],
        display: 'standalone',
        // All of these are OPTIONAL; if omitted, the script will fall back
        // to title & tagline.
        // name: 'TeXlyre',
        // shortName: 'TeXlyre',
        // description: 'A local-first LaTeX & Typst collaborative web editor',
    },

    plugins: {
        collaborative_viewers: ['bibtex', 'drawio', 'tikz', 'milkdown'],
        viewers: ['bibtex', 'image', 'media', 'pdf', 'drawio', 'tikz', 'milkdown'],
        renderers: ['pdf', 'canvas'],
        loggers: ['latex_visualizer', 'typst_visualizer'],
        bibliography: ['zotero', 'openalex'], // 'jabref'
        lsp: [],
        backup: ['github', 'gitlab', 'forgejo', 'gitea'],
        themes: ['texlyre_slim', 'texlyre_wide', 'texlyre_compact', 'texlyre_mobile'],
    },

    // Overwrite priority is default < local < mobile for corresponding configs
    userdata: {
        version: '1.3.11',
        forceUpdate: {
            // The site's own servers instead of TeXlyre's.
            settings: [
                'statusPageUrl',
                'statusJsonUrl',
                'latexBusytexEndpoint',
                'templatesApiUrl',
            ],
            // Feuillet's palettes as the light and dark ones.
            properties: ['themeToggleLight:global', 'themeToggleDark:global'],
        },
        default: {
            settings: {
                bibtexViewerAutoTidy: false,
                bibtexViewerTidyOptions: 'standard',
                canvasRendererAnnotations: true,
                canvasRendererEnable: true,
                canvasRendererInitialZoom: '100',
                canvasRendererTextSelection: true,
                collabAutoReconnect: false,
                collabAwarenessTimeout: 30,
                collabWebsocketServer: 'wss://feuillet.slashbin.net/collab',
                editorAutoSaveDelay: 1000,
                editorAutoSaveEnable: true,
                editorFontFamily: 'monospace',
                editorFontSize: 'lg',
                editorShowLineNumbers: true,
                editorSpellCheck: false,
                editorSyntaxHighlighting: true,
                editorThemeHighlights: 'auto',
                fileSyncAutoInterval: 10,
                fileSyncEnable: true,
                fileSyncNotifications: 'all',
                fileSysBackupAutoBackup: false,
                fileSysBackupEnable: true,
                fileTreeFilesystemDragDrop: true,
                fileTreeInternalDragDrop: true,
                imageViewerAutoCenter: true,
                imageViewerEnableFilters: true,
                imageViewerQuality: 'high',
                latexEngine: 'busytex-pdftex',
                latexDefaultFormat: 'pdf',  // 'canvas-pdf'
                latexStoreCache: true,
                latexStoreWorkingDirectory: false,
                // TeX Live's files for BusyTeX, from the site's TeX Live server.
                latexBusytexEndpoint: '/texlive/files/2026',
                pdfRendererAnnotations: true,
                pdfRendererEnable: true,
                pdfRendererInitialZoom: '100',
                pdfRendererTextSelection: true,
                pdfViewerAutoScale: true,
                pdfViewerRenderingQuality: 'high',
                latexSourcemapEnable: true,
                // TeXlyre's status page said nothing of Feuillet's servers.
                statusJsonUrl: '',
                statusPageUrl: '',
                // The gallery the site serves (npm run templates:copy).
                templatesApiUrl: 'templates/templates.json',
                texliveServer: 'wss://feuillet.slashbin.net/texlive/',
                themePlugin: 'texlyre-compact-theme',
                themeVariant: 'system',
                typstAutoCompileOnOpen: false,
                typstDefaultFormat: 'canvas',
                typstSourcemapEnable: true,
            },
            properties: {
                global: {
                    latexOutputCollapsed: false,
                    latexOutputWidth: 700,
                    logVisualizerHeight: 600,
                    logVisualizerCollapsed: false,
                    pdfRendererZoom: 1,
                    pdfRendererScrollView: true,
                    canvasRendererZoom: 1,
                    canvasRendererScrollView: true,
                    sidebarCollapsed: false,
                    sidebarWidth: 502,
                    sourcemapShowFloatingButtons: true,
                    themeToggleLight: "feuillet_light",
                    themeToggleDark: "feuillet_dark",
                    toolbarVisible: true,
                },
            },
            secrets: {},
            records: {},
        },
        mobile: {
            settings: {
                fileSysBackupEnable: false,
                themePlugin: 'texlyre-mobile-theme',
                imageViewerAutoCenter: true,
            },
            properties: {
                global: {
                    projectListViewMode: 'list',
                    latexOutputCollapsed: true,
                }
            }
        },
        local: {
            settings: {
                collabWebsocketServer: 'ws://localhost:1234',
                latexBusytexEndpoint: 'http://localhost:8070',
                statusJsonUrl: '',
                statusPageUrl: '',
                texliveServer: 'ws://localhost:7045',
                themeVariant: 'dark',
            },
            properties: {
                global: {
                    pdfRendererScrollView: false,
                },
            },
        },
    },
};

export default config;
