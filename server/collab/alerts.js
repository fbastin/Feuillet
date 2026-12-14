// server/collab/alerts.js
// Tells the administrators (ADMIN_ACCOUNTS), by email, when the server
// needs them, rather than waiting for them to open the administration page:
//
// - backup: the last backup failed, its copy off the machine failed, or
//   none was made for BACKUP_MAX_AGE_HOURS (30 by default): deploy/
//   backup.sh runs each night;
// - restore: the last restore check failed, or none was made for
//   RESTORE_CHECK_MAX_AGE_DAYS (40 by default), once there was one
//   (deploy/restore-check.sh, each month);
// - images: the monthly refresh of the servers' images failed, or none was
//   made for IMAGES_MAX_AGE_DAYS (40 by default), once there was one
//   (deploy/refresh-images.sh); a new year of TeX Live came out, told each
//   week until the main server moves to it;
// - disk: the disk of the projects' files has less than ALERT_MIN_FREE_GB
//   (2 by default) or ALERT_MIN_FREE_PERCENT (5 by default) free;
// - compile, grammar: the TeX Live server, or LanguageTool when there is
//   one, did not answer two checks in a row.
//
// It checks every 15 minutes, the first time two minutes after starting. A
// problem is told when it starts, again each day it lasts (each week for a
// new year of TeX Live, or a refresh undone, the servers running as
// before), and when it ends. It goes to the confirmed address of each
// administrator, in their language, through mail.js; without an
// administrator with one, or without emails, it only logs. The server
// itself out of service cannot tell: the uptime workflow
// (.github/workflows/uptime.yml) checks it from outside.

const fs = require('node:fs');

const { backupState, imagesState, restoreState } = require('./admin');

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const GB = 1024 ** 3;

const numberFrom = (value, fallback) => {
	const number = Number(value);
	return Number.isFinite(number) && number > 0 ? number : fallback;
};

const createAlerts = ({
	admins = [],
	accounts,
	mailer = null,
	appUrl = '',
	backupStatusDir = '',
	filesDir = '',
	compileStatus = null,
	grammarStatus = null,
	env = process.env,
	now = Date.now,
	statfs = (dir) => fs.promises.statfs(dir),
	log = () => {},
}) => {
	const backupMaxAge = numberFrom(env.BACKUP_MAX_AGE_HOURS, 30) * HOUR_MS;
	const restoreMaxAge = numberFrom(env.RESTORE_CHECK_MAX_AGE_DAYS, 40) * DAY_MS;
	const imagesMaxAge = numberFrom(env.IMAGES_MAX_AGE_DAYS, 40) * DAY_MS;
	const minFreeBytes = numberFrom(env.ALERT_MIN_FREE_GB, 2) * GB;
	const minFreeShare = numberFrom(env.ALERT_MIN_FREE_PERCENT, 5) / 100;
	const startedAt = now();

	// Problems told, by key: since when, and when last told.
	const open = new Map();
	// Checks in a row a server did not answer.
	const misses = { compile: 0, grammar: 0 };

	// The problems now, each {key, fr, en}: what to say in each language.
	const problems = async () => {
		const found = [];
		// `remindMs`: how often it is told again while it lasts.
		const add = (key, fr, en, remindMs = DAY_MS) =>
			found.push({ key, fr, en, remindMs });

		if (backupStatusDir) {
			const backup = backupState(backupStatusDir);
			const last = backup?.last?.time ?? null;
			if (backup?.failed) {
				add(
					'backup-failed',
					`La dernière sauvegarde a échoué : ${backup.failed.error || 'sans message'}.`,
					`The last backup failed: ${backup.failed.error || 'no message'}.`,
				);
			} else if (last === null && now() - startedAt > backupMaxAge) {
				add(
					'backup-old',
					'Aucune sauvegarde connue.',
					'No backup is known.',
				);
			} else if (last !== null && now() - last > backupMaxAge) {
				const hours = Math.round((now() - last) / HOUR_MS);
				add(
					'backup-old',
					`Pas de sauvegarde depuis ${hours} heures.`,
					`No backup for ${hours} hours.`,
				);
			}
			if (backup?.last?.copy === 'failed') {
				add(
					'backup-copy',
					"La copie de la dernière sauvegarde hors de la machine a échoué.",
					'Copying the last backup off the machine failed.',
				);
			}
			const restore = restoreState(backupStatusDir);
			if (restore && !restore.ok) {
				add(
					'restore-failed',
					`La dernière vérification de restauration a échoué : ${restore.error || 'sans message'}.`,
					`The last restore check failed: ${restore.error || 'no message'}.`,
				);
			} else if (restore && now() - restore.time > restoreMaxAge) {
				const days = Math.round((now() - restore.time) / DAY_MS);
				add(
					'restore-old',
					`Pas de vérification de restauration depuis ${days} jours.`,
					`No restore check for ${days} days.`,
				);
			}
			const images = imagesState(backupStatusDir);
			if (images && !images.ok) {
				const back = images.rolledBack
					? [' Les images précédentes ont été remises.', ' The previous images were put back.']
					: ['', ''];
				add(
					'images-failed',
					`La mise à jour mensuelle des images des serveurs a échoué : ${images.error || 'sans message'}.${back[0]}`,
					`The monthly refresh of the servers' images failed: ${images.error || 'no message'}.${back[1]}`,
					images.rolledBack ? 7 * DAY_MS : DAY_MS,
				);
			} else if (images && now() - images.time > imagesMaxAge) {
				const days = Math.round((now() - images.time) / DAY_MS);
				add(
					'images-old',
					`Les images des serveurs n'ont pas été mises à jour depuis ${days} jours.`,
					`The servers' images were not refreshed for ${days} days.`,
				);
			}
			if (images?.newTexlive && images.texlive) {
				add(
					'texlive-year',
					`TeX Live ${images.newTexlive} est sorti : le serveur principal reste en ${images.texlive} jusqu'à ce que vous passiez à la nouvelle année (deploy/README.md, « Years of TeX Live »).`,
					`TeX Live ${images.newTexlive} is out: the main server stays on ${images.texlive} until you move to the new year (deploy/README.md, Years of TeX Live).`,
					7 * DAY_MS,
				);
			}
		}

		if (filesDir) {
			try {
				const stats = await statfs(filesDir);
				const free = stats.bavail * stats.bsize;
				const total = stats.blocks * stats.bsize;
				if (free < minFreeBytes || (total > 0 && free / total < minFreeShare)) {
					const gb = (free / GB).toFixed(1);
					const percent = total > 0 ? Math.round((free / total) * 100) : 0;
					add(
						'disk',
						`Le disque des projets n'a plus que ${gb.replace('.', ',')} Go de libres (${percent} %).`,
						`The projects' disk has only ${gb} GB free (${percent}%).`,
					);
				}
			} catch (error) {
				log('alerts: free space unknown:', error.message);
			}
		}

		const checks = [
			[
				'compile',
				compileStatus,
				'Le serveur de compilation TeX Live ne répond pas.',
				'The TeX Live compile server does not answer.',
			],
			[
				'grammar',
				grammarStatus,
				'LanguageTool, la vérification grammaticale, ne répond pas.',
				'LanguageTool, the grammar checking, does not answer.',
			],
		];
		for (const [key, status, fr, en] of checks) {
			if (!status) continue;
			const state = await status().catch(() => ({ ok: false }));
			if (state?.enabled === false) continue;
			misses[key] = state?.ok ? 0 : misses[key] + 1;
			if (misses[key] >= 2) add(key, fr, en);
		}
		return found;
	};

	// The administrators' confirmed addresses, with their languages.
	const recipients = () =>
		admins
			.map((name) => String(name).trim())
			.filter(Boolean)
			.map((name) => accounts.findAccount(name))
			.filter(Boolean)
			.map((account) => accounts.reviewContactOf(account.id))
			.filter((contact) => contact?.email);

	const tell = async (current, ended) => {
		const to = recipients();
		const keys = [...current.map((problem) => problem.key), ...ended.map((problem) => problem.key)];
		if (!mailer || to.length === 0) {
			log(
				`alerts: ${keys.join(', ')}; not mailed: ${mailer ? 'no administrator has a confirmed address' : 'emails are off'}`,
			);
			return false;
		}
		let sent = false;
		for (const contact of to) {
			try {
				await mailer.send('alert', {
					to: contact.email,
					language: contact.language,
					name: contact.name,
					link: appUrl,
					problems: current,
					ended,
				});
				sent = true;
			} catch {
				// mail.js logged why.
			}
		}
		return sent;
	};

	const check = async () => {
		const current = await problems();
		const at = now();
		const currentKeys = new Set(current.map((problem) => problem.key));
		const ended = [...open.entries()]
			.filter(([key]) => !currentKeys.has(key))
			.map(([key, entry]) => ({ key, fr: entry.fr, en: entry.en }));
		const fresh = current.filter((problem) => !open.has(problem.key));
		const due = current.filter(
			(problem) =>
				open.has(problem.key) &&
				at - open.get(problem.key).toldAt >= problem.remindMs,
		);
		if (fresh.length === 0 && due.length === 0 && ended.length === 0) return;

		const sent = await tell(current, ended);
		for (const problem of ended) open.delete(problem.key);
		for (const problem of current) {
			const before = open.get(problem.key);
			// A problem not mailed is told again at the next check.
			if (!sent && !before) continue;
			open.set(problem.key, {
				fr: problem.fr,
				en: problem.en,
				since: before?.since ?? at,
				toldAt: sent || !before ? at : before.toldAt,
			});
		}
		log(
			`alerts: ${current.length ? current.map((problem) => problem.key).join(', ') : 'none'}${ended.length ? `; ended: ${ended.map((problem) => problem.key).join(', ')}` : ''}`,
		);
	};

	let timer = null;
	let first = null;
	const start = () => {
		if (timer || first) return;
		const run = () => void check().catch((error) => log('alerts:', error.message));
		first = setTimeout(run, 2 * MINUTE_MS);
		first.unref?.();
		timer = setInterval(run, 15 * MINUTE_MS);
		timer.unref?.();
	};
	const stop = () => {
		clearTimeout(first);
		clearInterval(timer);
		first = null;
		timer = null;
	};

	return { check, start, stop, recipients };
};

module.exports = { createAlerts };
