// src/chelys/peer/TransportFactory.ts
// The connections to a typesetter or a language server: WebSockets, as to
// Feuillet's TeX Live server. Chelys's WebRTC rooms went with its accounts.
import { t } from '@/i18n';
import type {
	ClientTransport,
	TransportConfig,
	TransportOpenOptions,
} from '../types/transport';
import { openWebSocketTransport } from './WebSocketTransport';

export function openTransport(
	config: TransportConfig,
	_options: TransportOpenOptions,
): Promise<ClientTransport> {
	if (config.type !== 'websocket') {
		return Promise.reject(new Error(`Unsupported transport: ${config.type}`));
	}
	return config.url
		? openWebSocketTransport(config.url, config.protocols, config.expiresAt)
		: Promise.reject(new Error(t('Transport URL is missing')));
}
