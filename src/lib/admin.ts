import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import type { UserRole } from './types';

export const adminCreateUser = (data: { email: string; displayName: string; role: UserRole }) =>
  httpsCallable<typeof data, { uid: string; resetLink: string }>(functions, 'adminCreateUser')(data).then((r) => r.data);

export const adminUpdateUser = (data: { uid: string; role?: UserRole; active?: boolean; displayName?: string }) =>
  httpsCallable<typeof data, { ok: true }>(functions, 'adminUpdateUser')(data).then((r) => r.data);

export const adminResetLink = (data: { uid: string }) =>
  httpsCallable<typeof data, { resetLink: string }>(functions, 'adminResetLink')(data).then((r) => r.data);
