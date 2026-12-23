// src/utils/currentProject.ts
// The project the page's address opens (#yjs:<id>&doc:…), by the id this
// browser keeps it under.
import { projectLinkService } from '../services/ProjectLinkService';
import { parseUrlFragments } from './urlUtils';

/** The open project's id, or undefined on the page that lists them. */
export function currentProjectId(): string | undefined {
	const { yjsUrl } = parseUrlFragments(window.location.hash.substring(1));
	return yjsUrl ? projectLinkService.localId(yjsUrl.slice(4)) : undefined;
}
