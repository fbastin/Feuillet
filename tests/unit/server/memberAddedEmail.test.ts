/**
 * @jest-environment node
 */
// An account given access to a project by its name is told by email, as an
// invitation would tell it: at its confirmed address, in its language,
// once (not when its role changes), unless it unticked « Sharing emails ».
// The owner's answer is the same either way. The real accounts, shares and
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

describe('access given by name', () => {
	let dir: string;
	let server: http.Server;
	let base: string;
	let mails: Mail[];

	beforeEach(async () => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feuillet-added-'));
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
	const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

	const settings = (token: string, entries: Record<string, unknown>) =>
		call(
			'/account/preferences',
			{
				entries: Object.entries(entries).map(([key, value]) => ({
					key: `setting:${key}`,
					value,
					updatedAt: Date.now(),
				})),
			},
			token,
		);

	// An account, its interface in this language, with a confirmed address
	// unless `address` is false.
	const account = async (username: string, language = 'fr', address = true) => {
		const { body } = await call('/account/register', { username, password: PASSWORD });
		const token = body.token as string;
		await settings(token, { language });
		if (address) {
			const email = `${username}@example.org`;
			await call('/account/email', { password: PASSWORD, address: email, language }, token);
			await settle();
			const mail = mails.filter((m) => m.to === email).at(-1);
			const link = /#confirm-email:(\S+)/.exec(mail?.text ?? '')?.[1];
			expect((await call('/account/email/confirm', { token: link })).status).toBe(200);
		}
		return token;
	};

	const project = async (owner: string) => {
		const id = crypto.randomUUID();
		const claimed = await call('/share/edit', { project: id, claim: true }, owner);
		expect(claimed.body.owner).toBe('you');
		return id;
	};

	const add = async (owner: string, id: string, username: string, role: string) => {
		const added = await call(
			'/share/members',
			{ project: id, add: { username, role }, name: 'Thèse', type: 'latex' },
			owner,
		);
		expect(added.status).toBe(200);
		await settle();
		return added.body;
	};

	const to = (username: string) => mails.filter((m) => m.to === `${username}@example.org`);

	it('tells the account, in its language, once', async () => {
		const ada = await account('ada');
		const id = await project(ada);
		await account('camille');
		const before = to('camille').length;

		await add(ada, id, 'camille', 'reviewer');
		const [mail] = to('camille').slice(before);
		expect(mail.subject).toBe('ada vous donne accès à « Thèse »');
		expect(mail.text).toContain('Bonjour camille,');
		expect(mail.text).toContain(
			'ada vous donne accès au projet LaTeX « Thèse » sur Feuillet. Vous pourrez le réviser : le commenter et y suggérer des modifications.',
		);
		expect(mail.text).toMatch(/\nhttps:\/\/feuillet\.example\.org\/#yjs:\S+\n/);
		expect(mail.text).toContain('« Courriels de partage »');

		// Another role: no second email.
		await add(ada, id, 'camille', 'editor');
		expect(to('camille').length).toBe(before + 1);

		await account('xuanyu', 'en');
		const english = to('xuanyu').length;
		await add(ada, id, 'xuanyu', 'editor');
		const [other] = to('xuanyu').slice(english);
		expect(other.subject).toBe('ada gave you access to "Thèse"');
		expect(other.text).toContain(
			'ada gave you access to the LaTeX project "Thèse" on Feuillet. You can edit it.',
		);
	});

	it('mails for no owner whose own address is not confirmed, as for invitations', async () => {
		const ada = await account('ada', 'fr', false);
		const id = await project(ada);
		await account('camille');
		const before = mails.length;

		const added = await add(ada, id, 'camille', 'editor');
		expect(mails.length).toBe(before);
		expect(JSON.stringify(added)).toContain('camille');
	});

	it('tells no one without a confirmed address, or who turned it off, and says nothing of it', async () => {
		const ada = await account('ada');
		const id = await project(ada);
		await account('eli', 'fr', false);
		const dominique = await account('dominique');
		await settings(dominique, { 'share-email-notifications': false });
		const before = mails.length;

		const toEli = await add(ada, id, 'eli', 'reader');
		const toDominique = await add(ada, id, 'dominique', 'reader');
		expect(mails.length).toBe(before);
		expect(Object.keys(toEli).sort()).toEqual(Object.keys(toDominique).sort());
	});
});
