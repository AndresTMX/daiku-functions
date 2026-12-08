import { errorResponse } from "./http.ts";
import { UUID_RE } from "./validation.ts";

export interface Caller {
  id: string;
}

/** Acceso a GoTrue y a la BD *como el llamante*. Se inyecta para probar sin red. */
export interface AuthGateway {
  /** Valida el JWT contra GoTrue. Devuelve null si no es el JWT de un usuario (token inválido, expirado o llave pública). */
  getUser(jwt: string): Promise<Caller | null>;
  /** Llama `check_permission(module, action)` con el JWT del llamante; lanza si la RPC falla. */
  checkPermission(jwt: string, module: string, action: string): Promise<boolean>;
}

export type AuthResult =
  | { ok: true; caller: Caller }
  | { ok: false; response: Response };

export type Authenticator = (req: Request, module: string, action: string) => Promise<AuthResult>;

export function bearerToken(req: Request): string | null {
  const header = req.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

/**
 * Claim `session_id` del JWT. Solo se decodifica el payload: la firma ya la validó `getUser`.
 * Devuelve null si falta o no es un UUID.
 */
export function sessionIdFromJwt(jwt: string): string | null {
  try {
    const payload = jwt.split(".")[1];
    if (!payload) return null;
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="));
    const claims = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))),
    );
    const id = claims?.session_id;
    return typeof id === "string" && UUID_RE.test(id) ? id.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Cualquier usuario autenticado (JWT de usuario válido). 401 si no. */
export async function requireUser(req: Request, gateway: AuthGateway): Promise<AuthResult> {
  const jwt = bearerToken(req);
  if (!jwt) return deny401();
  try {
    const caller = await gateway.getUser(jwt);
    return caller ? { ok: true, caller } : deny401();
  } catch (e) {
    return unavailable(e);
  }
}

/**
 * Autoriza SOLO con el JWT del encabezado: nunca con datos del cuerpo. La decisión la toma `check_permission`
 * en la BD (cuenta activa, AAL2, rol/permiso), con la sesión del llamante; `service_role` se usa después.
 * Un JWT de la llave pública (anon) no tiene usuario, así que `getUser` lo rechaza con 401.
 */
export async function requirePermission(
  req: Request,
  module: string,
  action: string,
  gateway: AuthGateway,
): Promise<AuthResult> {
  const user = await requireUser(req, gateway);
  if (!user.ok) return user;
  try {
    const allowed = await gateway.checkPermission(bearerToken(req)!, module, action);
    return allowed ? user : {
      ok: false,
      response: errorResponse(403, "forbidden", "No tienes permiso para esta acción."),
    };
  } catch (e) {
    return unavailable(e);
  }
}

const deny401 = (): AuthResult => ({
  ok: false,
  response: errorResponse(401, "unauthorized", "Sesión no válida o expirada."),
});

function unavailable(e: unknown): AuthResult {
  // Solo el nombre del error: nada del contenido de la petición.
  console.error("auth_gateway_failed", e instanceof Error ? e.name : "unknown");
  return {
    ok: false,
    response: errorResponse(500, "auth_unavailable", "No se pudo verificar la sesión."),
  };
}
