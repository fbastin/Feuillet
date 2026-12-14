/**
 * @jest-environment node
 */
// Alerts to the administrators (server/collab/alerts.js): a failed or late
// backup or restore check, a disk nearly full, a server that does not
// answer; told when it starts, each day it lasts and when it ends, at the
// confirmed addresses of the administrators, in their language.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { createAlerts } = require('../../../server/collab/alerts.js');
const { createMailer } = require('../../../server/collab/mail.js');

interface Mail {
	to: string;
	subject: string;
	text: string;
}

const HOUR = 60 * 60 * 1000;
const GB = 1024 ** 3;

describe('alerts', () => {
	let dir: string;
	let mails: Mail[];
	let logs: string[];
	let clock: number;
	let free: number;
	let compileOk: boolean;
	let contacts: Record<string, { name: string; email: string | null; language?: string }>;

	const accounts = {
		findAccount: (name: string) =>
			contacts[name.toLowerCase()] ? { id: `id-${name.toLowerCase()}`, username: name } : null,
		reviewContactOf: (id: string) => contacts[id.replace(/^id-/, '')] ?? null,
	};

	const writeStatus = (name: string, value: object) =>
		fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
	const iso = (time: number) => new Date(time).toISOString();

	const make = (options: Record<string, unknown> = {}) =>
		createAlerts({
			admins: ['Admin', 'Other', ''],
			accounts,
			mailer: createMailer({
				from: 'Feuillet <noreply@example.org>',
				transport: { sendMail: async (mail: Mail) => void mails.push(mail) },
				log: () => {},
				now: () => clock,
			}),
			appUrl: 'https://feuillet.example.org',
			backupStatusDir: dir,
			filesDir: dir,
			statfs: async () => ({ bavail: free / 4096, bsize: 4096, blocks: (100 * GB) / 4096 }),
			compileStatus: async () => ({ ok: compileOk }),
			now: () => clock,
			log: (...parts: unknown[]) => logs.push(parts.join(' ')),
			...options,
		});

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feuillet-alerts-'));
		mails = [];
		logs = [];
		clock = Date.parse('2026-12-13T12:00:00Z');
		free = 50 * GB;
		compileOk = true;
		contacts = {
			admin: { name: 'Ada', email: 'ada@example.org', language: 'fr' },
			other: { name: 'Bob', email: null },
		};
		writeStatus('backup.json', { time: iso(clock - 8 * HOUR), kb: 10, kept: 14, copy: 'done' });
	});

	afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

	it('says nothing while all is well', async () => {
		const alerts = make();
		await alerts.check();
		await alerts.check();
		expect(mails).toEqual([]);
	});

	it('tells a failed backup once, each day it lasts, and when it ends', async () => {
		const alerts = make();
		writeStatus('backup-failed.json', { time: iso(clock - HOUR), error: 'no volume feuillet_collab-data' });
		await alerts.check();
		expect(mails).toHaveLength(1);
		expect(mails[0].to).toBe('ada@example.org');
		expect(mails[0].subject).toBe('Feuillet : un problème sur le serveur');
		expect(mails[0].text).toContain('Bonjour Ada,');
		expect(mails[0].text).toContain(
			'- La dernière sauvegarde a échoué : no volume feuillet_collab-data.',
		);
		expect(mails[0].text).toContain('https://feuillet.example.org');

		clock += HOUR;
		await alerts.check();
		expect(mails).toHaveLength(1);

		clock += 24 * HOUR;
		await alerts.check();
		expect(mails).toHaveLength(2);

		// The next backup worked: it removes backup-failed.json.
		fs.rmSync(path.join(dir, 'backup-failed.json'));
		writeStatus('backup.json', { time: iso(clock), kb: 10, kept: 14, copy: 'done' });
		await alerts.check();
		expect(mails).toHaveLength(3);
		expect(mails[2].subject).toBe('Feuillet : le serveur va bien');
		expect(mails[2].text).toContain('Réglé depuis le dernier message :');
		expect(mails[2].text).toContain('La dernière sauvegarde a échoué');

		await alerts.check();
		expect(mails).toHaveLength(3);
	});

	it('tells a missed backup, a failed copy, and in English', async () => {
		contacts.admin.language = 'en';
		writeStatus('backup.json', { time: iso(clock - 31 * HOUR), kb: 10, kept: 14, copy: 'failed' });
		await make().check();
		expect(mails).toHaveLength(1);
		expect(mails[0].subject).toBe('Feuillet: 2 problems on the server');
		expect(mails[0].text).toContain('- No backup for 31 hours.');
		expect(mails[0].text).toContain('- Copying the last backup off the machine failed.');
	});

	it('tells a disk nearly full', async () => {
		free = 1.5 * GB;
		await make().check();
		expect(mails[0].text).toContain("Le disque des projets n'a plus que 1,5 Go de libres (2 %).");
	});

	it('tells a failed or late restore check, not one never made', async () => {
		const alerts = make();
		await alerts.check();
		expect(mails).toHaveLength(0);

		writeStatus('restore-check.json', {
			time: iso(clock - HOUR),
			ok: false,
			backup: '2026-12-03T043002',
			error: 'data.tar.gz is damaged',
		});
		await alerts.check();
		expect(mails[0].text).toContain(
			'La dernière vérification de restauration a échoué : data.tar.gz is damaged.',
		);

		writeStatus('restore-check.json', {
			time: iso(clock - 45 * 24 * HOUR),
			ok: true,
			backup: '2026-10-29T043002',
		});
		await alerts.check();
		expect(mails).toHaveLength(2);
		expect(mails[1].text).toContain('Pas de vérification de restauration depuis 45 jours.');
		expect(mails[1].text).toContain('Réglé depuis le dernier message :');
	});

	it('tells a failed refresh of the images, daily, or weekly once undone', async () => {
		const alerts = make();
		writeStatus('images.json', {
			time: iso(clock),
			ok: false,
			error: 'feuillet-collab is unhealthy with the new images; the previous ones run again',
			rolledBack: true,
			texlive: 2026,
		});
		await alerts.check();
		expect(mails[0].text).toContain(
			'La mise à jour mensuelle des images des serveurs a échoué : feuillet-collab is unhealthy with the new images; the previous ones run again. Les images précédentes ont été remises.',
		);
		clock += 25 * HOUR;
		writeStatus('backup.json', { time: iso(clock), kb: 10, kept: 14, copy: 'done' });
		await alerts.check();
		expect(mails).toHaveLength(1);
		clock += 6 * 24 * HOUR;
		writeStatus('backup.json', { time: iso(clock), kb: 10, kept: 14, copy: 'done' });
		await alerts.check();
		expect(mails).toHaveLength(2);
	});

	it('tells a new year of TeX Live each week until the server moves to it', async () => {
		const alerts = make();
		writeStatus('images.json', { time: iso(clock), ok: true, texlive: 2026, newTexlive: 2027 });
		await alerts.check();
		expect(mails[0].text).toContain(
			'TeX Live 2027 est sorti : le serveur principal reste en 2026',
		);
		clock += 2 * 24 * HOUR;
		writeStatus('backup.json', { time: iso(clock), kb: 10, kept: 14, copy: 'done' });
		await alerts.check();
		expect(mails).toHaveLength(1);

		writeStatus('images.json', { time: iso(clock), ok: true, texlive: 2027 });
		await alerts.check();
		expect(mails).toHaveLength(2);
		expect(mails[1].text).toContain('Réglé depuis le dernier message :');
	});

	it('tells images not refreshed for 40 days', async () => {
		writeStatus('images.json', { time: iso(clock - 41 * 24 * HOUR), ok: true, texlive: 2026 });
		await make().check();
		expect(mails[0].text).toContain(
			"Les images des serveurs n'ont pas été mises à jour depuis 41 jours.",
		);
	});

	it('waits for a second check before telling a server that does not answer', async () => {
		const alerts = make();
		compileOk = false;
		await alerts.check();
		expect(mails).toHaveLength(0);
		await alerts.check();
		expect(mails).toHaveLength(1);
		expect(mails[0].text).toContain('Le serveur de compilation TeX Live ne répond pas.');
	});

	it('skips a service that is off', async () => {
		await make({ grammarStatus: async () => ({ enabled: false }) }).check();
		await make({ grammarStatus: async () => ({ enabled: false }) }).check();
		expect(mails).toHaveLength(0);
	});

	it('logs when no administrator has a confirmed address, and tells once one has', async () => {
		contacts.admin.email = null;
		const alerts = make();
		expect(alerts.recipients()).toHaveLength(0);
		writeStatus('backup-failed.json', { time: iso(clock), error: 'disk full' });
		await alerts.check();
		expect(mails).toHaveLength(0);
		expect(logs.join('\n')).toContain('no administrator has a confirmed address');

		contacts.admin.email = 'ada@example.org';
		await alerts.check();
		expect(mails).toHaveLength(1);
	});

	it('only logs without emails', async () => {
		writeStatus('backup-failed.json', { time: iso(clock), error: 'disk full' });
		await make({ mailer: null }).check();
		expect(logs.join('\n')).toContain('emails are off');
	});

	it('has its own limit, which never stops the administrator’s other emails', async () => {
		const mailer = createMailer({
			from: 'Feuillet <noreply@example.org>',
			transport: { sendMail: async (mail: Mail) => void mails.push(mail) },
			log: () => {},
			now: () => clock,
		});
		for (let i = 0; i < 8; i++) {
			await mailer.send('alert', { to: 'ada@example.org', name: 'Ada', problems: [], ended: [] });
		}
		await expect(
			mailer.send('alert', { to: 'ada@example.org', name: 'Ada', problems: [], ended: [] }),
		).rejects.toThrow('mail_quota');
		await mailer.send('reset', { to: 'ada@example.org', name: 'Ada', link: 'https://x' });
		expect(mails).toHaveLength(9);
	});
});
