// src/chelys/peer/TransportResolution.ts
import type { TransportConfig } from '../types/transport';

// The functions that give a WebSocket the subprotocols to connect with, by
// the name a transport's `auth` gives (as Feuillet's compile tickets).
export interface TransportAuth {
	protocols?: string[];
	expiresAt?: number;
}
const authorizers = new Map<string, () => Promise<TransportAuth>>();

/** Why such a function will not let connect, told as it is to the user. */
export class TransportAuthError extends Error {}

export function registerTransportAuth(
	name: string,
	authorize: () => Promise<TransportAuth>,
): void {
	authorizers.set(name, authorize);
}

/** The transport as it connects: with the subprotocols its `auth` gives. */
export async function resolveTransportConfig(
	_configId: string,
	config: TransportConfig,
): Promise<TransportConfig> {
	if (config.type === 'websocket' && config.auth) {
		const authorize = authorizers.get(config.auth);
		const { protocols, expiresAt }: TransportAuth = authorize
			? await authorize()
			: {};
		return { ...config, protocols, expiresAt };
	}
	return config;
}
