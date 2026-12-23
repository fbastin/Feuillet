// src/utils/urlMetadataExtractor.ts
interface PageMetadata {
	title: string | null;
	description: string | null;
	image: string | null;
	tags: string[];
	type: 'latex' | 'typst' | null;
	zipUrl: string;
}

function parseGitUrl(url: string) {
	try {
		const urlObj = new URL(url);
		const hostname = urlObj.hostname.toLowerCase();
		const parts = urlObj.pathname.split('/').filter(Boolean);

		if (parts.length < 2) return null;

		return {
			hostname,
			owner: parts[0],
			repo: parts[1].replace(/\.git$/, ''),
		};
	} catch {
		return null;
	}
}

function detectTypeFromLanguages(
	languages: Record<string, number>,
): 'latex' | 'typst' | null {
	const entries = Object.entries(languages);
	if (entries.length === 0) return null;

	const sorted = entries.sort((a, b) => b[1] - a[1]);
	const primaryLanguage = sorted[0][0].toLowerCase();

	if (primaryLanguage.includes('tex')) return 'latex';
	if (primaryLanguage.includes('typst')) return 'typst';

	return null;
}

async function fetchGitHubMetadata(
	owner: string,
	repo: string,
): Promise<PageMetadata | null> {
	try {
		const response = await fetch(
			`https://api.github.com/repos/${owner}/${repo}`,
		);
		if (!response.ok) return null;

		const data = await response.json();

		const languagesResponse = await fetch(
			`https://api.github.com/repos/${owner}/${repo}/languages`,
		);
		const languages = languagesResponse.ok
			? await languagesResponse.json()
			: {};

		const detectedType = detectTypeFromLanguages(languages);
		const socialImageUrl = `https://opengraph.githubassets.com/1/${owner}/${repo}`;
		const zipUrl = `https://github.com/${owner}/${repo}/archive/refs/heads/${data.default_branch}.zip`;

		return {
			title: data.name,
			description: data.description,
			image: socialImageUrl,
			tags: data.topics || [],
			type: detectedType,
			zipUrl,
		};
	} catch {
		return null;
	}
}

async function fetchGitLabMetadata(
	hostname: string,
	owner: string,
	repo: string,
): Promise<PageMetadata | null> {
	try {
		const projectPath = encodeURIComponent(`${owner}/${repo}`);
		const response = await fetch(
			`https://${hostname}/api/v4/projects/${projectPath}`,
		);
		if (!response.ok) return null;

		const data = await response.json();

		const languagesResponse = await fetch(
			`https://${hostname}/api/v4/projects/${projectPath}/languages`,
		);
		const languages = languagesResponse.ok
			? await languagesResponse.json()
			: {};

		const detectedType = detectTypeFromLanguages(languages);
		// GitLab refuses it to pages (406): the collaboration server downloads
		// it, for those signed in.
		const zipUrl = `https://${hostname}/api/v4/projects/${projectPath}/repository/archive.zip?sha=${encodeURIComponent(data.default_branch)}`;

		return {
			title: data.name,
			description: data.description,
			image: data.avatar_url,
			tags: data.topics || data.tag_list || [],
			type: detectedType,
			zipUrl,
		};
	} catch {
		return null;
	}
}

async function fetchGiteaMetadata(
	hostname: string,
	owner: string,
	repo: string,
): Promise<PageMetadata | null> {
	try {
		const response = await fetch(
			`https://${hostname}/api/v1/repos/${owner}/${repo}`,
		);
		if (!response.ok) return null;

		const data = await response.json();

		const languagesResponse = await fetch(
			`https://${hostname}/api/v1/repos/${owner}/${repo}/languages`,
		);
		const languages = languagesResponse.ok
			? await languagesResponse.json()
			: {};

		const detectedType = detectTypeFromLanguages(languages);
		// Through the API, which lets pages download it (CORS).
		const zipUrl = `https://${hostname}/api/v1/repos/${owner}/${repo}/archive/${encodeURIComponent(data.default_branch)}.zip`;

		return {
			title: data.name,
			description: data.description,
			image: data.avatar_url || data.owner?.avatar_url,
			tags: data.topics || [],
			type: detectedType,
			zipUrl,
		};
	} catch {
		return null;
	}
}

async function detectGiteaInstance(hostname: string): Promise<boolean> {
	try {
		const response = await fetch(`https://${hostname}/api/v1/version`, {
			method: 'HEAD',
		});
		return response.ok;
	} catch {
		return false;
	}
}

export async function fetchPageMetadata(url: string): Promise<PageMetadata> {
	const parsed = parseGitUrl(url);

	if (parsed) {
		const { hostname, owner, repo } = parsed;
		let metadata = null;

		if (hostname === 'github.com') {
			metadata = await fetchGitHubMetadata(owner, repo);
		} else if (hostname === 'codeberg.org' || hostname === 'gitea.com') {
			metadata = await fetchGiteaMetadata(hostname, owner, repo);
		} else {
			metadata = await fetchGitLabMetadata(hostname, owner, repo);

			if (!metadata && (await detectGiteaInstance(hostname))) {
				metadata = await fetchGiteaMetadata(hostname, owner, repo);
			}
		}

		if (metadata) return metadata;
	}

	return {
		title: null,
		description: null,
		image: null,
		tags: [],
		type: null,
		zipUrl: url,
	};
}
