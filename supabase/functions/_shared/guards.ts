import { errorResponse } from "./http.ts";
import { ADMIN_ROLE, canManageUsers } from "./policy.ts";
import type { UserAdminPort } from "./ports.ts";

/**
 * Tras `users:manage`, exige además el rol admin (leído en servidor). Devuelve la respuesta de rechazo o null.
 * Provisional: se retira cuando haya jerarquía de roles.
 */
export async function requireAdminRole(
  admin: UserAdminPort,
  callerId: string,
): Promise<Response | null> {
  try {
    const isAdmin = (await admin.rolesOfUser(callerId)).includes(ADMIN_ROLE);
    if (canManageUsers(isAdmin)) return null;
    return errorResponse(
      403,
      "admin_required",
      "Solo un administrador puede realizar esta acción.",
    );
  } catch (e) {
    console.error("admin_check_failed", e instanceof Error ? e.name : "unknown");
    return errorResponse(500, "auth_unavailable", "No se pudo verificar la sesión.");
  }
}
