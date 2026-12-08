import {
  errorResponse,
  isRecord,
  json,
  methodNotAllowed,
  preflight,
  readJsonBody,
} from "../_shared/http.ts";
import { ADMIN_ROLE, canActOnTarget, isSelf } from "../_shared/policy.ts";
import type { HandlerDeps } from "../_shared/ports.ts";
import { normalizeUuid } from "../_shared/validation.ts";

/**
 * POST { user_id }
 * 200 { user_id, temporary_password }  (una sola vez)
 */
export function createResetUserPasswordHandler(deps: HandlerDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return preflight();
    if (req.method !== "POST") return methodNotAllowed();

    const auth = await deps.authorize(req, "users", "manage");
    if (!auth.ok) return auth.response;

    const body = await readJsonBody(req);
    if (!body.ok) return body.response;
    const targetId = isRecord(body.value) ? normalizeUuid(body.value.user_id) : null;
    if (!targetId) {
      return errorResponse(422, "validation_failed", "user_id no es válido.", {
        fields: { user_id: "UUID requerido." },
      });
    }
    if (isSelf(auth.caller.id, targetId)) {
      return errorResponse(
        400,
        "cannot_target_self",
        "Para cambiar tu propia contraseña usa tu perfil.",
      );
    }

    try {
      const target = await deps.admin.getAuthUser(targetId);
      if (!target) return errorResponse(404, "user_not_found", "El usuario no existe.");

      const callerIsAdmin = (await deps.admin.rolesOfUser(auth.caller.id)).includes(ADMIN_ROLE);
      const targetIsAdmin = (await deps.admin.rolesOfUser(targetId)).includes(ADMIN_ROLE);
      if (!canActOnTarget(callerIsAdmin, targetIsAdmin)) {
        return errorResponse(
          403,
          "admin_target_forbidden",
          "Solo un administrador puede actuar sobre la cuenta de un administrador.",
        );
      }

      const password = deps.generatePassword();
      await deps.admin.updateAuthUser(targetId, {
        password,
        appMetadata: { must_change_password: true, password_reset_at: new Date().toISOString() },
      });
      return json({ user_id: targetId, temporary_password: password });
    } catch (e) {
      console.error("resetUserPassword_failed", e instanceof Error ? e.name : "unknown");
      return errorResponse(500, "reset_failed", "No se pudo restablecer la contraseña.");
    }
  };
}
