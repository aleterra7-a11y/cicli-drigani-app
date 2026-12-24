import { api } from './api';
import type { UserRole } from './types';

export const adminCreateUser = (data: { email: string; displayName: string; role: UserRole }) =>
  api<{ uid: string; resetLink: string }>('/api/admin/create-user', data);

export const adminUpdateUser = (data: { uid: string; role?: UserRole; active?: boolean; displayName?: string }) =>
  api<{ ok: true }>('/api/admin/update-user', data);

export const adminResetLink = (data: { uid: string }) =>
  api<{ resetLink: string }>('/api/admin/reset-link', data);
