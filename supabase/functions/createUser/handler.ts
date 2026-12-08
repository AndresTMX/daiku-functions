import { errorResponse, json, methodNotAllowed, preflight, readJsonBody } from "../_shared/http.ts";
import { requireAdminRole } from "../_shared/guards.ts";
import { type HandlerDeps, PortError } from "../_shared/ports.ts";
import { validateCreateUser } from "../_shared/validation.ts";

/**
 * POST { email, first_name, last_name, roles: string[], branch_ids: string[] }
 * 201 { user_id, email, temporary_password }  (la contraseña se devuelve UNA vez; no se guarda ni se registra)
 */
export function createCreateUserHandler(deps: HandlerDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return preflight();
    if (req.method !== "POST") return methodNotAllowed();

    const auth = await deps.authorize(req, "users", "manage");
    if (!auth.ok) return auth.response;
    // Provisional: solo admin hasta que haya jerarquía de roles.
    const notAdmin = await requireAdminRole(deps.admin, auth.caller.id);
    if (notAdmin) return notAdmin;

    const body = await readJsonBody(req);
    if (!body.ok) return body.response;
    const input = validateCreateUser(body.value);
    if (!input.ok) {
      return errorResponse(422, "validation_failed", "Revisa los datos enviados.", {
        fields: input.fields,
      });
    }
    const { email, first_name, last_name, roles, branch_ids } = input.value;

    try {
      const knownRoles = await deps.admin.existingRoles(roles);
      if (knownRoles.length !== roles.length) {
        return errorResponse(422, "invalid_roles", "Alguno de los roles no existe.");
      }
      const activeBranches = await deps.admin.activeBranchIds(branch_ids);
      if (activeBranches.length !== branch_ids.length) {
        return errorResponse(422, "invalid_branches", "Alguna sucursal no existe o está inactiva.");
      }

      const password = deps.generatePassword();
      let userId: string;
      try {
        ({ id: userId } = await deps.admin.createAuthUser({
          email,
          password,
          appMetadata: { must_change_password: true },
        }));
      } catch (e) {
        if (e instanceof PortError && e.code === "email_taken") {
          return errorResponse(409, "email_taken", "Ya existe una cuenta con ese correo.");
        }
        throw e;
      }

      try {
        await deps.admin.createProfile(userId, first_name, last_name, roles);
        await deps.admin.addUserBranches(userId, branch_ids);
      } catch (e) {
        // Compensación: borrar la cuenta arrastra perfil, roles y sucursales (ON DELETE CASCADE).
        try {
          await deps.admin.deleteAuthUser(userId);
        } catch {
          console.error("rollback_failed", userId);
          return errorResponse(
            500,
            "rollback_failed",
            "No se pudo crear la cuenta y quedó incompleta; avisa a un administrador.",
            { user_id: userId },
          );
        }
        throw e;
      }

      return json({ user_id: userId, email, temporary_password: password }, 201);
    } catch (e) {
      console.error("createUser_failed", e instanceof Error ? e.name : "unknown");
      return errorResponse(
        500,
        "create_failed",
        "No se pudo crear el usuario. No se hizo ningún cambio.",
      );
    }
  };
}
