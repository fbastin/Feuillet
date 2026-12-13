// src/utils/projectEngine.ts
// Before a compile on TeX Live, the compiler of a project that has none set
// yet: XeLaTeX or LuaLaTeX when its main document needs one
// (latexEngine.ts), kept with the project, so that a project from Overleaf,
// arXiv or GitHub that loads fontspec compiles at once. A compiler someone
// chose, pdfLaTeX included, stays: the log viewer then offers the one the
// document needs (engineSwitch.ts).
import { t } from '@/i18n';
import { fileStoreService } from '../services/FileStoreService';
import { notificationService } from '../services/NotificationService';
import { cleanBytes } from './fileCommentUtils';
import { ENGINE_LABELS, type EngineNeed, engineNeeded } from './latexEngine';
import { TEXLIVE_TYPESETTER_ID } from './texliveTypesetter';

type Options = Record<string, string | number | boolean>;

/** The project's compile settings (useProjectCompileSettings). */
interface EngineSettings {
	isShared: (key: string) => boolean;
	readShared: (key: string) => unknown;
	writeShared: (key: string, value: string) => void;
	canEdit: boolean;
}

// The files a preamble may read.
const SOURCE = /\.(?:tex|ltx|sty|cls)$/i;

/** What the main document needs, read from the project's files. */
export async function projectEngineNeed(
	mainFile: string,
): Promise<EngineNeed | undefined> {
	const nodes = await fileStoreService.getAllFiles(false, false, true);
	const byPath = new Map(
		nodes
			.filter(
				(node) =>
					node.type === 'file' &&
					!node.isBinary &&
					node.content !== undefined &&
					SOURCE.test(node.path),
			)
			.map((node) => [node.path, node]),
	);
	const read = (path: string) => {
		const content = byPath.get(path)?.content;
		return content === undefined
			? undefined
			: new TextDecoder().decode(cleanBytes(content));
	};
	const main = read(mainFile);
	return main === undefined ? undefined : engineNeeded(main, mainFile, read);
}

// Told once per project and engine, in this tab.
const told = new Set<string>();

const tell = (need: EngineNeed) => {
	const key = `${fileStoreService.getCurrentProjectId()}:${need.engine}`;
	if (told.has(key)) return;
	told.add(key);
	const engine = ENGINE_LABELS[need.engine];
	notificationService.showInfo(
		need.magic
			? t(
					'This document asks for {engine} in its first lines ({magic}): the project now compiles with it. The compile options can change that.',
					{ engine, magic: '% !TEX program' },
				)
			: t(
					'This document uses {name}, which pdfLaTeX cannot compile: the project now compiles with {engine}. The compile options can change that.',
					{ name: need.because, engine },
				),
		{ duration: 10000 },
	);
};

/**
 * The compile options with the compiler the main document needs, when the
 * project has none set: it is then kept with the project, if the person may
 * change it, and they are told.
 */
export async function withNeededEngine(
	providerId: string,
	mainFile: string,
	options: Options,
	settings: EngineSettings,
): Promise<Options> {
	if (
		providerId !== TEXLIVE_TYPESETTER_ID ||
		!/\.(?:tex|ltx)$/i.test(mainFile) ||
		!settings.isShared('engine') ||
		settings.readShared('engine') !== undefined
	) {
		return options;
	}
	let need: EngineNeed | undefined;
	try {
		need = await projectEngineNeed(mainFile);
	} catch {
		return options;
	}
	if (!need) return options;
	if (settings.canEdit) {
		settings.writeShared('engine', need.engine);
		tell(need);
	}
	return { ...options, engine: need.engine };
}
