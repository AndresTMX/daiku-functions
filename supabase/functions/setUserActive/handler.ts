import {
  errorResponse,
  isRecord,
  json,
  methodNotAllowed,
  preflight,
  readJsonBody,
} from "../_shared/http.ts";
import { ADMIN_ROLE, canActOnTarget, isSelf } from "../_shared/policy.ts";
import { BAN_FOREVER, BAN_NONE, type HandlerDeps } from "../_shared/ports.ts";
import { normalizeUuid } from "../_shared/validation.ts";

/**
 * POST { user_id, active: boolean }
 * 200 { user_id, active }
 * Suspender = ban de GoTrue (la BD lo lee en `_is_account_active`). El JWT vigente caduca como máximo en 1 h,
 * pero `check_permission` ya niega el acceso en vivo.
 */
export function createSetUserActiveHandler(deps: HandlerDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return preflight();
    if (req.method !== "POST") return methodNotAllowed();

    const auth = await deps.authorize(req, "users", "manage");
    if (!auth.ok) return auth.response;

    const body = await readJsonBody(req);
    if (!body.ok) return body.response;
    const b = isRecord(body.value) ? body.value : {};
    const targetId = normalizeUuid(b.user_id);
    if (!targetId || typeof b.active !== "boolean") {
      return errorResponse(422, "validation_failed", "Indica user_id (UUID) y active (booleano).", {
        fields: {
          ...(!targetId && { user_id: "UUID requerido." }),
          ...(typeof b.active !== "boolean" && { active: "Booleano requerido." }),
        },
      });
    }
    // Solo bloquea suspenderse: reactivarse a sí mismo no puede ocurrir (una cuenta suspendida no pasa el gate).
    if (!b.active && isSelf(auth.caller.id, targetId)) {
      return errorResponse(400, "cannot_suspend_self", "No puedes suspender tu propia cuenta.");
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

      await deps.admin.updateAuthUser(targetId, { banDuration: b.active ? BAN_NONE : BAN_FOREVER });
      return json({ user_id: targetId, active: b.active });
    } catch (e) {
      console.error("setUserActive_failed", e instanceof Error ? e.name : "unknown");
      return errorResponse(500, "update_failed", "No se pudo actualizar el estado de la cuenta.");
    }
  };
}
