const fakeProvider = () => ({
	on: jest.fn(),
	awareness: { setLocalStateField: jest.fn(), on: jest.fn(), off: jest.fn() },
	disconnect: jest.fn(),
	connect: jest.fn(),
});

const mockWebsocket = { getProvider: jest.fn(fakeProvider), releaseProvider: jest.fn() };

jest.mock('y-indexeddb', () => ({
	IndexeddbPersistence: jest.fn().mockImplementation(() => ({
		on: jest.fn(),
		once: jest.fn(),
		destroy: jest.fn(),
		synced: true,
	})),
}));
jest.mock('@src/extensions/yjs/CollabWebsocket', () => ({
	collabWebsocket: mockWebsocket,
}));
jest.mock('@src/services/OfflineService', () => ({
	offlineService: {
		addStatusListener: jest.fn(() => () => undefined),
		getStatus: () => ({ isOnline: true }),
	},
}));

import { collabService } from '@src/services/CollabService';

describe('CollabService default connection options', () => {
	beforeEach(() => jest.clearAllMocks());

	it('uses the configured WebSocket server for callers that set no provider', () => {
		collabService.setDefaultConnectOptions({
			websocketServer: 'wss://feuillet.example/collab',
		});

		collabService.connect('project-1', 'chat', {
			autoReconnect: undefined,
		});

		expect(mockWebsocket.getProvider).toHaveBeenCalledWith(
			'project-1-chat',
			expect.anything(),
			{ serverUrl: 'wss://feuillet.example/collab', params: undefined },
		);
	});

	it('lets an explicit caller choice win over the defaults', () => {
		collabService.setDefaultConnectOptions({
			websocketServer: 'wss://feuillet.example/collab',
		});

		collabService.connect('project-2', 'yjs_metadata', {
			websocketServer: 'wss://other.example/collab',
		});

		expect(mockWebsocket.getProvider).toHaveBeenCalledWith(
			'project-2-yjs_metadata',
			expect.anything(),
			{ serverUrl: 'wss://other.example/collab', params: undefined },
		);
	});
});
