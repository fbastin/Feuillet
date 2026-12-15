// src/contexts/FileSyncContext.tsx
import type React from 'react';
import type { ReactNode } from 'react';

import type { YjsDocUrl } from '../types/yjs';
import { ServerFileSyncProvider } from './ServerFileSyncContext';

interface FileSyncProviderProps {
	children: ReactNode;
	docUrl: YjsDocUrl;
}

/**
 * Project files that are not shared documents travel through the
 * collaboration server.
 */
export const FileSyncProvider: React.FC<FileSyncProviderProps> = ({
	children,
	docUrl,
}) => (
	<ServerFileSyncProvider docUrl={docUrl}>{children}</ServerFileSyncProvider>
);
