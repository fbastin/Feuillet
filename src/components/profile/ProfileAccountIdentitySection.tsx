// src/components/profile/ProfileAccountIdentitySection.tsx
import type React from 'react';
import { useEffect, useState } from 'react';

import { t } from '@/i18n';
import { CHELYS_ACCOUNTS_ENABLED } from '../../branding';
import { generateRandomColor } from '../../utils/colorUtils';
import { useAuth } from '../../hooks/useAuth';
import { useChelys } from '../../hooks/useChelys';
import type { User } from '../../types/auth';
import {
	cleanProfileName,
	MAX_PROFILE_NAME_CHARS,
	profileNameProblem,
} from '../../utils/profileName';
import ChelysConnectionSection from './ProfileChelysConnectionSection';

interface ProfileAccountIdentitySectionProps {
	isOpen: boolean;
	isSubmitting: boolean;
	setIsSubmitting: (value: boolean) => void;
	onClose: () => void;
	onError: (message: string) => void;
	onSuccess: (message: string) => void;
}

const ProfileAccountIdentitySection: React.FC<
	ProfileAccountIdentitySectionProps
> = ({
	isOpen,
	isSubmitting,
	setIsSubmitting,
	onClose,
	onError,
	onSuccess,
}) => {
	const { user, updateUser, verifyPassword, updatePassword } = useAuth();
	const { isEnrolled, reauthenticate, renameEnrollment } = useChelys();

	const [username, setUsername] = useState('');
	const [fullName, setFullName] = useState('');
	const [gitEmail, setGitEmail] = useState('');
	const [color, setColor] = useState('');
	const [colorLight, setColorLight] = useState('');
	const [currentPassword, setCurrentPassword] = useState('');
	const [newPassword, setNewPassword] = useState('');
	const [confirmPassword, setConfirmPassword] = useState('');

	const identityChanged =
		!!user && (username !== user.username || newPassword.length > 0);
	const requiresPasswordForChelys = isEnrolled && identityChanged;

	/* biome-ignore lint/correctness/useExhaustiveDependencies: isOpen is an intentional trigger to reseed form fields when the modal reopens. */
	useEffect(() => {
		if (user) {
			setUsername(user.username);
			setFullName(user.name || '');
			setGitEmail(user.gitEmail || '');
			setColor(user.color || generateRandomColor(false));
			setColorLight(user.colorLight || generateRandomColor(true));
		}
	}, [user, isOpen]);

	const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
		e.preventDefault();

		if (!user) return;

		setIsSubmitting(true);
		onError('');
		onSuccess('');

		try {
			if (newPassword) {
				if (newPassword.length < 6) {
					throw new Error(t('New password must be at least 6 characters long'));
				}

				if (newPassword !== confirmPassword) {
					throw new Error(t('New passwords do not match'));
				}

				if (!currentPassword) {
					throw new Error(
						t('Current password is required to set a new password'),
					);
				}

				const isCurrentPasswordValid = await verifyPassword(
					user.id,
					currentPassword,
				);
				if (!isCurrentPasswordValid) {
					throw new Error(t('Current password is incorrect'));
				}

				await updatePassword(user.id, newPassword, currentPassword);
			}

			if (requiresPasswordForChelys && !newPassword) {
				if (!currentPassword) {
					throw new Error(
						t('Current password is required to update your Chelys connection'),
					);
				}
				const isCurrentPasswordValid = await verifyPassword(
					user.id,
					currentPassword,
				);
				if (!isCurrentPasswordValid) {
					throw new Error(t('Current password is incorrect'));
				}
			}

			const name = cleanProfileName(fullName);
			const nameProblem = profileNameProblem(name);
			if (nameProblem === 'too_long') {
				throw new Error(
					t('Your full name takes at most {max} characters', {
						max: MAX_PROFILE_NAME_CHARS,
					}),
				);
			}
			if (nameProblem === 'link') {
				throw new Error(
					t(
						'Your full name cannot hold an address, a link or a domain name: emails would not show it.',
					),
				);
			}

			const commitEmail = gitEmail.trim();
			if (commitEmail && !/\S+@\S+\.\S+/.test(commitEmail)) {
				throw new Error(t('Please enter a valid email address'));
			}

			const updatedUser: User = {
				...user,
				username,
				name: name || undefined,
				gitEmail: commitEmail || undefined,
				color,
				colorLight,
			};

			if (!newPassword) {
				await updateUser(updatedUser);
			}

			if (isEnrolled && identityChanged) {
				if (username !== user.username) {
					await renameEnrollment(username);
				}
				await reauthenticate(newPassword || currentPassword, username);
			}

			onSuccess(t('Profile updated successfully'));
			setCurrentPassword('');
			setNewPassword('');
			setConfirmPassword('');
		} catch (error) {
			onError(error instanceof Error ? error.message : t('An error occurred'));
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<form onSubmit={handleSubmit} className='profile-form'>
			<div className='ui-field' data-spacing='section'>
				<label htmlFor='username'>{t('Username')}</label>
				<input
					type='text'
					id='username'
					value={username}
					onChange={(e) => setUsername(e.target.value)}
					disabled={isSubmitting}
				/>
			</div>

			<div className='ui-field' data-spacing='section'>
				<label htmlFor='full-name'>{t('Full name')}</label>
				<input
					type='text'
					id='full-name'
					autoComplete='name'
					value={fullName}
					onChange={(e) => setFullName(e.target.value)}
					disabled={isSubmitting}
					aria-describedby='full-name-help'
				/>
				<div id='full-name-help' className='ui-note ui-field-hint'>
					{t(
						'How Feuillet names you to others, in the invitations and other emails it sends for you; without it, your username.',
					)}
				</div>
			</div>

			<div className='ui-field' data-spacing='section'>
				<label htmlFor='git-email'>{t('Git commit email')}</label>
				<input
					type='email'
					id='git-email'
					value={gitEmail}
					onChange={(e) => setGitEmail(e.target.value)}
					disabled={isSubmitting}
					aria-describedby='git-email-help'
				/>
				{/* Apart from the account's address, which only recovers it. */}
				<div id='git-email-help' className='ui-note ui-field-hint'>
					{t(
						'The author address of your Git commits, which anyone who sees the repository reads: on GitHub, for example, your noreply address. Your account email is never written there.',
					)}
				</div>
			</div>

			<div className='color-picker-group'>
				<label>{t('Cursor Colors')}</label>
				<div className='color-picker-row'>
					<div className='color-picker-item ui-field' data-spacing='section'>
						<label htmlFor='color'>{t('Dark Theme')}</label>
						<div className='color-picker-wrapper'>
							<input
								type='color'
								id='color'
								value={color}
								onChange={(e) => setColor(e.target.value)}
								disabled={isSubmitting}
							/>
							<span className='color-picker-overlay dark'>{username}</span>
						</div>
					</div>
					<div className='color-picker-item ui-field' data-spacing='section'>
						<label htmlFor='colorLight'>{t('Light Theme')}</label>
						<div className='color-picker-wrapper'>
							<input
								type='color'
								id='colorLight'
								value={colorLight}
								onChange={(e) => setColorLight(e.target.value)}
								disabled={isSubmitting}
							/>
							<span className='color-picker-overlay light'>{username}</span>
						</div>
					</div>
				</div>
			</div>

			<h3>{t('Change Password')}</h3>

			<div className='ui-field' data-spacing='section'>
				<label htmlFor='currentPassword'>{t('Current Password')}</label>
				<input
					type='password'
					id='currentPassword'
					value={currentPassword}
					onChange={(e) => setCurrentPassword(e.target.value)}
					disabled={isSubmitting}
				/>
			</div>

			<div className='ui-field' data-spacing='section'>
				<label htmlFor='newPassword'>{t('New Password')}</label>
				<input
					type='password'
					id='newPassword'
					value={newPassword}
					onChange={(e) => setNewPassword(e.target.value)}
					disabled={isSubmitting}
				/>
			</div>

			<div className='ui-field' data-spacing='section'>
				<label htmlFor='confirmPassword'>{t('Confirm New Password')}</label>
				<input
					type='password'
					id='confirmPassword'
					value={confirmPassword}
					onChange={(e) => setConfirmPassword(e.target.value)}
					disabled={isSubmitting}
				/>
			</div>

			{requiresPasswordForChelys && (
				<div className='ui-message' data-tone='warning'>
					<p>
						{t(
							'Changing your username or password will move your Chelys room. After saving, update the matching username and password in your Chelys app so it re-derives the new room. Enter your current password to confirm.',
						)}
					</p>
				</div>
			)}

			<div
				className='ui-actions'
				data-variant='modal'
				data-align='end'
				data-cross='stretch'
			>
				<button
					type='button'
					className='button secondary'
					onClick={onClose}
					disabled={isSubmitting}
				>
					{t('Cancel')}
				</button>
				<button
					type='submit'
					className='button primary'
					disabled={
						isSubmitting || (requiresPasswordForChelys && !currentPassword)
					}
				>
					{isSubmitting ? t('Saving...') : t('Save Changes')}
				</button>
			</div>

			{CHELYS_ACCOUNTS_ENABLED && (
				<ChelysConnectionSection isSubmitting={isSubmitting} />
			)}
		</form>
	);
};

export default ProfileAccountIdentitySection;
