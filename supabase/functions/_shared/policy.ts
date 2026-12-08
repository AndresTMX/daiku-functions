// Decisiones de autorización puras (sin red): las prueba `policy.test.ts`.
export const ADMIN_ROLE = "admin";

/** Provisional: administrar usuarios es solo para el rol admin hasta que haya jerarquía de roles. */
export function canManageUsers(callerIsAdmin: boolean): boolean {
  return callerIsAdmin;
}

export const isSelf = (callerId: string, targetId: string) => callerId === targetId;
