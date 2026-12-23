// src/components/workspace/FolderCopyIndicator.tsx
// The folder a project was copied from, in Firefox and Safari
// (FolderCopyService): in the footer, where Chrome shows a linked folder. A
// click downloads the files changed since the folder last got them, to save
// over its own.
import type React from 'react';
import { useEffect, useState } from 'react';

import { t } from '@/i18n';
import {
	type FolderChangesSince,
	type FolderCopy,
	folderCopyService,
} from '../../services/FolderCopyService';
import { notificationService } from '../../services/NotificationService';
import { workspaceService } from '../../services/WorkspaceService';
import { DownloadIcon } from '../common/Icons';

const listed = (paths: string[]): string =>
	paths.length > 5 ? `${paths.slice(0, 5).join(', ')}…` : paths.join(', ');

const FolderCopyIndicator: React.FC<{ projectId: string }> = ({
	projectId,
}) => {
	const [copy, setCopy] = useState<FolderCopy | null>(() =>
		folderCopyService.get(projectId),
	);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		const refresh = () => setCopy(folderCopyService.get(projectId));
		refresh();
		return folderCopyService.subscribe(refresh);
	}, [projectId]);

	// A folder linked in Chrome or Edge saves itself.
	if (!copy || workspaceService.getStatus().projectId === projectId) {
		return null;
	}
	const { folder } = copy;

	const download = async (since: FolderChangesSince = 'last-download') => {
		setBusy(true);
		try {
			const done = await folderCopyService.downloadChanges(projectId, since);
			if (!done && since === 'last-download' && copy.imported) {
				// The last download may have failed, or been cancelled.
				notificationService.showInfo(
					t(
						'No file changed since the last download. If it did not reach the folder {folder}, download all the changes since the import again.',
						{ folder },
					),
					{
						duration: 15000,
						actions: [
							{
								label: t('Download them all again'),
								onClick: () => void download('import'),
							},
						],
					},
				);
				return;
			}
			if (!done) {
				notificationService.showInfo(
					t('No file changed since the import or the last download.'),
				);
				return;
			}
			const [only] = done.downloaded;
			if (done.archive) {
				notificationService.showSuccess(
					t(
						'{count} changed files are in {archive}: unpack it in the folder {folder}, replacing its files.',
						{ count: done.downloaded.length, archive: done.archive, folder },
					),
				);
			} else if (only) {
				notificationService.showSuccess(
					t(
						'{path} was downloaded: save it in its place in the folder {folder}.',
						{
							path: only,
							folder,
						},
					),
				);
			}
			if (done.removed.length > 0) {
				notificationService.showInfo(
					t(
						'No longer in the project, to delete from the folder {folder} as well: {files}',
						{ folder, files: listed(done.removed) },
					),
				);
			}
		} catch {
			notificationService.showError(t('The changes could not be downloaded.'));
		} finally {
			setBusy(false);
		}
	};

	return (
		<button
			type='button'
			className='ui-badge'
			data-variant='label'
			data-truncate='true'
			data-role='folder-copy'
			title={t(
				'Download the files changed since the folder {folder} last got them, to save them over its own',
				{ folder },
			)}
			onClick={() => void download()}
			disabled={busy}
		>
			<DownloadIcon />
			<span>{t('Changes for {folder}', { folder })}</span>
		</button>
	);
};

export default FolderCopyIndicator;
