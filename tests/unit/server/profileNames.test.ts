/**
 * @jest-environment node
 */
// The name an account gives itself in its profile (`profile:name`, which
// follows the account as its other preferences), as Overleaf's first and
// last names: the emails that name the account say it, rather than its
// username, which they say without one. Never a name that reads as an
// address or a link. The real accounts, shares and mail modules, a
// stand-in for SMTP.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { displayNameOf } from '@src/utils/profileName';

const { createAccounts } = require('../../../server/collab/accounts.js');
const { createShares } = require('../../../server/collab/shares.js');
const { createMailer } = require('../../../server/collab/mail.js');

interface Mail {
	to: string;
	subject: string;
	text: string;
}

const PASSWORD = 'correct horse battery';

describe('names of the profile in emails', () => {
	let dir: string;
	let server: http.Server;
	let base: string;
	let mails: Mail[];

	beforeEach(async () => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feuillet-names-'));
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

	// The name of the profile, as a device sends it.
	const setName = (token: string, name: string | null) =>
		call(
			'/account/preferences',
			{ entries: [{ key: 'profile:name', value: name, updatedAt: Date.now() }] },
			token,
		);

	// An account with a confirmed address, its interface in this language.
	const account = async (username: string, language = 'fr') => {
		const { body } = await call('/account/register', { username, password: PASSWORD });
		const token = body.token as string;
		await call(
			'/account/preferences',
			{ entries: [{ key: 'setting:language', value: language, updatedAt: Date.now() }] },
			token,
		);
		const address = `${username}@example.org`;
		await call('/account/email', { password: PASSWORD, address, language }, token);
		await settle();
		const mail = mails.filter((m) => m.to === address).at(-1);
		const link = /#confirm-email:(\S+)/.exec(mail?.text ?? '')?.[1];
		expect((await call('/account/email/confirm', { token: link })).status).toBe(200);
		return token;
	};

	const project = async (owner: string) => {
		const id = crypto.randomUUID();
		const claimed = await call('/share/edit', { project: id, claim: true }, owner);
		expect(claimed.body.owner).toBe('you');
		const { body } = await call('/share/view', { project: id });
		return { id, view: body.view as string };
	};

	const invite = async (owner: string, id: string, email: string) => {
		const made = await call(
			'/share/invites',
			{
				project: id,
				create: { role: 'editor' },
				name: 'Thèse',
				type: 'latex',
				email,
				send: true,
				language: 'fr',
			},
			owner,
		);
		expect(made.body.mailed).toBe(true);
		return mails.at(-1) as Mail;
	};

	it('invites in the name of the profile, or else the username', async () => {
		const ada = await account('ada');
		const { id } = await project(ada);

		const before = await invite(ada, id, 'xuanyu@example.org');
		expect(before.subject).toBe('ada vous invite à collaborer à « Thèse » sur Feuillet');

		await setName(ada, '  Ada\nLovelace ');
		const named = await invite(ada, id, 'stephane@example.org');
		expect(named.subject).toBe(
			'Ada Lovelace vous invite à collaborer à « Thèse » sur Feuillet',
		);
		expect(named.text).toContain(
			'Ada Lovelace vous invite à collaborer au projet LaTeX « Thèse » sur Feuillet.',
		);
		expect(named.text).not.toContain('ada ');

		// Taken away, the username again.
		await setName(ada, null);
		const unnamed = await invite(ada, id, 'other@example.org');
		expect(unnamed.subject).toBe('ada vous invite à collaborer à « Thèse » sur Feuillet');
	});

	it.each([
		'www.example.org',
		'example.com',
		'Ada <ada@example.org>',
		'https://example.org/ada',
		'x'.repeat(101),
		'example.com!',
		'Visit ada-1.com, now',
		'(example.co.uk)',
		'example.com.',
		'x.org?a',
		'example.xn--p1ai',
		'example.\u200bcom!',
		'example\uff0ecom!',
		'example\u3002com',
	])('never names an account %s', async (name) => {
		const ada = await account('ada');
		const { id } = await project(ada);
		await setName(ada, name);
		const mail = await invite(ada, id, 'xuanyu@example.org');
		expect(mail.subject).toBe('ada vous invite à collaborer à « Thèse » sur Feuillet');
		// The profile says so to whoever types it (src/utils/profileName.ts).
		expect(displayNameOf({ username: 'ada', name })).toBe('ada');
	});

	it.each([
		['J.R.R. Tolkien', 'J.R.R. Tolkien'],
		['Ada Lovelace, M.Sc., Ph.D.', 'Ada Lovelace, M.Sc., Ph.D.'],
		['J.-P. O’Neil (Montréal)', 'J.-P. O’Neil (Montréal)'],
		// Its joiner stays; what turns the text does not.
		['\u202eعلی\u200cرضا\u202c', 'علی\u200cرضا'],
	])('names an account %s', async (typed, name) => {
		const ada = await account('ada');
		const { id } = await project(ada);
		await setName(ada, typed);
		const mail = await invite(ada, id, 'xuanyu@example.org');
		expect(mail.subject).toBe(`${name} vous invite à collaborer à « Thèse » sur Feuillet`);
		expect(displayNameOf({ username: 'ada', name: typed })).toBe(name);
	});

	it('names who asks for access, with the username its owner grants', async () => {
		const ada = await account('ada');
		const bob = await account('bob', 'en');
		await setName(ada, 'Ada Lovelace');
		await setName(bob, 'Bob Martin');
		const { id, view } = await project(ada);

		await call('/share/request', { project: view, role: 'editor', name: 'Thèse' }, bob);
		await settle();
		const asked = mails.at(-1) as Mail;
		expect(asked.to).toBe('ada@example.org');
		expect(asked.subject).toBe('Bob Martin (bob) demande à modifier « Thèse »');
		expect(asked.text.split('\n')[0]).toBe('Bonjour Ada Lovelace,');

		await call('/share/members', { project: id, grant: 'bob', name: 'Thèse', type: 'latex' }, ada);
		await settle();
		const granted = mails.at(-1) as Mail;
		expect(granted.to).toBe('bob@example.org');
		expect(granted.text.split('\n')[0]).toBe('Hello Bob Martin,');
		expect(granted.text).toContain('Ada Lovelace');
		expect(granted.text).not.toContain('ada ');
	});

	it('greets by the name of the profile in a security email, naming the account', async () => {
		const ada = await account('ada');
		await setName(ada, 'Ada Lovelace');
		await call('/account/password', { password: PASSWORD, newPassword: 'another horse battery' }, ada);
		await settle();
		const told = mails.at(-1) as Mail;
		expect(told.text.split('\n')[0]).toBe('Bonjour Ada Lovelace,');
		expect(told.text).toContain('votre compte Feuillet « ada »');
	});
});
