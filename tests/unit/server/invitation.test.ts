/**
 * @jest-environment node
 */
// What a personal invitation's link says before it is accepted
// (POST /share/invitation): who invites, to which project, with what role,
// and the address it was mailed to, for the page the link opens; nothing
// once it was used, taken back or expired. The real accounts, shares and
// mail modules, a stand-in for SMTP.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

const { createAccounts } = require('../../../server/collab/accounts.js');
const { createShares } = require('../../../server/collab/shares.js');
const { createMailer } = require('../../../server/collab/mail.js');

interface Mail {
	to: string;
	subject: string;
	text: string;
}

const PASSWORD = 'correct horse battery';

describe('what an invitation link says', () => {
	let dir: string;
	let server: http.Server;
	let base: string;
	let mails: Mail[];

	beforeEach(async () => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feuillet-invitation-'));
		mails = [];
		const mailer = createMailer({
			from: 'Feuillet <noreply@example.org>',
			transport: { sendMail: async (mail: Mail) => void mails.push(mail) },
			log: () => {},
		});
		const appUrl = 'https://feuillet.example.org';
		const accounts = createAccounts({
			dir: path.join(dir, 'accounts'),
			log: () => {},
			mailer,
			appUrl,
		});
		const shares = createShares({
			dir: path.join(dir, 'shares'),
			log: () => {},
			accounts,
			mailer,
			appUrl,
		});
		server = http.createServer((req, res) => {
			const url = new URL(req.url ?? '/', 'http://x').pathname;
			if (shares.handles(url)) return void shares.handle(req, res, url);
			return void accounts.handle(req, res, url);
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});

	afterEach(async () => {
		await new Promise((resolve) => server.close(resolve));
		fs.rmSync(dir, { recursive: true, force: true });
	});

	const call = async (url: string, body?: unknown, token?: string) => {
		const response = await fetch(`${base}${url}`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				...(token ? { Authorization: `Bearer ${token}` } : {}),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		const text = await response.text();
		return { status: response.status, body: text ? JSON.parse(text) : undefined };
	};

	const account = async (username: string) => {
		const { body } = await call('/account/register', { username, password: PASSWORD });
		return body.token as string;
	};

	const project = async (owner: string) => {
		const id = crypto.randomUUID();
		const claimed = await call('/share/edit', { project: id, claim: true }, owner);
		expect(claimed.body.owner).toBe('you');
		return id;
	};

	const invite = async (owner: string, id: string, email?: string) => {
		const made = await call(
			'/share/invites',
			{
				project: id,
				create: { role: 'reviewer' },
				name: 'Thèse',
				type: 'latex',
				...(email ? { email } : {}),
			},
			owner,
		);
		return made.body.invite.invite as string;
	};

	it('tells who invites, to what, as what, and the address', async () => {
		const ada = await account('ada');
		const id = await project(ada);
		const link = await invite(ada, id, 'camille@example.org');

		// No account needed: the link is the secret.
		const told = await call('/share/invitation', { invite: link });
		expect(told.status).toBe(200);
		expect(told.body).toEqual({
			name: 'Thèse',
			type: 'latex',
			role: 'reviewer',
			inviter: 'ada',
			email: 'camille@example.org',
		});

		// A link made to give by hand has no address.
		const byHand = await call('/share/invitation', {
			invite: await invite(ada, id),
		});
		expect(byHand.body).not.toHaveProperty('email');
		expect(byHand.body.inviter).toBe('ada');
	});

	it('tells nothing of a link used, taken back, expired or made up', async () => {
		const ada = await account('ada');
		const id = await project(ada);

		const used = await invite(ada, id, 'camille@example.org');
		const camille = await account('camille');
		expect((await call('/share/accept', { invite: used }, camille)).status).toBe(200);
		expect(await call('/share/invitation', { invite: used })).toMatchObject({
			status: 404,
			body: { error: 'unknown_invite' },
		});

		const revoked = await invite(ada, id, 'dominique@example.org');
		await call('/share/invites', { project: id, revoke: revoked }, ada);
		expect((await call('/share/invitation', { invite: revoked })).status).toBe(404);

		const expired = await invite(ada, id, 'eli@example.org');
		const file = path.join(dir, 'shares', 'invites', `${expired}.json`);
		const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
		fs.writeFileSync(file, JSON.stringify({ ...entry, expiresAt: Date.now() - 1 }));
		expect(await call('/share/invitation', { invite: expired })).toMatchObject({
			status: 410,
			body: { error: 'expired_invite' },
		});

		expect((await call('/share/invitation', { invite: 'a'.repeat(48) })).status).toBe(404);
		expect((await call('/share/invitation', { invite: '../x' })).status).toBe(400);
		expect(mails.filter((mail) => mail.to === 'camille@example.org')).toHaveLength(0);
	});
});
