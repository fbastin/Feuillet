// src/services/FileSyncService.ts
// What the sync of a project's files through the collaboration server
// (ServerFileSyncService) needs of the files kept in this browser: their
// checksums, and the notifications that « File Sync » settings allow.
import { createNamedLogger } from '@/logging';
import type { FileSyncInfo } from '../types/fileSync';
import { isTemporaryFile } from '../utils/fileUtils';
import { fileStoreService } from './FileStoreService';
import {
	notificationService,
	shouldShowNotification,
} from './NotificationService';

const moduleLog = createNamedLogger('FileSyncService');

class FileSyncService {
	private checksumCache = new Map<
		string,
		{ lastModified: number; checksum: string; size: number }
	>();

	showLoadingNotification(message: string, operationId?: string): void {
		if (shouldShowNotification('file-sync-notifications', 'loading')) {
			notificationService.showLoading(message, operationId);
		}
	}

	showSuccessNotification(
		message: string,
		options: {
			operationId?: string;
			duration?: number;
			data?: Record<string, any>;
		} = {},
	): void {
		if (shouldShowNotification('file-sync-notifications', 'success')) {
			notificationService.showSuccess(message, options);
		}
	}

	showErrorNotification(
		message: string,
		options: {
			operationId?: string;
			duration?: number;
			data?: Record<string, any>;
		} = {},
	): void {
		if (shouldShowNotification('file-sync-notifications', 'error')) {
			notificationService.showError(message, options);
		}
	}

	showInfoNotification(
		message: string,
		options: {
			operationId?: string;
			duration?: number;
			data?: Record<string, any>;
		} = {},
	): void {
		if (shouldShowNotification('file-sync-notifications', 'info')) {
			notificationService.showInfo(message, options);
		}
	}

	showSyncNotification(
		message: string,
		options: {
			operationId?: string;
			duration?: number;
			data?: Record<string, any>;
		} = {},
	): void {
		if (shouldShowNotification('file-sync-notifications', 'sync')) {
			notificationService.showSync(message, options);
		}
	}

	async calculateFileChecksum(content: ArrayBuffer): Promise<string> {
		const hashBuffer = await crypto.subtle.digest('SHA-256', content);
		const hashArray = Array.from(new Uint8Array(hashBuffer));
		return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
	}

	async getLocalFileSyncInfo(
		userId: string,
		username: string,
		docUrl?: string,
	): Promise<FileSyncInfo[]> {
		try {
			if (docUrl) {
				await fileStoreService.initialize(docUrl);
			}

			const allFiles = await fileStoreService.getAllFiles(true, true, false);
			const relevantFiles = allFiles.filter(
				(file) => file.type === 'file' && !isTemporaryFile(file.path),
			);

			const syncInfo: FileSyncInfo[] = [];

			for (const file of relevantFiles) {
				let checksum: string;
				let size: number;

				const cached = this.checksumCache.get(file.id);

				if (
					!file.isDeleted &&
					cached &&
					cached.lastModified === file.lastModified
				) {
					checksum = cached.checksum;
					size = cached.size;
				} else {
					let content: ArrayBuffer;

					if (file.isDeleted) {
						content = new ArrayBuffer(0);
					} else {
						try {
							const storedFile = await fileStoreService.getFile(file.id);
							content = storedFile?.content
								? storedFile.content instanceof ArrayBuffer
									? storedFile.content
									: new TextEncoder().encode(storedFile.content).buffer
								: new ArrayBuffer(0);
						} catch {
							content = new ArrayBuffer(0);
						}
					}

					checksum = await this.calculateFileChecksum(content);
					size = file.isDeleted ? 0 : file.size || content.byteLength;

					if (!file.isDeleted) {
						this.checksumCache.set(file.id, {
							lastModified: file.lastModified,
							checksum,
							size,
						});
					}
				}

				syncInfo.push({
					fileId: file.id,
					fileName: file.name,
					filePath: file.path,
					lastModified: file.lastModified,
					size,
					checksum,
					userId,
					username,
					documentId: file.documentId,
					deleted: file.isDeleted,
				});
			}

			const currentIds = new Set(relevantFiles.map((file) => file.id));
			for (const id of this.checksumCache.keys()) {
				if (!currentIds.has(id)) this.checksumCache.delete(id);
			}

			return syncInfo;
		} catch (error) {
			moduleLog.error('Error getting local file sync info:', error);
			return [];
		}
	}
}

export const fileSyncService = new FileSyncService();
