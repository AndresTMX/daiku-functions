// Decisiones de autorización puras (sin red): las prueba `policy.test.ts`.
export const ADMIN_ROLE = "admin";

/** Solo un admin puede asignar el rol admin. */
export function canAssignRoles(callerIsAdmin: boolean, roles: string[]): boolean {
  return callerIsAdmin || !roles.includes(ADMIN_ROLE);
}

/** Solo un admin puede actuar sobre la cuenta de un admin. */
export function canActOnTarget(callerIsAdmin: boolean, targetIsAdmin: boolean): boolean {
  return callerIsAdmin || !targetIsAdmin;
}

export const isSelf = (callerId: string, targetId: string) => callerId === targetId;

/** Margen entre «el servidor puso la contraseña temporal» y «el usuario la cambió». */
export const MIN_GAP_MS = 2_000;

export type PasswordChangeDecision = "not_flagged" | "change_not_detected" | "ok";

/**
 * ¿Puede el usuario quitarse `must_change_password`?
 * Heurística: el servidor guarda `password_reset_at` al fijar la contraseña temporal; GoTrue actualiza
 * `updated_at` al cambiar la contraseña. Si `updated_at` es posterior a esa marca (+ margen), hubo un cambio
 * posterior a la contraseña temporal. No es una prueba criptográfica: ver el comentario de la función.
 */
export function evaluatePasswordChange(
  appMetadata: Record<string, unknown>,
  updatedAt: string | undefined,
): PasswordChangeDecision {
  if (appMetadata.must_change_password !== true) return "not_flagged";
  const resetAt = typeof appMetadata.password_reset_at === "string"
    ? Date.parse(appMetadata.password_reset_at)
    : NaN;
  const updated = updatedAt ? Date.parse(updatedAt) : NaN;
  if (Number.isNaN(resetAt) || Number.isNaN(updated)) return "change_not_detected";
  return updated - resetAt >= MIN_GAP_MS ? "ok" : "change_not_detected";
}
