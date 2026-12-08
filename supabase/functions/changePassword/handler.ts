import { bearerToken, sessionIdFromJwt } from "../_shared/auth.ts";
import {
  errorResponse,
  isRecord,
  json,
  methodNotAllowed,
  preflight,
  readJsonBody,
} from "../_shared/http.ts";
import type { HandlerDeps } from "../_shared/ports.ts";
import { PASSWORD_MAX, PASSWORD_MIN, validateNewPassword } from "../_shared/validation.ts";

/**
 * POST { password }  (JWT de usuario; NO usa permisos: la cuenta con must_change_password no los tiene)
 * 200 { changed: true }
 * 401 unauthorized | 403 forbidden (cuenta suspendida) | 404 user_not_found
 * 409 password_change_not_required | 413 body_too_large | 400 invalid_json
 * 422 validation_failed (fields.password) | 422 same_password (fields.password)
 * 500 update_failed
 *
 * Objetivo: SIEMPRE la cuenta del JWT. Si la revocación de las demás sesiones falla, la contraseña ya cambió:
 * se responde 200 y se registra el fallo (sin datos sensibles).
 */
export function createChangePasswordHandler(deps: HandlerDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return preflight();
    if (req.method !== "POST") return methodNotAllowed();

    const auth = await deps.authenticate(req);
    if (!auth.ok) return auth.response;

    const body = await readJsonBody(req);
    if (!body.ok) return body.response;
    const password = isRecord(body.value) ? validateNewPassword(body.value.password) : null;
    if (password === null) {
      return errorResponse(422, "validation_failed", "La contraseña no cumple los requisitos.", {
        fields: {
          password:
            `Entre ${PASSWORD_MIN} y ${PASSWORD_MAX} caracteres, con al menos una letra (A-Z) y un número.`,
        },
      });
    }

    const userId = auth.caller.id;
    try {
      const user = await deps.admin.getAuthUser(userId);
      if (!user) return errorResponse(404, "user_not_found", "El usuario no existe.");
      if (user.bannedUntil && Date.parse(user.bannedUntil) > Date.now()) {
        return errorResponse(403, "forbidden", "La cuenta está suspendida.");
      }
      if (user.appMetadata.must_change_password !== true) {
        return errorResponse(
          409,
          "password_change_not_required",
          "Tu cuenta no requiere cambiar la contraseña por esta vía.",
        );
      }
      if (!user.email) throw new Error("account_without_email");

      if (await deps.passwords.matches(user.email, password)) {
        return errorResponse(
          422,
          "same_password",
          "La nueva contraseña debe ser distinta de la actual.",
          { fields: { password: "Elige una contraseña distinta de la temporal." } },
        );
      }

      // Una sola llamada: contraseña y bandera cambian juntas. `password_reset_at` (marca de la antigua
      // heurística) se pone en null para limpiar las cuentas que aún la conserven.
      await deps.admin.updateAuthUser(userId, {
        password,
        appMetadata: { must_change_password: false, password_reset_at: null },
      });
    } catch (e) {
      console.error("changePassword_failed", e instanceof Error ? e.name : "unknown");
      return errorResponse(500, "update_failed", "No se pudo cambiar la contraseña.");
    }

    // La contraseña ya cambió: un fallo aquí no se deshace ni se reporta como error al usuario.
    try {
      const sessionId = sessionIdFromJwt(bearerToken(req) ?? "");
      if (sessionId === null) throw new Error("missing_session_id");
      await deps.admin.revokeSessions(userId, sessionId);
    } catch (e) {
      console.error("changePassword_revoke_failed", e instanceof Error ? e.name : "unknown");
    }
    return json({ changed: true });
  };
}
