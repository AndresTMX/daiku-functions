import { requirePermission, requireUser } from "./auth.ts";
import { generateTempPassword } from "./password.ts";
import type { HandlerDeps } from "./ports.ts";
import { createAuthGateway, createPasswordVerifier, createUserAdminPort } from "./supabase.ts";

/** Dependencias reales para los `index.ts`. Se crean una vez al arrancar la función. */
export function defaultDeps(): HandlerDeps {
  const gateway = createAuthGateway();
  return {
    authorize: (req, module, action) => requirePermission(req, module, action, gateway),
    authenticate: (req) => requireUser(req, gateway),
    admin: createUserAdminPort(),
    passwords: createPasswordVerifier(),
    generatePassword: () => generateTempPassword(),
  };
}
