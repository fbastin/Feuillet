// extras/bibliography/zotero/ZoteroConnectionModal.tsx
import { t } from '@/i18n';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';

import { APP_NAME } from '@/branding';
import Modal from '@/components/common/Modal';
import { ZoteroIcon } from './Icon';
import {
	type ZoteroKeyCheck,
	type ZoteroKeyInfo,
	zoteroAPIService,
} from './ZoteroAPIService';

const ZOTERO_NEW_KEY_URL =
	'https://www.zotero.org/settings/keys/new?name=Feuillet&library_access=1&notes_access=0&write_access=0&all_groups=read';

function keyProblem(check: Exclude<ZoteroKeyCheck, { ok: true }>): string {
	switch (check.reason) {
		case 'unknown-key':
			return t(
				'Zotero does not know this key: copy it again from zotero.org, Settings → Security.',
			);
		case 'unreachable':
			return t('Cannot reach Zotero (api.zotero.org): check your connection.');
		default:
			return t('Zotero answered with an error ({status}): try again later.', {
				status: check.status,
			});
	}
}

interface ZoteroConnectionModalProps {
	isOpen: boolean;
	onClose: () => void;
	onConnect: (
		apiKey: string,
		userId: string,
		libraryId: string,
		libraryType: 'user' | 'group',
	) => Promise<void>;
	existingApiKey?: string;
}

const ZoteroConnectionModal: React.FC<ZoteroConnectionModalProps> = ({
	isOpen,
	onClose,
	onConnect,
	existingApiKey,
}) => {
	const [step, setStep] = useState<'credentials' | 'library'>('credentials');
	const [apiKey, setApiKey] = useState('');
	const [account, setAccount] = useState<ZoteroKeyInfo | null>(null);
	const [libraries, setLibraries] = useState<
		Array<{ id: string; name: string; type: 'user' | 'group' }>
	>([]);
	const [selectedLibrary, setSelectedLibrary] = useState('');
	const [selectedLibraryType, setSelectedLibraryType] = useState<
		'user' | 'group'
	>('user');
	const [isLoading, setIsLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	/** Checks the key with Zotero, then lists the libraries it may read. */
	const checkKeyAndLoadLibraries = useCallback(
		async (key: string): Promise<boolean> => {
			setIsLoading(true);
			setError(null);
			try {
				const check = await zoteroAPIService.checkKey(key);
				if (!check.ok) {
					setError(keyProblem(check));
					return false;
				}
				const info = check.info;
				if (!info.personalLibrary && !info.groupLibraries) {
					setError(
						t(
							'This key does not allow reading your library: on zotero.org, Settings → Security, edit the key and check “Allow library access”.',
						),
					);
					return false;
				}
				const libs = await zoteroAPIService.getUserLibraries(
					key,
					info.userId,
					info.personalLibrary,
				);
				if (libs.length === 0) {
					setError(
						t(
							'This key reads only group libraries, and Zotero lists none for this account.',
						),
					);
					return false;
				}
				setAccount(info);
				setLibraries(libs);
				setSelectedLibrary(libs[0].id);
				setSelectedLibraryType(libs[0].type);
				return true;
			} catch {
				setError(t('Failed to load libraries'));
				return false;
			} finally {
				setIsLoading(false);
			}
		},
		[],
	);

	const handleCredentialsSubmit = async () => {
		const key = apiKey.trim();
		if (!key) {
			setError(t('Enter your Zotero API key'));
			return;
		}
		if (await checkKeyAndLoadLibraries(key)) {
			setApiKey(key);
			setStep('library');
		}
	};

	const handleLibrarySubmit = async () => {
		if (!selectedLibrary || !account) {
			setError(t('Please select a library'));
			return;
		}

		setIsLoading(true);
		try {
			await onConnect(
				apiKey,
				account.userId,
				selectedLibrary,
				selectedLibraryType,
			);
			onClose();
		} catch {
			setError(t('Connection failed'));
		} finally {
			setIsLoading(false);
		}
	};

	const handleLibraryChange = (libraryId: string) => {
		setSelectedLibrary(libraryId);
		const library = libraries.find((lib) => lib.id === libraryId);
		if (library) {
			setSelectedLibraryType(library.type);
		}
	};

	useEffect(() => {
		if (!isOpen) return;
		setLibraries([]);
		setSelectedLibrary('');
		setAccount(null);
		setError(null);
		if (existingApiKey) {
			// The stored key is checked again: it may have been revoked or
			// narrowed on zotero.org since. If it fails, its form says why.
			setApiKey(existingApiKey);
			setStep('library');
			void checkKeyAndLoadLibraries(existingApiKey).then((ok) => {
				if (!ok) setStep('credentials');
			});
		} else {
			setStep('credentials');
			setApiKey('');
		}
	}, [isOpen, existingApiKey, checkKeyAndLoadLibraries]);

	return (
		<Modal
			isOpen={isOpen}
			onClose={onClose}
			title={t('Connect to Zotero')}
			icon={ZoteroIcon}
			size='medium'
		>
			<div className='ui-stack' data-gap='lg'>
				{step === 'credentials' && (
					<div className='ui-stack' data-gap='lg'>
						<p className='ui-note'>
							{t(
								'Paste a private key from your Zotero account: on zotero.org, Settings → Security → Create new private key, with “Allow library access” checked (and read access to groups for a group library). {app} finds your user ID from the key.',
								{ app: APP_NAME },
							)}
						</p>
						<a
							href={ZOTERO_NEW_KEY_URL}
							target='_blank'
							rel='noopener noreferrer'
						>
							{t('Create a key on zotero.org')}
						</a>

						<div className='ui-field' data-spacing='section'>
							<label htmlFor='zotero-api-key'>{t('API Key:')}</label>
							<input
								id='zotero-api-key'
								type='password'
								autoComplete='off'
								value={apiKey}
								onChange={(e) => setApiKey(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === 'Enter' && apiKey.trim() && !isLoading) {
										void handleCredentialsSubmit();
									}
								}}
								placeholder={t('Enter your Zotero API key')}
								disabled={isLoading}
							/>
						</div>

						{error && (
							<div className='ui-message' data-tone='error'>
								{error}
							</div>
						)}

						<div className='ui-actions' data-gap='md' data-cross='stretch'>
							<button
								type='button'
								className='button primary'
								onClick={handleCredentialsSubmit}
								disabled={isLoading || !apiKey.trim()}
							>
								{isLoading ? t('Connecting...') : t('Connect')}
							</button>
							<button
								type='button'
								className='button secondary'
								onClick={onClose}
							>
								{t('Cancel')}
							</button>
						</div>
					</div>
				)}

				{step === 'library' && (
					<div className='ui-stack' data-gap='lg'>
						<p className='ui-note'>
							{t('Select a Zotero library to use for this project.')}
						</p>
						{account && (
							<p className='ui-note'>
								{t('Zotero account: {name}', { name: account.accountName })}
							</p>
						)}

						<div className='ui-field' data-spacing='section'>
							<label htmlFor='zotero-library'>{t('Library:')}</label>
							<select
								id='zotero-library'
								value={selectedLibrary}
								onChange={(e) => handleLibraryChange(e.target.value)}
								disabled={isLoading}
							>
								<option value=''>{t('Select a library...')}</option>
								{libraries.map((lib) => (
									<option key={lib.id} value={lib.id}>
										{lib.type === 'user' ? t('My library') : lib.name} (
										{lib.type === 'user' ? t('Personal') : t('Group')})
									</option>
								))}
							</select>
						</div>

						{error && (
							<div className='ui-message' data-tone='error'>
								{error}
							</div>
						)}

						<div className='ui-actions' data-gap='md' data-cross='stretch'>
							<button
								type='button'
								className='button primary'
								onClick={handleLibrarySubmit}
								disabled={isLoading || !selectedLibrary}
							>
								{isLoading ? t('Connecting...') : t('Connect')}
							</button>
							<button
								type='button'
								className='button secondary'
								onClick={() => setStep('credentials')}
								disabled={isLoading}
							>
								{t('Back')}
							</button>
						</div>
					</div>
				)}
			</div>
		</Modal>
	);
};

export default ZoteroConnectionModal;
