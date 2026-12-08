// extras/bibliography/zotero/ZoteroPanel.tsx
import { t } from '@/i18n';
import type React from 'react';
import { useEffect, useState } from 'react';

import type { BibliographyPanelProps } from '@/plugins/PluginInterface';
import { useSecrets } from '@/hooks/useSecrets';
import { useProperties } from '@/hooks/useProperties';
import { useBibliography } from '@/hooks/useBibliography';
import {
	RepositoryIcon,
	DisconnectIcon,
	ReceiveIcon,
	SendIcon,
	UpdateIcon,
} from '@/components/common/Icons';
import type { ZoteroCollectionPath } from './ZoteroAPIService';
import { zoteroService } from './ZoteroService';
import ZoteroConnectionModal from './ZoteroConnectionModal';

/** The select's value for making a collection. */
const NEW_COLLECTION = '\u0000new';

function getCurrentProjectId(): string | undefined {
	const urlHash = window.location.hash.substring(1);
	const fragments = urlHash.split('/');
	const yjsFragment = fragments.find((f) => f.startsWith('yjs='));
	return yjsFragment ? yjsFragment.slice(4) : undefined;
}

const ZoteroPanel: React.FC<BibliographyPanelProps> = ({ className = '' }) => {
	const secrets = useSecrets();
	const properties = useProperties();
	const {
		importAllExternal,
		updateAllLocal,
		isBulkOperating,
		targetBibFile,
		externalEntries,
		localEntries,
		handleRefresh,
		canExport,
		isExportable,
		differencesOf,
		canSendChanges,
		sendEntries,
	} = useBibliography();
	const [showModal, setShowModal] = useState(false);
	const [existingCredentials, setExistingCredentials] = useState<{
		apiKey: string;
		userId: string;
	} | null>(null);
	const [connectionStatus, setConnectionStatus] = useState(
		zoteroService.getConnectionStatus(),
	);
	const [collections, setCollections] = useState<ZoteroCollectionPath[]>([]);
	const [sendCollection, setSendCollection] = useState('');
	const [newCollection, setNewCollection] = useState<string | null>(null);
	const [creating, setCreating] = useState(false);
	const [collectionError, setCollectionError] = useState('');

	useEffect(() => {
		zoteroService.setSecretsContext(secrets);
		zoteroService.setPropertiesContext(properties);
	}, [secrets, properties]);

	useEffect(() => {
		const unsubscribe = zoteroService.addStatusListener(setConnectionStatus);
		return unsubscribe;
	}, []);

	useEffect(() => {
		const checkCredentials = async () => {
			const creds = await zoteroService.getStoredCredentials();
			setExistingCredentials(creds);
			if (creds) {
				const projectId = getCurrentProjectId();
				await zoteroService.autoConnect(projectId);
			}
		};
		checkCredentials();
	}, []);

	// The library's collections, for where sent entries go.
	useEffect(() => {
		if (connectionStatus !== 'connected') return;
		let cancelled = false;
		const projectId = getCurrentProjectId();
		zoteroService
			.getCollections(projectId)
			.then((list) => {
				if (cancelled) return;
				setCollections(list);
				let chosen = zoteroService.getSendCollection(projectId);
				if (chosen && !list.some((collection) => collection.key === chosen)) {
					// Gone from Zotero: the library's top again.
					zoteroService.setSendCollection('', projectId);
					chosen = '';
				}
				setSendCollection(chosen);
			})
			.catch(() => {
				if (!cancelled)
					setSendCollection(zoteroService.getSendCollection(projectId));
			});
		return () => {
			cancelled = true;
		};
	}, [connectionStatus]);

	const chooseCollection = (value: string) => {
		setCollectionError('');
		if (value === NEW_COLLECTION) {
			setNewCollection('');
			return;
		}
		setNewCollection(null);
		setSendCollection(value);
		zoteroService.setSendCollection(value, getCurrentProjectId());
	};

	const createCollection = async () => {
		const name = newCollection?.trim();
		if (!name) return;
		setCreating(true);
		setCollectionError('');
		const projectId = getCurrentProjectId();
		const made = await zoteroService.createCollection(name, projectId);
		setCreating(false);
		if ('error' in made) {
			setCollectionError(made.error);
			return;
		}
		setCollections((list) =>
			[...list, { key: made.key, path: name }].sort((a, b) =>
				a.path.localeCompare(b.path),
			),
		);
		setNewCollection(null);
		setSendCollection(made.key);
		zoteroService.setSendCollection(made.key, projectId);
	};

	const handleConnect = async (
		apiKey: string,
		userId: string,
		libraryId: string,
		libraryType: 'user' | 'group',
	) => {
		const projectId = getCurrentProjectId();
		await zoteroService.connect(
			apiKey,
			userId,
			libraryId,
			libraryType,
			projectId,
		);
		const creds = await zoteroService.getStoredCredentials();
		setExistingCredentials(creds);
		await handleRefresh();
	};

	const handleDisconnect = async () => {
		const projectId = getCurrentProjectId();
		await zoteroService.disconnect(projectId);
		setExistingCredentials(null);
	};

	const linked = (entry: (typeof localEntries)[number]) =>
		externalEntries.some(
			(ext) =>
				(ext.remoteId && ext.remoteId === entry.remoteId) ||
				ext.key === entry.key,
		);
	// Unknown differences count: Update did so before comparisons.
	const hasUpdatable = localEntries.some((entry) => {
		const difference = differencesOf(entry);
		return (
			linked(entry) &&
			(!difference ||
				difference.changed.length > 0 ||
				difference.missing.length > 0)
		);
	});
	const hasImportable = externalEntries.some((e) => !e.isImported);
	const newCount = localEntries.filter(isExportable).length;
	const changedCount = canSendChanges
		? localEntries.filter(
				(entry) => (differencesOf(entry)?.changed.length ?? 0) > 0,
			).length
		: 0;
	const sendTitle = [
		newCount > 0 &&
			t('Add to Zotero the {count} local entries it does not have', {
				count: newCount,
			}),
		changedCount > 0 &&
			t('Give Zotero the changes of {count} linked entries', {
				count: changedCount,
			}),
	]
		.filter(Boolean)
		.join('\n');

	return (
		<div className={`ui-stack ${className}`} data-gap='sm'>
			{connectionStatus === 'disconnected' && (
				<div
					className='ui-card ui-stack'
					data-gap='sm'
					data-padding='md'
					data-surface='secondary'
				>
					<p>
						{t('Connect to your Zotero library to access your bibliography.')}
					</p>
					<div
						className='ui-toolbar'
						data-width='full'
						data-justify='between'
						data-gap='md'
					>
						<div
							className='ui-toolbar-actions'
							data-role='primary'
							data-gap='sm'
						>
							<button
								type='button'
								className='button primary'
								onClick={() => setShowModal(true)}
							>
								{t('Connect to Zotero')}
							</button>
						</div>
						<div
							className='ui-toolbar-actions'
							data-role='secondary'
							data-gap='xs'
						>
							<button
								type='button'
								className='button secondary icon-only'
								onClick={handleDisconnect}
								title={t('Disconnect (deletes API key)')}
							>
								<DisconnectIcon />
							</button>
						</div>
					</div>
				</div>
			)}

			{connectionStatus === 'connected' && (
				<div
					className='ui-card ui-stack'
					data-gap='sm'
					data-padding='md'
					data-surface='secondary'
				>
					<div
						className='ui-toolbar'
						data-width='full'
						data-justify='between'
						data-gap='md'
					>
						<div
							className='ui-toolbar-actions'
							data-role='primary'
							data-gap='sm'
						>
							<button
								type='button'
								className='button secondary'
								onClick={updateAllLocal}
								disabled={isBulkOperating || !hasUpdatable}
								title={t('Update all local entries from Zotero')}
							>
								<UpdateIcon />
								{t('Update')}
							</button>
							<button
								type='button'
								className='button secondary icon-only'
								onClick={importAllExternal}
								disabled={isBulkOperating || !targetBibFile || !hasImportable}
								title={t('Import all unimported Zotero entries')}
							>
								<ReceiveIcon />
							</button>
							<button
								type='button'
								className='button secondary icon-only'
								onClick={() => void sendEntries(localEntries)}
								disabled={
									isBulkOperating || !canExport || newCount + changedCount === 0
								}
								title={sendTitle || t('Zotero has all the local entries')}
							>
								<SendIcon />
							</button>
						</div>
						<div
							className='ui-toolbar-actions'
							data-role='secondary'
							data-gap='xs'
						>
							<button
								type='button'
								className='button secondary icon-only'
								onClick={() => setShowModal(true)}
								title={t('Change library')}
							>
								<RepositoryIcon />
							</button>
							<button
								type='button'
								className='button secondary icon-only'
								onClick={handleDisconnect}
								title={t('Disconnect (deletes API key)')}
							>
								<DisconnectIcon />
							</button>
						</div>
					</div>
					<div className='ui-field'>
						<label htmlFor='zotero-send-collection'>
							{t('New entries go to:')}
						</label>
						<select
							id='zotero-send-collection'
							value={newCollection !== null ? NEW_COLLECTION : sendCollection}
							onChange={(e) => chooseCollection(e.target.value)}
							disabled={creating}
						>
							<option value=''>{t('The library, in no collection')}</option>
							{collections.map((collection) => (
								<option key={collection.key} value={collection.key}>
									{collection.path}
								</option>
							))}
							<option value={NEW_COLLECTION}>{t('New collection…')}</option>
						</select>
					</div>
					{newCollection !== null && (
						<form
							className='ui-toolbar'
							data-role='new-collection'
							data-gap='sm'
							onSubmit={(e) => {
								e.preventDefault();
								void createCollection();
							}}
						>
							<input
								id='zotero-new-collection'
								type='text'
								value={newCollection}
								placeholder={t('Collection name')}
								aria-label={t('Collection name')}
								onChange={(e) => setNewCollection(e.target.value)}
								disabled={creating}
							/>
							<button
								type='submit'
								className='button secondary'
								disabled={creating || !newCollection.trim()}
							>
								{t('Create')}
							</button>
							<button
								type='button'
								className='button secondary'
								onClick={() => {
									setNewCollection(null);
									setCollectionError('');
								}}
								disabled={creating}
							>
								{t('Cancel')}
							</button>
						</form>
					)}
					{collectionError && (
						<p className='ui-message' data-tone='error'>
							{collectionError}
						</p>
					)}
				</div>
			)}

			{connectionStatus === 'connecting' && (
				<div
					className='ui-card ui-stack'
					data-gap='sm'
					data-padding='md'
					data-surface='secondary'
				>
					<p>{t('Connecting to Zotero...')}</p>
				</div>
			)}

			{connectionStatus === 'error' && (
				<div
					className='ui-card ui-stack'
					data-gap='sm'
					data-padding='md'
					data-surface='secondary'
				>
					<p className='ui-message' data-tone='error'>
						{t('Failed to connect to {provider}', { provider: 'Zotero' })}
					</p>
					<div
						className='ui-toolbar'
						data-width='full'
						data-justify='between'
						data-gap='md'
					>
						<div
							className='ui-toolbar-actions'
							data-role='primary'
							data-gap='sm'
						>
							<button
								type='button'
								className='button primary'
								onClick={() => setShowModal(true)}
							>
								{t('Reconnect')}
							</button>
						</div>
						<div
							className='ui-toolbar-actions'
							data-role='secondary'
							data-gap='xs'
						>
							<button
								type='button'
								className='button secondary icon-only'
								onClick={handleDisconnect}
								title={t('Disconnect (deletes API key)')}
							>
								<DisconnectIcon />
							</button>
						</div>
					</div>
				</div>
			)}
			<ZoteroConnectionModal
				isOpen={showModal}
				onClose={() => setShowModal(false)}
				onConnect={handleConnect}
				existingApiKey={existingCredentials?.apiKey}
			/>
		</div>
	);
};

export default ZoteroPanel;
