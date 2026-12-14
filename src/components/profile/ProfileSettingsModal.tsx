// src/components/profile/ProfileSettingsModal.tsx
import type React from 'react';
import { useEffect, useState } from 'react';

import type { GuideTopic } from '@/guide';
import { t } from '@/i18n';
import { useAuth } from '../../hooks/useAuth';
import Modal from '../common/Modal';
import { UserIcon } from '../common/Icons';
import ProfileAccountIdentitySection from './ProfileAccountIdentitySection';
import ProfileAssistantsSection from './ProfileAssistantsSection';
import ProfileDevicesSection from './ProfileDevicesSection';
import ProfileGitSection from './ProfileGitSection';
import ProfileSignInSection from './ProfileSignInSection';
import ProfileRecoveryEmailSection from './ProfileRecoveryEmailSection';
import ProfileRecoverySection from './ProfileRecoverySection';
import ProfileTwoFactorSection from './ProfileTwoFactorSection';
import ProfileServerAccountSection from './ProfileServerAccountSection';
import BrowserStorageSection from './ProfileBrowserStorageSection';
import LocalStorageDataSection from './ProfileLocalStorageDataSection';

export type ProfileSettingsTab =
	| 'account'
	| 'devices'
	| 'data'
	| 'assistants'
	| 'git';

/** Opens the profile at a tab: {detail: {tab}}, from anywhere in the app. */
export const OPEN_PROFILE_EVENT = 'open-profile-settings';

interface ProfileSettingsModalProps {
	isOpen: boolean;
	onClose: () => void;
	initialTab?: ProfileSettingsTab;
}

// The guide's page on each tab.
const HELP_OF_TAB: Record<ProfileSettingsTab, GuideTopic> = {
	account: 'account',
	devices: 'devices',
	data: 'accountData',
	assistants: 'claude',
	git: 'gitToken',
};

const ProfileSettingsModal: React.FC<ProfileSettingsModalProps> = ({
	isOpen,
	onClose,
	initialTab = 'account',
}) => {
	const { user } = useAuth();
	const [tab, setTab] = useState<ProfileSettingsTab>(initialTab);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [successMessage, setSuccessMessage] = useState<string | null>(null);

	useEffect(() => {
		if (isOpen) setTab(initialTab);
	}, [isOpen, initialTab]);

	return (
		<Modal
			isOpen={isOpen}
			onClose={onClose}
			title={t('Profile Settings')}
			size='medium'
			icon={UserIcon}
			help={HELP_OF_TAB[tab]}
		>
			<div className='ui-tab-list' data-role='panel' data-variant='switcher'>
				<button
					type='button'
					className={`ui-tab ${tab === 'account' ? 'active' : ''}`}
					onClick={() => setTab('account')}
				>
					{t('Account')}
				</button>
				<button
					type='button'
					className={`ui-tab ${tab === 'devices' ? 'active' : ''}`}
					data-tab='devices'
					onClick={() => setTab('devices')}
				>
					{t('Devices')}
				</button>
				<button
					type='button'
					className={`ui-tab ${tab === 'data' ? 'active' : ''}`}
					onClick={() => setTab('data')}
				>
					{t('Data')}
				</button>
				<button
					type='button'
					className={`ui-tab ${tab === 'assistants' ? 'active' : ''}`}
					data-tab='assistants'
					onClick={() => setTab('assistants')}
				>
					{t('Assistants')}
				</button>
				<button
					type='button'
					className={`ui-tab ${tab === 'git' ? 'active' : ''}`}
					data-tab='git'
					onClick={() => setTab('git')}
				>
					{t('Git')}
				</button>
			</div>

			<br />

			{error && (
				<div className='ui-message' data-tone='error'>
					{error}
				</div>
			)}
			{successMessage && (
				<div className='ui-message' data-tone='success'>
					{successMessage}
				</div>
			)}

			{tab === 'account' ? (
				<>
					<ProfileAccountIdentitySection
						isOpen={isOpen}
						isSubmitting={isSubmitting}
						setIsSubmitting={setIsSubmitting}
						onClose={onClose}
						onError={setError}
						onSuccess={setSuccessMessage}
					/>
					<ProfileServerAccountSection
						isSubmitting={isSubmitting}
						setIsSubmitting={setIsSubmitting}
						onError={setError}
						onSuccess={setSuccessMessage}
					/>
					<ProfileSignInSection provider='google' />
					<ProfileSignInSection provider='orcid' />
					<ProfileRecoveryEmailSection />
					<ProfileTwoFactorSection />
					<ProfileRecoverySection />
				</>
			) : tab === 'assistants' ? (
				<ProfileAssistantsSection />
			) : tab === 'git' ? (
				<ProfileGitSection />
			) : tab === 'devices' ? (
				<ProfileDevicesSection />
			) : (
				user && (
					<>
						<BrowserStorageSection
							isSubmitting={isSubmitting}
							setIsSubmitting={setIsSubmitting}
							onError={setError}
							onSuccess={setSuccessMessage}
						/>
						<LocalStorageDataSection
							user={user}
							isSubmitting={isSubmitting}
							setIsSubmitting={setIsSubmitting}
							onError={setError}
							onSuccess={setSuccessMessage}
						/>
					</>
				)
			)}
		</Modal>
	);
};

export default ProfileSettingsModal;
