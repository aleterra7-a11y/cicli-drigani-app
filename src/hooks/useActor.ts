import { useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { Actor } from '../lib/ops';

export const useActor = (): Actor => {
  const { user, displayName } = useAuth();
  return useMemo(() => ({ email: user?.email || '', name: displayName }), [user, displayName]);
};
