export type Role = 'ADMIN' | 'SUBSCRIBER';
export type Permission = 'leads:manage' | 'subscribers:manage' | 'ledger:manage' | 'profile:read';

// ADMIN holds '*' (master access). Add new permissions here as features arrive.
const ROLE_PERMISSIONS: Record<Role, readonly (Permission | '*')[]> = {
  ADMIN: ['*'],
  SUBSCRIBER: ['profile:read'],
};

export const can = (role: Role, permission: Permission) =>
  ROLE_PERMISSIONS[role].includes('*') || ROLE_PERMISSIONS[role].includes(permission);
