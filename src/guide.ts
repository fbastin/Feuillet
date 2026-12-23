// src/guide.ts
// Feuillet's guide, which the build makes from docs/ (scripts/guideBuild.ts)
// and the site serves at guide/: where it opens, in the interface's
// language, from each place of Feuillet that offers help (GuideLink).
// Each place names a page of docs/<language>, as its web page, and a
// section by the id of its heading; tests/unit/scripts/guideBuild.test.ts
// checks that each one is there.

export type GuideLanguage = 'fr' | 'en';

export const GUIDE_TOPICS = {
	home: { fr: 'index.html', en: 'index.html' },
	newProject: {
		fr: 'demarrer.html#nouveau-projet',
		en: 'getting-started.html#new-project',
	},
	folderProject: {
		fr: 'demarrer.html#depuis-un-dossier-de-lordinateur',
		en: 'getting-started.html#from-a-folder-of-the-computer',
	},
	importProjects: {
		fr: 'demarrer.html#importer',
		en: 'getting-started.html#import',
	},
	importPdf: {
		fr: 'demarrer.html#depuis-un-pdf',
		en: 'getting-started.html#from-a-pdf',
	},
	openLink: {
		fr: 'demarrer.html#ouvrir-dans-feuillet',
		en: 'getting-started.html#open-in-feuillet',
	},
	offline: {
		fr: 'hors-ligne.html',
		en: 'offline.html',
	},
	localTexlive: {
		fr: 'hors-ligne.html#compiler-avec-votre-propre-tex-live',
		en: 'offline.html#compiling-with-your-own-tex-live',
	},
	share: {
		fr: 'collaborer.html#partager-un-projet',
		en: 'collaborating.html#sharing-a-project',
	},
	review: { fr: 'relecture.html', en: 'review.html' },
	versions: { fr: 'versions.html', en: 'versions.html' },
	gitHistory: {
		fr: 'versions.html#et-lhistorique-git',
		en: 'versions.html#and-the-git-history',
	},
	github: { fr: 'github.html', en: 'github.html' },
	gitClone: { fr: 'git.html', en: 'git.html' },
	gitToken: { fr: 'git.html#un-jeton-git', en: 'git.html#a-git-token' },
	claude: {
		fr: 'claude.html#connecter-claude',
		en: 'claude.html#connecting-claude',
	},
	askClaude: {
		fr: 'claude.html#demander-à-claude-depuis-léditeur',
		en: 'claude.html#asking-claude-from-the-editor',
	},
	account: { fr: 'compte.html', en: 'account.html' },
	devices: {
		fr: 'compte.html#plusieurs-appareils',
		en: 'account.html#several-devices',
	},
	accountData: {
		fr: 'compte.html#ce-que-garde-le-serveur',
		en: 'account.html#what-the-server-keeps',
	},
	deleteAccount: {
		fr: 'compte.html#supprimer',
		en: 'account.html#deleting',
	},
	admin: {
		fr: 'administrer.html',
		en: 'administering.html',
	},
} satisfies Record<string, Record<GuideLanguage, string>>;

export type GuideTopic = keyof typeof GUIDE_TOPICS;

/** The guide's language for the interface's: French, or else English. */
export function guideLanguageOf(language?: string): GuideLanguage {
	return language?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

/** The address of the guide's page on a topic. */
export function guideUrl(topic: GuideTopic, language?: string): string {
	const guideLanguage = guideLanguageOf(language);
	return `${__BASE_PATH__}/guide/${guideLanguage}/${GUIDE_TOPICS[topic][guideLanguage]}`;
}

/** Before it opens: the guide light or dark as Feuillet is (guide.js). */
export function rememberGuideMode(): void {
	try {
		const mode = document.documentElement.getAttribute('data-theme-mode');
		if (mode === 'dark' || mode === 'light') {
			localStorage.setItem('feuillet-guide-mode', mode);
		}
	} catch {
		// No storage: the guide follows the system.
	}
}
