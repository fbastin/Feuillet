// src/services/GenericTypesetterService.ts
import { nanoid } from 'nanoid';

import { TransportAuthError } from '@chelys/peer/TransportResolution';
import type { ClientTransport, TransportConfig } from '@chelys/types/transport';
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { toArrayBuffer } from '../utils/fileUtils';
import type {
	CompileArtifact,
	TypesetterInputFile,
	TypesetterOutputFormat,
	TypesetterUISchema,
} from '../types/compilation';
import {
	ExternalServiceBase,
	type ExternalServiceConfig,
} from './ExternalServiceBase';

const moduleLog = createNamedLogger('GenericTypesetterService');

// Why a compile could not start: no connection, or the server out of reach.
const unreachableMessage = (name: string): string =>
	typeof navigator !== 'undefined' && navigator.onLine === false
		? t(
				'You are offline: compiling needs the {name} server. Compile again once connected.',
				{ name },
			)
		: t(
				'The {name} server could not be reached. Check your connection, then compile again.',
				{ name },
			);

// A server out of reach may be the connection gone, which the browser has
// not noticed: checked, the app goes offline if so, where a TeX Live project
// compiles in the browser (offlineCompiler.ts).
const checkConnection = (): void => {
	void import('./OfflineService')
		.then(({ offlineService }) => offlineService.refreshStatus())
		.catch(() => {});
};

const isOffline = async (): Promise<boolean> => {
	try {
		const { offlineService } = await import('./OfflineService');
		return !offlineService.getStatus().isOnline;
	} catch {
		return false;
	}
};

export interface TypesetterServerConfig extends ExternalServiceConfig {
	incrementalSync?: boolean;
	compileTimeoutMs?: number;
	projectType: string;
	projectGroup?: string;
	inputExtensions: string[];
	inputFiles?: TypesetterInputFile[];
	outputFormats: TypesetterOutputFormat[];
	transportConfig: TransportConfig;
	/**
	 * A server of this computer's (server/texlive/local), for when the
	 * configured one is out of reach: offline, or not answering.
	 */
	offlineTransport?: TransportConfig;
	capabilities: { outline?: boolean; formatter?: string; stop?: boolean };
	ui?: TypesetterUISchema;
}

export interface TypesetterFile {
	path: string;
	content: Uint8Array;
	lastModified?: number;
}

export interface TypesetterCompileRequest {
	mainFile: string;
	format: string;
	files: TypesetterFile[];
	options?: Record<string, string | number | boolean>;
	/**
	 * The project, for a server that keeps its files between connections:
	 * reopened, the project sends only what the server lacks.
	 */
	cacheScope?: string;
}

export interface TypesetterCompileResult {
	status: number;
	log: string;
	format: string;
	mimeType?: string;
	output?: Uint8Array;
	artifacts?: CompileArtifact[];
	/** The files a server said it lacks (with status -2). */
	missing?: string[];
}

interface ManifestEntry {
	path: string;
	hash: string;
}

interface HashCacheEntry {
	lastModified?: number;
	hash: string;
}

interface PendingRequest {
	resolve: (result: TypesetterCompileResult) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout>;
}

/** What a server does now, asked by compile(). */
interface RunningRequest {
	kind: string;
	/** A step of an export, which Stop leaves alone. */
	exporting: boolean;
	result: Promise<TypesetterCompileResult>;
}

interface Connection {
	transport: ClientTransport;
	pending: Map<string, PendingRequest>;
	/** To the offline transport, this computer's server. */
	local?: boolean;
}

interface WireArtifact {
	id: string;
	name: string;
	mimeType?: string;
	data: string;
}

interface WireCompileResult {
	requestId: string;
	status: number;
	log: string;
	format: string;
	mimeType?: string;
	output?: string;
	artifacts?: WireArtifact[];
	missing?: unknown;
}

const MISSING_FILES_STATUS = -2;
// A connection is replaced this long before its ticket ends.
const TICKET_RENEW_MS = 15 * 60 * 1000;
const DEFAULT_COMPILE_TIMEOUT_MS = 10 * 60 * 1000;
const BASE64_CHUNK_SIZE = 0x8000;
const BASE64_YIELD_BYTES = 4 * 1024 * 1024;

const isExportStep = ({ options }: TypesetterCompileRequest): boolean =>
	options?.export === true || options?.action === 'pandoc';

class GenericTypesetterService extends ExternalServiceBase<TypesetterServerConfig> {
	protected readonly transportLabel = 'typesetter';

	private readonly connections = new Map<string, Connection>();
	private readonly connecting = new Map<string, Promise<Connection>>();
	private readonly compiling = new Map<string, RunningRequest>();
	/** How many times Stop was asked, for what waits for its turn. */
	private readonly stops = new Map<string, number>();
	private readonly hashCaches = new Map<string, Map<string, HashCacheEntry>>();
	private readonly sentHashes = new Map<string, Map<string, string>>();

	registerConfig(config: TypesetterServerConfig): void {
		this.configs.set(config.id, config);
		this.setConnectionStatus(config.id, 'disconnected');
	}

	updateConfig(configId: string, config: TypesetterServerConfig): void {
		// Only its menus changed (as the years of TeX Live once the server
		// told them): the connection, and the files the server has, stay.
		const previous = this.configs.get(configId);
		if (
			previous &&
			JSON.stringify([
				previous.transportConfig,
				previous.offlineTransport,
				previous.incrementalSync,
			]) ===
				JSON.stringify([
					config.transportConfig,
					config.offlineTransport,
					config.incrementalSync,
				])
		) {
			this.configs.set(configId, config);
			return;
		}
		this.disconnect(configId);
		this.configs.set(configId, config);
		this.setConnectionStatus(config.id, 'disconnected');
	}

	unregisterConfig(configId: string): void {
		this.disconnect(configId);
		this.configs.delete(configId);
		this.clearConnectionStatus(configId);
		this.hashCaches.delete(configId);
	}

	resetSyncState(configId: string): void {
		this.sentHashes.delete(configId);
	}

	/**
	 * Asks the server to stop the compiles it was sent: the compile running
	 * then ends with its log. Only for servers that can (capabilities.stop).
	 * A compile that waits for an export does not start, and the export goes
	 * on.
	 */
	stop(configId: string): void {
		this.stops.set(configId, (this.stops.get(configId) ?? 0) + 1);
		if (this.compiling.get(configId)?.exporting) return;
		const connection = this.connections.get(configId);
		if (!connection?.transport.isOpen || connection.pending.size === 0) return;
		connection.transport.send(JSON.stringify({ action: 'stop' }));
	}

	/**
	 * One request at a time on each server: the same one, asked again while
	 * it runs, gets its result; another (an export during a compile, another
	 * compiler, a cleared cache) waits for its turn.
	 */
	async compile(
		configId: string,
		request: TypesetterCompileRequest,
	): Promise<TypesetterCompileResult> {
		const kind = JSON.stringify([
			request.mainFile,
			request.format,
			request.options ?? {},
		]);
		const exporting = isExportStep(request);
		const stops = this.stops.get(configId);
		let running = this.compiling.get(configId);
		while (running) {
			if (running.kind === kind) return running.result;
			await running.result.catch(() => undefined);
			if (!exporting && this.stops.get(configId) !== stops) {
				return {
					status: 1,
					log: '! Compilation stopped.\n',
					format: request.format,
				};
			}
			running = this.compiling.get(configId);
		}

		const own: RunningRequest = {
			kind,
			exporting,
			result: this.performCompile(configId, request),
		};
		this.compiling.set(configId, own);
		try {
			return await own.result;
		} finally {
			if (this.compiling.get(configId) === own) {
				this.compiling.delete(configId);
			}
		}
	}

	/**
	 * A file the compiles wrote in the server's working tree, as listed by
	 * their replies (Overleaf's « Other logs and files »); null when the
	 * server no longer has it: a new connection starts an empty tree.
	 */
	async fetchOutputFile(
		configId: string,
		path: string,
	): Promise<Uint8Array | null> {
		const config = this.configs.get(configId);
		if (!config) throw new Error(`Typesetter config not found: ${configId}`);
		// After the compile running, which may write it again.
		await this.compiling.get(configId)?.result.catch(() => undefined);
		const connection = this.connections.get(configId);
		if (!connection?.transport.isOpen) return null;
		const result = await this.send(
			configId,
			config,
			connection,
			{
				mainFile: '',
				format: 'pdf',
				files: [],
				options: { action: 'output-file', path },
			},
			[],
		);
		return result.status === 0 && result.output ? result.output : null;
	}

	/**
	 * Compiles a whole project, not the open one, over a connection of its
	 * own: the open project's working tree on the server stays as it is.
	 */
	async compileSeparately(
		configId: string,
		request: TypesetterCompileRequest,
	): Promise<TypesetterCompileResult> {
		const config = this.configs.get(configId);
		if (!config) throw new Error(`Typesetter config not found: ${configId}`);
		const separate: TypesetterServerConfig = {
			...config,
			id: `${configId}#separate-${nanoid(8)}`,
			incrementalSync: false,
		};
		this.registerConfig(separate);
		try {
			return await this.compile(separate.id, request);
		} finally {
			this.unregisterConfig(separate.id);
		}
	}

	private async performCompile(
		configId: string,
		request: TypesetterCompileRequest,
	): Promise<TypesetterCompileResult> {
		const config = this.configs.get(configId);
		if (!config) throw new Error(`Typesetter config not found: ${configId}`);

		const connection = await this.ensureConnection(config);
		if (!config.incrementalSync) {
			return this.send(configId, config, connection, request, request.files);
		}

		const manifest = await this.buildManifest(configId, request.files);
		const sent = this.sentHashes.get(configId);
		// A new connection to a server that may keep the project's files:
		// the list first, then only what it says it lacks.
		const changed =
			!sent && request.cacheScope
				? []
				: request.files.filter(
						(file) => sent?.get(file.path) !== manifest.get(file.path),
					);
		const result = await this.send(
			configId,
			config,
			connection,
			request,
			changed,
			manifest,
		);

		if (result.status === MISSING_FILES_STATUS) {
			this.sentHashes.delete(configId);
			const lacking = new Set(result.missing ?? []);
			const files =
				result.missing && lacking.size < request.files.length
					? request.files.filter((file) => lacking.has(file.path))
					: request.files;
			const retried = await this.send(
				configId,
				config,
				connection,
				request,
				files,
				manifest,
			);
			if (retried.status !== MISSING_FILES_STATUS) {
				this.sentHashes.set(configId, manifest);
			}
			return retried;
		}

		this.sentHashes.set(configId, manifest);
		return result;
	}

	private send(
		configId: string,
		config: TypesetterServerConfig,
		connection: Connection,
		request: TypesetterCompileRequest,
		files: TypesetterFile[],
		manifest?: Map<string, string>,
	): Promise<TypesetterCompileResult> {
		const requestId = nanoid();
		const timeoutMs = Math.max(
			1_000,
			config.compileTimeoutMs ?? DEFAULT_COMPILE_TIMEOUT_MS,
		);

		return new Promise((resolve, reject) => {
			const timer = setTimeout(
				() =>
					this.handleRequestTimeout(configId, config, connection, timeoutMs),
				timeoutMs,
			);
			connection.pending.set(requestId, { resolve, reject, timer });

			try {
				connection.transport.send(
					JSON.stringify({
						requestId,
						mainFile: request.mainFile,
						format: request.format,
						options: request.options ?? {},
						...(manifest ? { manifest: this.serializeManifest(manifest) } : {}),
						...(request.cacheScope ? { cacheScope: request.cacheScope } : {}),
						files: files.map((file) => ({
							path: file.path,
							content: this.encodeBytes(file.content),
						})),
					}),
				);
			} catch (error) {
				clearTimeout(timer);
				connection.pending.delete(requestId);
				reject(error instanceof Error ? error : new Error(String(error)));
			}
		});
	}

	private handleRequestTimeout(
		configId: string,
		config: TypesetterServerConfig,
		connection: Connection,
		timeoutMs: number,
	): void {
		if (connection.pending.size === 0) return;
		this.failConnection(
			configId,
			connection,
			new Error(
				`Compilation timed out after ${Math.ceil(timeoutMs / 1_000)} seconds for ${config.name}`,
			),
		);
	}

	private failConnection(
		configId: string,
		connection: Connection,
		error: Error,
	): void {
		if (this.connections.get(configId) === connection) {
			this.connections.delete(configId);
		}
		this.rejectPending(connection, error);
		this.sentHashes.delete(configId);
		this.abortTransport(configId);
		this.setConnectionStatus(configId, 'error');
	}

	private async ensureConnection(
		config: TypesetterServerConfig,
	): Promise<Connection> {
		const existing = this.connections.get(config.id);
		if (
			existing?.transport.isOpen &&
			!this.isEnding(existing) &&
			!(await this.backOnline(config, existing))
		) {
			return existing;
		}
		if (existing) {
			this.sentHashes.delete(config.id);
			this.connections.delete(config.id);
			this.rejectPending(existing, new Error('Connection closed'));
			this.closeTransport(config.id);
		}

		const pending = this.connecting.get(config.id);
		if (pending) return pending;

		const attempt = this.createConnection(config);
		this.connecting.set(config.id, attempt);
		try {
			return await attempt;
		} finally {
			if (this.connecting.get(config.id) === attempt) {
				this.connecting.delete(config.id);
			}
		}
	}

	// A connection whose ticket ends soon, which the server would close
	// (server/texlive/server.js): one that compiles nothing is replaced
	// before, with a new ticket.
	private isEnding(connection: Connection): boolean {
		const { expiresAt } = connection.transport;
		return (
			expiresAt !== undefined &&
			connection.pending.size === 0 &&
			expiresAt - Date.now() < TICKET_RENEW_MS
		);
	}

	// Back online, a connection to this computer's server gives way to the
	// configured one, once it compiles nothing.
	private async backOnline(
		config: TypesetterServerConfig,
		connection: Connection,
	): Promise<boolean> {
		return (
			!!connection.local &&
			connection.pending.size === 0 &&
			!(await isOffline()) &&
			!!config.offlineTransport
		);
	}

	// The configured server, or, offline or out of its reach, this computer's.
	private async createConnection(
		config: TypesetterServerConfig,
	): Promise<Connection> {
		const local = config.offlineTransport;
		if (!local) return this.connectTo(config, false);
		if (!(await isOffline())) {
			try {
				return await this.connectTo(config, false);
			} catch (error) {
				moduleLog.info(
					`${config.name} out of reach, this computer's server instead:`,
					error,
				);
			}
		}
		return this.connectTo({ ...config, transportConfig: local }, true);
	}

	private async connectTo(
		config: TypesetterServerConfig,
		local: boolean,
	): Promise<Connection> {
		let transport: Awaited<ReturnType<typeof this.openTransport>>;
		try {
			transport = await this.openTransport(config);
		} catch (error) {
			moduleLog.warn(`Could not connect to ${config.name}:`, error);
			if (error instanceof TransportAuthError)
				throw new Error(error.message, { cause: error });
			checkConnection();
			throw new Error(unreachableMessage(config.name), { cause: error });
		}
		if (!transport.isOpen) {
			this.closeTransport(config.id);
			checkConnection();
			throw new Error(unreachableMessage(config.name));
		}

		const connection: Connection = { transport, pending: new Map(), local };
		this.connections.set(config.id, connection);
		transport.onMessage((payload) => {
			void this.handleMessage(
				config.id,
				typeof payload === 'string'
					? payload
					: new TextDecoder().decode(payload),
			);
		});
		return connection;
	}

	private async handleMessage(configId: string, data: string): Promise<void> {
		const connection = this.connections.get(configId);
		if (!connection) return;

		let payload: WireCompileResult;
		try {
			payload = JSON.parse(data) as WireCompileResult;
		} catch {
			return;
		}

		const pending = connection.pending.get(payload.requestId);
		if (!pending) return;
		connection.pending.delete(payload.requestId);
		clearTimeout(pending.timer);
		data = '';

		try {
			const encodedOutput = payload.output;
			payload.output = undefined;
			const output = encodedOutput
				? await this.decodeBytes(encodedOutput)
				: undefined;
			const artifacts: CompileArtifact[] | undefined = payload.artifacts?.length
				? []
				: undefined;

			if (artifacts) {
				for (const artifact of payload.artifacts ?? []) {
					const encodedData = artifact.data;
					artifact.data = '';
					artifacts.push({
						id: artifact.id,
						name: artifact.name,
						mimeType: artifact.mimeType,
						data: await this.decodeBytes(encodedData),
					});
				}
			}

			pending.resolve({
				status: payload.status,
				log: payload.log,
				format: payload.format,
				mimeType: payload.mimeType,
				output,
				artifacts,
				...(Array.isArray(payload.missing)
					? {
							missing: payload.missing.filter(
								(entry): entry is string => typeof entry === 'string',
							),
						}
					: {}),
			});
		} catch (error) {
			pending.reject(error instanceof Error ? error : new Error(String(error)));
		}
	}

	private async buildManifest(
		configId: string,
		files: TypesetterFile[],
	): Promise<Map<string, string>> {
		const cache = this.hashCaches.get(configId);
		const nextCache = new Map<string, HashCacheEntry>();
		const manifest = new Map<string, string>();

		for (const file of files) {
			const cached = cache?.get(file.path);
			const hash =
				cached &&
				file.lastModified !== undefined &&
				cached.lastModified === file.lastModified
					? cached.hash
					: await this.hashContent(file.content);
			nextCache.set(file.path, { lastModified: file.lastModified, hash });
			manifest.set(file.path, hash);
		}

		this.hashCaches.set(configId, nextCache);
		return manifest;
	}

	private async hashContent(content: Uint8Array): Promise<string> {
		const digest = await crypto.subtle.digest(
			'SHA-256',
			toArrayBuffer(content),
		);
		return Array.from(new Uint8Array(digest), (byte) =>
			byte.toString(16).padStart(2, '0'),
		).join('');
	}

	private serializeManifest(manifest: Map<string, string>): ManifestEntry[] {
		return Array.from(manifest, ([path, hash]) => ({ path, hash }));
	}

	private disconnect(configId: string): void {
		this.sentHashes.delete(configId);
		this.connecting.delete(configId);
		this.compiling.delete(configId);
		const connection = this.connections.get(configId);
		if (connection) {
			this.connections.delete(configId);
			this.rejectPending(connection, new Error('Connection reset'));
		}
		this.closeTransport(configId);
	}

	protected handleTransportClose(configId: string): void {
		const connection = this.connections.get(configId);
		if (connection) {
			this.rejectPending(connection, new Error('Connection closed'));
			this.connections.delete(configId);
		}
		this.sentHashes.delete(configId);
	}

	private rejectPending(connection: Connection, error: Error): void {
		for (const pending of connection.pending.values()) {
			clearTimeout(pending.timer);
			pending.reject(error);
		}
		connection.pending.clear();
	}

	private encodeBytes(bytes: Uint8Array): string {
		const chunks: string[] = [];
		for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
			chunks.push(
				String.fromCharCode.apply(
					null,
					bytes.subarray(
						offset,
						offset + BASE64_CHUNK_SIZE,
					) as unknown as number[],
				),
			);
		}
		return btoa(chunks.join(''));
	}

	private async decodeBytes(encoded: string): Promise<Uint8Array> {
		const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
		const bytes = new Uint8Array(
			Math.floor((encoded.length * 3) / 4) - padding,
		);
		let writeOffset = 0;

		let bytesSinceYield = 0;
		for (let offset = 0; offset < encoded.length; offset += BASE64_CHUNK_SIZE) {
			const binary = atob(encoded.slice(offset, offset + BASE64_CHUNK_SIZE));
			for (let index = 0; index < binary.length; index++) {
				bytes[writeOffset++] = binary.charCodeAt(index);
			}

			bytesSinceYield += binary.length;
			if (bytesSinceYield >= BASE64_YIELD_BYTES) {
				bytesSinceYield = 0;
				await new Promise<void>((resolve) => setTimeout(resolve, 0));
			}
		}

		return bytes;
	}
}

export const genericTypesetterService = new GenericTypesetterService();
