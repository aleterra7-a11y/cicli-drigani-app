import type { UserRole } from './types';

/**
 * Cosa può fare ogni ruolo. Le stesse regole sono applicate lato server
 * (firestore.rules / storage.rules): qui servono solo a nascondere i pulsanti.
 */
export type Permission =
  | 'goods.write'        // registrare / modificare entrate e uscite
  | 'goods.delete'
  | 'inventory.write'
  | 'assemblies.write'
  | 'quotes.write'
  | 'quotes.delete'
  | 'quotes.convert'     // trasformare un preventivo in uscita (scarica giacenze)
  | 'customers.write'
  | 'customers.delete'
  | 'users.manage'
  | 'system.maintenance';

const MATRIX: Record<UserRole, Permission[]> = {
  admin: [
    'goods.write', 'goods.delete', 'inventory.write', 'assemblies.write',
    'quotes.write', 'quotes.delete', 'quotes.convert',
    'customers.write', 'customers.delete', 'users.manage', 'system.maintenance',
  ],
  magazzino: [
    'goods.write', 'goods.delete', 'inventory.write', 'assemblies.write',
    'quotes.write', 'quotes.convert', 'customers.write',
  ],
  banco: [
    'assemblies.write', 'quotes.write', 'quotes.delete', 'customers.write',
  ],
};

export const can = (role: UserRole | null | undefined, permission: Permission): boolean =>
  !!role && MATRIX[role]?.includes(permission);
