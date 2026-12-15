// src/components/project/ProjectMembersSection.tsx
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';

import i18next, { t } from '@/i18n';
import { useAuth } from '../../hooks/useAuth';
import {
	type AccessRequest,
	AccountServerError,
	type InviteMailing,
	type MembersChange,
	type ProjectInvite,
	type ProjectInvites,
	type ProjectMember,
	accountSyncService,
} from '../../services/AccountSyncService';
import { displayNameOf, profileNameOf } from '../../utils/profileName';
import { inviteUrl } from '../../utils/urlUtils';
import CopyField from '../common/CopyField';

interface ProjectMembersSectionProps {
	projectId: string;
	projectName: string;
	projectType: string;
	// Someone else now owns the project.
	onOwnerChanged?: (owner: string) => void;
	// Opens the profile, to give one's full name.
	onOpenProfile?: () => void;
}

const errorMessage = (error: unknown): string => {
	const code = error instanceof AccountServerError ? error.code : '';
	if (code === 'unknown_user') return t('No account has this name.');
	if (code === 'already_owner') return t('You already own this project.');
	if (code === 'unknown_member') {
		return t('This account is no longer a member of the project.');
	}
	if (code === 'unreachable') {
		return t('Could not reach the collaboration server.');
	}
	if (code === 'too_many_invites') {
		return t('Too many invitations are pending; take some back first.');
	}
	if (code === 'unknown_request') {
		return t('This request was already answered.');
	}
	return t('Could not manage the collaborators.');
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The message an invitation by email opens in one's mail program, when
// Feuillet does not send it itself.
const mailtoInvitation = (
	email: string,
	link: string,
	projectName: string,
	inviter: string,
): string => {
	const subject = t('Invitation to work on {name} with Feuillet', {
		name: projectName,
	});
	const body = [
		t('{inviter} invites you to work on {name} with Feuillet.', {
			inviter,
			name: projectName,
		}),
		t('Open this link to join the project, signing in or creating an account:'),
		link,
		t('The link works once, for 30 days.'),
	].join('\n\n');
	return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
};

// An invitation sent to an address: by Feuillet, or by one's mail program.
interface Mailing {
	email: string;
	invite: string;
	by: 'feuillet' | 'program';
	/** Why Feuillet could not send it. */
	error?: string;
}

const roleLabel = (role: ProjectMember['role']): string => {
	if (role === 'editor') return t('Can edit');
	return role === 'reviewer' ? t('Can review') : t('Read-only');
};

/**
 * The accounts a project's owner invited, as on Overleaf: they find the
 * project in their list and follow its links when they change. Removing one
 * replaces the link they used.
 */
const ProjectMembersSection: React.FC<ProjectMembersSectionProps> = ({
	projectId,
	projectName,
	projectType,
	onOwnerChanged,
	onOpenProfile,
}) => {
	const [members, setMembers] = useState<ProjectMember[] | null>(null);
	const [username, setUsername] = useState('');
	const [role, setRole] = useState<ProjectMember['role']>('editor');
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	// Personal invitation links; null from a server that has none.
	const [invites, setInvites] = useState<ProjectInvite[] | null>(null);
	const [inviteRole, setInviteRole] = useState<ProjectMember['role']>('editor');
	const [newInvite, setNewInvite] = useState<string | null>(null);
	// Whether the server mails invitations, as Overleaf does.
	const [sends, setSends] = useState<InviteMailing | null>(null);
	// The newest invitation sent to an address.
	const [mailing, setMailing] = useState<Mailing | null>(null);
	const [sending, setSending] = useState(false);
	// The member about to be made the owner, once confirmed.
	const [newOwner, setNewOwner] = useState<string | null>(null);
	// Access requests waiting, as Overleaf's; null from a server without.
	const [requests, setRequests] = useState<AccessRequest[] | null>(null);

	useEffect(() => {
		let cancelled = false;
		accountSyncService
			.accessRequests(projectId)
			.then((found) => {
				if (!cancelled) setRequests(found);
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [projectId]);
	const { user } = useAuth();
	// How invitations name one: the full name of the profile, or the username.
	const inviter = user ? displayNameOf(user) : '';
	const named = Boolean(user && profileNameOf(user));

	const change = useCallback(
		async (update: MembersChange = {}) => {
			setError(null);
			setBusy(true);
			try {
				setMembers(await accountSyncService.projectMembers(projectId, update));
				return true;
			} catch (caught) {
				setError(errorMessage(caught));
				return false;
			} finally {
				setBusy(false);
			}
		},
		[projectId],
	);

	// Granted, the account becomes a member with the role it asked for.
	const decide = async (request: AccessRequest, grant: boolean) => {
		setError(null);
		setBusy(true);
		try {
			setRequests(
				await accountSyncService.accessRequests(
					projectId,
					grant
						? { grant: request.username, name: projectName, type: projectType }
						: { decline: request.username },
				),
			);
		} catch (caught) {
			setError(errorMessage(caught));
			setBusy(false);
			return;
		}
		setBusy(false);
		if (grant) await change({});
	};

	useEffect(() => {
		void change();
	}, [change]);

	const changeInvites = useCallback(
		async (update: {
			create?: { role: ProjectMember['role'] };
			revoke?: string;
			resend?: string;
			email?: string;
			send?: boolean;
		}): Promise<ProjectInvites | null> => {
			setError(null);
			setBusy(true);
			try {
				const result = await accountSyncService.projectInvites(projectId, {
					...update,
					...(update.create ? { name: projectName, type: projectType } : {}),
					...(update.send || update.resend
						? { language: i18next.language }
						: {}),
				});
				if (!result) return null;
				setInvites(result.invites);
				setSends(result.sends);
				if (result.invite) setNewInvite(result.invite.invite);
				return result;
			} catch (caught) {
				setError(errorMessage(caught));
				return null;
			} finally {
				setBusy(false);
			}
		},
		[projectId, projectName, projectType],
	);

	useEffect(() => {
		let current = true;
		accountSyncService
			.projectInvites(projectId)
			.then((result) => {
				if (!current) return;
				setInvites(result?.invites ?? null);
				setSends(result?.sends ?? null);
			})
			.catch(() => {
				if (current) setInvites(null);
			});
		return () => {
			current = false;
		};
	}, [projectId]);

	const openMail = (email: string, invite: string) => {
		const link = document.createElement('a');
		link.href = mailtoInvitation(
			email,
			inviteUrl(invite),
			projectName,
			inviter,
		);
		link.click();
	};

	const expiry = (invite: ProjectInvite) =>
		new Date(invite.expiresAt).toLocaleDateString(undefined, {
			dateStyle: 'long',
		});

	const invite = async (event: React.FormEvent) => {
		event.preventDefault();
		const name = username.trim();
		if (!name) return;
		setMailing(null);
		// An address, as on Overleaf: a personal invitation, mailed by
		// Feuillet, or else by one's mail program.
		if (EMAIL.test(name)) {
			const byFeuillet = sends === 'yes';
			setSending(byFeuillet);
			const result = await changeInvites({
				create: { role },
				email: name,
				...(byFeuillet ? { send: true } : {}),
			});
			setSending(false);
			const created = result?.invite?.invite;
			if (!created) return;
			setUsername('');
			if (byFeuillet) {
				setMailing({
					email: name,
					invite: created,
					by: 'feuillet',
					...(result.mailed
						? {}
						: { error: result.mailError ?? 'mail_failed' }),
				});
				return;
			}
			setMailing({ email: name, invite: created, by: 'program' });
			openMail(name, created);
			return;
		}
		const added = await change({
			add: { username: name, role },
			name: projectName,
			type: projectType,
		});
		if (added) setUsername('');
	};

	// As Overleaf's "Resend": the invitation mailed again.
	const resend = async (invite: ProjectInvite) => {
		if (!invite.email) return;
		const result = await changeInvites({ resend: invite.invite });
		if (!result) return;
		setMailing({
			email: invite.email,
			invite: invite.invite,
			by: 'feuillet',
			...(result.mailed ? {} : { error: result.mailError ?? 'mail_failed' }),
		});
	};

	const notSent = (mail: Mailing): string =>
		mail.error === 'mail_quota'
			? t(
					'Feuillet has sent too many emails today, so the invitation to {email} was not sent: copy its link and send it yourself.',
					{ email: mail.email },
				)
			: t(
					'The invitation could not be sent to {email}: copy its link and send it yourself.',
					{ email: mail.email },
				);
	const sentByFeuillet = mailing?.by === 'feuillet' && !mailing.error;

	// As Overleaf's "Make owner": the member owns the project, and one stays
	// on as an editor.
	const makeOwner = async (username: string) => {
		const changed = await change({
			transfer: username,
			name: projectName,
			type: projectType,
		});
		setNewOwner(null);
		if (changed) onOwnerChanged?.(username);
	};

	return (
		<section className='ui-stack' data-gap='xs' data-role='share-invite'>
			<strong>{t('Invite collaborators')}</strong>
			<form className='project-share-invite' onSubmit={invite}>
				<input
					id='share-invite-username'
					className='ui-field-control'
					type='text'
					autoComplete='off'
					placeholder={t('Account name or email address')}
					aria-label={t('Account name or email address')}
					value={username}
					onChange={(event) => setUsername(event.target.value)}
				/>
				<select
					id='share-invite-role'
					className='ui-field-control'
					aria-label={t('Role')}
					value={role}
					onChange={(event) =>
						setRole(event.target.value as ProjectMember['role'])
					}
				>
					<option value='editor'>{roleLabel('editor')}</option>
					<option value='reviewer'>{roleLabel('reviewer')}</option>
					<option value='reader'>{roleLabel('reader')}</option>
				</select>
				<button
					type='submit'
					className='button primary'
					data-state={sending ? 'loading' : undefined}
					disabled={busy || !username.trim()}
				>
					{/* Sending may take some seconds. */}
					{sending ? t('Sending…') : t('Invite')}
				</button>
			</form>
			<p className='ui-meta'>
				{sends === 'yes'
					? t(
							'Enter the name of their account on this server: they find the project in their list. Or enter their email address: Feuillet sends them an invitation.',
						)
					: t(
							'Enter the name of their account on this server: they find the project in their list. Or enter their email address: your mail program opens with an invitation link to send them.',
						)}{' '}
				{t(
					'Reviewers comment and suggest changes, which editors accept or reject.',
				)}
				{sends === 'yes' && user && !named && (
					<>
						{' '}
						<span data-role='invite-name-hint'>
							{t(
								'The invitation names you {username}: for your full name, give it in your profile.',
								{ username: user.username },
							)}
							{onOpenProfile && (
								<>
									{' '}
									<button
										type='button'
										className='link-button'
										data-action='open-profile-name'
										onClick={onOpenProfile}
									>
										{t('Give my full name')}
									</button>
								</>
							)}
						</span>
					</>
				)}
				{sends === 'unconfirmed' && (
					<>
						{' '}
						<span data-role='invite-confirm-email'>
							{t(
								'For Feuillet to send invitations itself, confirm your account email in your profile.',
							)}
						</span>
					</>
				)}
			</p>
			{mailing?.by === 'feuillet' &&
				(mailing.error ? (
					<div
						className='ui-message'
						data-tone='warning'
						data-role='invite-not-sent'
					>
						{notSent(mailing)}{' '}
						<a
							href={mailtoInvitation(
								mailing.email,
								inviteUrl(mailing.invite),
								projectName,
								inviter,
							)}
						>
							{t('Open it in my mail program')}
						</a>
					</div>
				) : (
					<div
						className='ui-message'
						data-tone='success'
						data-role='invite-sent'
					>
						{t('The invitation was sent to {email}.', {
							email: mailing.email,
						})}
					</div>
				))}
			{invites && (
				<div className='ui-stack' data-gap='xs' data-role='share-invitations'>
					<p className='ui-meta'>
						{t(
							'Or make a personal invitation link: whoever opens it signs in, or creates an account, and joins the project. It works once, for 30 days.',
						)}
					</p>
					<div className='project-share-invite'>
						<select
							id='share-invite-link-role'
							className='ui-field-control'
							aria-label={t('Role')}
							value={inviteRole}
							onChange={(event) =>
								setInviteRole(event.target.value as ProjectMember['role'])
							}
						>
							<option value='editor'>{roleLabel('editor')}</option>
							<option value='reviewer'>{roleLabel('reviewer')}</option>
							<option value='reader'>{roleLabel('reader')}</option>
						</select>
						<button
							type='button'
							className='button secondary'
							data-action='create-invite'
							disabled={busy}
							onClick={() => {
								setMailing(null);
								void changeInvites({ create: { role: inviteRole } });
							}}
						>
							{t('Make an invitation link')}
						</button>
					</div>
					{newInvite &&
						invites.some((entry) => entry.invite === newInvite) &&
						!(sentByFeuillet && mailing?.invite === newInvite) && (
							<>
								<CopyField
									id='share-invite-url'
									label={t('Send this link to the person you invite')}
									value={inviteUrl(newInvite)}
								/>
								{mailing?.by === 'program' && mailing.invite === newInvite && (
									<p className='ui-meta' data-role='invite-mailed'>
										{t(
											'Your mail program opened with the invitation for {email}. If not, copy the link and send it.',
											{ email: mailing.email },
										)}{' '}
										<a
											href={mailtoInvitation(
												mailing.email,
												inviteUrl(newInvite),
												projectName,
												inviter,
											)}
										>
											{t('Open the email again')}
										</a>
									</p>
								)}
							</>
						)}
					{invites.length > 0 && (
						<ul className='project-share-members' id='share-invites'>
							{invites.map((invite) => (
								<li
									key={invite.invite}
									className='project-share-member'
									data-invite={invite.invite}
								>
									<span>
										{invite.email
											? t('{email}, invited as {role}', {
													email: invite.email,
													role: roleLabel(invite.role),
												})
											: t('Invitation as {role}', {
													role: roleLabel(invite.role),
												})}
									</span>
									<span className='ui-meta'>
										{t('until {date}', { date: expiry(invite) })}
									</span>
									{invite.email && sends === 'yes' && (
										<button
											type='button'
											className='button secondary'
											data-action='resend-invite'
											disabled={busy}
											onClick={() => void resend(invite)}
										>
											{t('Resend')}
										</button>
									)}
									<button
										type='button'
										className='button secondary'
										data-action='copy-invite'
										onClick={() =>
											void navigator.clipboard
												.writeText(inviteUrl(invite.invite))
												.catch(() => {})
										}
									>
										{t('Copy')}
									</button>
									<button
										type='button'
										className='button secondary'
										data-action='revoke-invite'
										disabled={busy}
										onClick={() =>
											void changeInvites({ revoke: invite.invite })
										}
									>
										{t('Take back')}
									</button>
								</li>
							))}
						</ul>
					)}
				</div>
			)}
			{error && (
				<div className='ui-message' data-tone='warning'>
					{error}
				</div>
			)}
			{requests && requests.length > 0 && (
				<div className='ui-stack' data-gap='xs' data-role='access-requests'>
					<strong>{t('Access requests')}</strong>
					<ul className='project-share-members project-share-requests'>
						{requests.map((request) => (
							<li
								key={request.username}
								className='project-share-member'
								data-username={request.username}
							>
								<span>{request.username}</span>
								<span className='ui-meta'>
									{request.role === 'editor'
										? t('Asks to edit')
										: t('Asks to review')}
								</span>
								<button
									type='button'
									className='button primary'
									data-action='grant-request'
									disabled={busy}
									onClick={() => void decide(request, true)}
								>
									{t('Grant')}
								</button>
								<button
									type='button'
									className='button secondary'
									data-action='decline-request'
									disabled={busy}
									onClick={() => void decide(request, false)}
								>
									{t('Decline')}
								</button>
							</li>
						))}
					</ul>
				</div>
			)}
			{members &&
				(members.length === 0 ? (
					<p className='ui-meta'>
						{invites?.length
							? t('No one has joined yet.')
							: t('No one is invited yet.')}
					</p>
				) : (
					<ul className='project-share-members' id='share-members'>
						{members.map((member) => (
							<li
								key={member.username}
								className='project-share-member'
								data-username={member.username}
							>
								<span>{member.username}</span>
								<span className='ui-meta'>{roleLabel(member.role)}</span>
								<button
									type='button'
									className='button secondary'
									data-action='make-owner'
									disabled={busy}
									onClick={() => setNewOwner(member.username)}
								>
									{t('Make owner')}
								</button>
								<button
									type='button'
									className='button secondary'
									disabled={busy}
									onClick={() => void change({ remove: member.username })}
								>
									{t('Remove')}
								</button>
							</li>
						))}
					</ul>
				))}
			{newOwner && (
				<div
					className='ui-message ui-stack'
					data-tone='warning'
					data-gap='xs'
					data-role='owner-confirmation'
				>
					<span>
						{t(
							'Make {username} the owner of this project? You will stay on as an editor, but only the new owner will invite or remove collaborators, replace the links and delete the project.',
							{ username: newOwner },
						)}
					</span>
					<div className='ui-actions'>
						<button
							type='button'
							className='button primary'
							data-action='confirm-make-owner'
							disabled={busy}
							onClick={() => void makeOwner(newOwner)}
						>
							{t('Change owner')}
						</button>
						<button
							type='button'
							className='button secondary'
							disabled={busy}
							onClick={() => setNewOwner(null)}
						>
							{t('Cancel')}
						</button>
					</div>
				</div>
			)}
		</section>
	);
};

export default ProjectMembersSection;
