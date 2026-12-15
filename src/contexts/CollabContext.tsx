// src/contexts/CollabContext.tsx
import type React from 'react';
import {
	type ReactNode,
	createContext,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type * as Y from 'yjs';

import { createNamedLogger } from '@/logging';
import { useSettings } from '../hooks/useSettings';
import { collabService } from '../services/CollabService';
import type {
	CollabContextType,
	CollabProvider as ICollabProvider,
} from '../types/collab';
import type { YjsDocUrl } from '../types/yjs';
import { applySharedDataChange } from '../utils/sharedDataChange';
import { isReadOnlyDocUrl, isReviewDocUrl } from '../utils/urlUtils';

const moduleLog = createNamedLogger('CollabContext');

export const CollabContext = createContext<CollabContextType | null>(null);

interface CollabProviderProps {
	children: ReactNode;
	docUrl: YjsDocUrl;
	collectionName: string;
}

type ProviderWithConnectionState = ICollabProvider & {
	connected?: boolean;
	wsconnected?: boolean;
};

const getProviderConnectionState = (
	provider: ICollabProvider | null | undefined,
): boolean => {
	const providerWithState = provider as ProviderWithConnectionState | undefined;
	if (!providerWithState) return false;

	if (typeof providerWithState.wsconnected === 'boolean') {
		return providerWithState.wsconnected;
	}

	if (typeof providerWithState.connected === 'boolean') {
		return providerWithState.connected;
	}

	return false;
};

export const CollabProvider: React.FC<CollabProviderProps> = ({
	children,
	docUrl,
	collectionName,
}) => {
	const [data, setData] = useState<any>(undefined);
	const [isConnected, setIsConnected] = useState(false);
	const [doc, setDoc] = useState<Y.Doc | undefined>();
	const [provider, setProvider] = useState<ICollabProvider | undefined>();
	const isUpdatingRef = useRef(false);
	// Changes asked for before the copy kept in this browser was loaded.
	const pendingChangesRef = useRef<Array<(data: any) => void>>([]);
	const { getSetting } = useSettings();

	const websocketServer =
		(getSetting('collab-websocket-server')?.value as string | undefined) ??
		'ws://yweb.localhost:8082/';
	const awarenessTimeout =
		(getSetting('collab-awareness-timeout')?.value as number | undefined) ?? 30;
	const autoReconnect =
		(getSetting('collab-auto-reconnect')?.value as boolean | undefined) ??
		false;

	// Set during render: nested providers (chat, file tree, file sync) connect
	// in their own effects, which run before this provider's effects.
	useMemo(() => {
		collabService.setDefaultConnectOptions({
			websocketServer,
			autoReconnect,
			awarenessTimeout: awarenessTimeout * 1000,
		});
	}, [autoReconnect, awarenessTimeout, websocketServer]);

	const projectId = useMemo(() => {
		return docUrl.startsWith('yjs:')
			? docUrl.slice(4)
			: docUrl.replace(/[^a-zA-Z0-9]/g, '-');
	}, [docUrl]);
	const reviewOnly = isReviewDocUrl(docUrl);
	const readOnly = isReadOnlyDocUrl(docUrl) || reviewOnly;

	useEffect(() => {
		if (!projectId || !collectionName) return;
		pendingChangesRef.current = [];
		let active = true;

		try {
			const { doc: ydoc, provider: yprovider } = collabService.connect(
				projectId,
				collectionName,
				{
					websocketServer,
					autoReconnect,
					awarenessTimeout: awarenessTimeout * 1000,
				},
			);
			setProvider((yprovider as ICollabProvider) ?? undefined);

			const ymap = ydoc.getMap('data');

			const observer = () => {
				if (!isUpdatingRef.current) {
					setData(ymap.toJSON());
				}
			};

			const updateProviderStatus = () => {
				setIsConnected(getProviderConnectionState(yprovider));
			};

			const handleProviderStatus = (event: {
				connected?: boolean;
				status?: string;
			}) => {
				setIsConnected(
					event.connected === true || event.status === 'connected',
				);
			};

			// The document and its data are shown once the copy kept in this
			// browser is loaded. A change written into the still empty document
			// would otherwise compete with that copy, which wins at random: a
			// new project's details, written apart when it is created, then
			// replaced those its creator had just chosen.
			void collabService.whenLoaded(projectId, collectionName).then(() => {
				if (!active) return;
				for (const change of pendingChangesRef.current.splice(0)) {
					applySharedDataChange(ydoc, change);
				}
				ymap.observe(observer);
				setDoc(ydoc);
				setData(ymap.toJSON());
			});
			setIsConnected(false);
			yprovider?.on('status', handleProviderStatus);

			const statusInterval = window.setInterval(updateProviderStatus, 1000);
			updateProviderStatus();

			return () => {
				active = false;
				window.clearInterval(statusInterval);
				yprovider?.off?.('status', handleProviderStatus);
				ymap.unobserve(observer);
				collabService.disconnect(projectId, collectionName);
				setIsConnected(false);
				setDoc(undefined);
				setProvider(undefined);
			};
		} catch (error) {
			moduleLog.warn('Connection failed, continuing in offline mode:', error);
			setIsConnected(false);
			setDoc(undefined);
			setProvider(undefined);
			return () => {};
		}
	}, [
		projectId,
		collectionName,
		websocketServer,
		autoReconnect,
		awarenessTimeout,
	]);

	const changeData = useCallback(
		(fn: (currentData: any) => void) => {
			if (readOnly) return;
			if (!doc) {
				pendingChangesRef.current.push(fn);
				return;
			}

			isUpdatingRef.current = true;
			applySharedDataChange(doc, fn);
			setData(doc.getMap('data').toJSON());
			isUpdatingRef.current = false;
		},
		[doc, readOnly],
	);

	const getAwareness = useCallback(
		(collectionName: string) =>
			collabService.getAwareness(projectId, collectionName),
		[projectId],
	);

	const value: CollabContextType<any> = {
		collabService,
		doc,
		provider,
		data,
		changeData,
		isConnected,
		readOnly,
		reviewOnly,
		getAwareness,
	};

	return (
		<CollabContext.Provider value={value}>{children}</CollabContext.Provider>
	);
};
