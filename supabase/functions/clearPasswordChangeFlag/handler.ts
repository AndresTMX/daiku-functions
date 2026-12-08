import { errorResponse, json, methodNotAllowed, preflight } from "../_shared/http.ts";
import { evaluatePasswordChange } from "../_shared/policy.ts";
import type { HandlerDeps } from "../_shared/ports.ts";

/**
 * POST (sin cuerpo; el objetivo es SIEMPRE la cuenta del JWT)
 * 200 { cleared: boolean }   409 password_change_not_detected
 *
 * Verificación (heurística, ver `evaluatePasswordChange`): el flag debe existir y `updated_at` de la cuenta debe
 * ser posterior a `password_reset_at` (marca que pone el servidor al fijar la contraseña temporal) + margen.
 * LIMITACIÓN: GoTrue no expone «fecha de último cambio de contraseña»; cualquier otra actualización de la cuenta
 * posterior a la marca (p. ej. un cambio de correo) también la satisface. El riesgo es bajo: el flag es una política
 * de UX y el usuario solo se la quita a sí mismo. Para garantía fuerte haría falta un hook de GoTrue
 * (Password Update Hook) que quite el flag al cambiar la contraseña.
 */
export function createClearPasswordChangeFlagHandler(deps: HandlerDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return preflight();
    if (req.method !== "POST") return methodNotAllowed();

    const auth = await deps.authenticate(req);
    if (!auth.ok) return auth.response;

    try {
      const user = await deps.admin.getAuthUser(auth.caller.id);
      if (!user) return errorResponse(404, "user_not_found", "El usuario no existe.");
      // Una cuenta suspendida no debe poder modificar su estado.
      if (user.bannedUntil && Date.parse(user.bannedUntil) > Date.now()) {
        return errorResponse(403, "forbidden", "La cuenta está suspendida.");
      }

      const decision = evaluatePasswordChange(user.appMetadata, user.updatedAt);
      if (decision === "not_flagged") return json({ cleared: false });
      if (decision === "change_not_detected") {
        return errorResponse(409, "password_change_not_detected", "Primero cambia tu contraseña.");
      }

      // false (no borrar la clave) es determinista aunque GoTrue fusione app_metadata; el cliente compara con `=== true`.
      await deps.admin.updateAuthUser(auth.caller.id, {
        appMetadata: { must_change_password: false, password_reset_at: null },
      });
      return json({ cleared: true });
    } catch (e) {
      console.error("clearPasswordChangeFlag_failed", e instanceof Error ? e.name : "unknown");
      return errorResponse(500, "update_failed", "No se pudo actualizar la cuenta.");
    }
  };
}
