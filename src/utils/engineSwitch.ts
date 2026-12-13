// src/utils/engineSwitch.ts
// The log viewer's « Compile with XeLaTeX »: the compile button of the open
// project offers to change the project's compiler and compile again, when
// the person may change it (ExternalCompileButton).
import type { TexEngine } from './latexEngine';

type EngineSwitch = (engine: TexEngine) => void;

let current: EngineSwitch | null = null;

/** Offers the switch; the function returned withdraws it. */
export function offerEngineSwitch(change: EngineSwitch): () => void {
	current = change;
	return () => {
		if (current === change) current = null;
	};
}

/** The switch on offer, if any. */
export const engineSwitch = (): EngineSwitch | null => current;
