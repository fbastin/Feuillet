// src/hooks/useFileSync.ts
import { useContext } from 'react';

import { FileSyncContext } from '../contexts/ServerFileSyncContext';

export const useFileSync = () => useContext(FileSyncContext);
