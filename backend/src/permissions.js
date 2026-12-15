// What each staff role may do. super_admin can do everything.
export const ROLES = {
  super_admin: { label: 'Super admin', can: ['*'] },
  finance: { label: 'Finance', can: ['overview', 'customers.read', 'investments', 'deposits', 'withdrawals', 'payment_methods.read', 'plans.read', 'reports'] },
  compliance: { label: 'Compliance', can: ['overview', 'customers.read', 'customers.manage', 'compliance', 'deposits.read', 'withdrawals.read', 'investments.read', 'audit', 'reports'] },
  support: { label: 'Support', can: ['customers.read', 'support', 'deposits.read', 'withdrawals.read', 'investments.read'] },
  content: { label: 'Content', can: ['plans.read', 'content', 'notifications'] },
};
export const STAFF_ROLES = Object.keys(ROLES);
export const isStaff = (role) => Object.hasOwn(ROLES, role);
/** Holding "deposits" also grants "deposits.read". */
export function can(role, permission) {
  const list = ROLES[role]?.can ?? [];
  return list.includes('*') || list.includes(permission) || list.includes(permission.split('.')[0]);
}
