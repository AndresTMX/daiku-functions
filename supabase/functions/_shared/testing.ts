// Dobles de prueba compartidos por los handlers (solo para tests).
import type { AuthResult } from "./auth.ts";
import {
  type AuthUserInfo,
  type AuthUserUpdate,
  type HandlerDeps,
  type PasswordVerifier,
  PortError,
  type UserAdminPort,
} from "./ports.ts";
import { errorResponse } from "./http.ts";

export const CALLER = "00000000-0000-4000-8000-000000000001";
export const TARGET = "00000000-0000-4000-8000-000000000002";
export const BRANCH = "00000000-0000-4000-8000-0000000000b1";

export class FakeAdmin implements UserAdminPort {
  calls: string[] = [];
  // El llamante es admin por defecto: createUser/resetUserPassword/setUserActive exigen ese rol.
  roles: Record<string, string[]> = { [CALLER]: ["admin"], [TARGET]: [] };
  catalog = ["admin", "sales"];
  branches = [BRANCH];
  users: Record<string, AuthUserInfo> = {
    [CALLER]: { id: CALLER, appMetadata: {} },
    [TARGET]: { id: TARGET, appMetadata: {} },
  };
  revoked: { userId: string; except: string | null }[] = [];
  failRevoke = false;
  updates: { id: string; update: AuthUserUpdate }[] = [];
  created: { email: string; password: string; appMetadata: Record<string, unknown> }[] = [];
  failAt?: "createProfile" | "addUserBranches" | "createAuthUser" | "deleteAuthUser";
  emailTaken = false;

  rolesOfUser(id: string) {
    return Promise.resolve(this.roles[id] ?? []);
  }
  existingRoles(names: string[]) {
    return Promise.resolve(names.filter((n) => this.catalog.includes(n)));
  }
  activeBranchIds(ids: string[]) {
    return Promise.resolve(ids.filter((i) => this.branches.includes(i)));
  }
  getAuthUser(id: string) {
    return Promise.resolve(this.users[id] ?? null);
  }
  createAuthUser(input: { email: string; password: string; appMetadata: Record<string, unknown> }) {
    this.calls.push("createAuthUser");
    if (this.emailTaken) return Promise.reject(new PortError("email_taken"));
    if (this.failAt === "createAuthUser") return Promise.reject(new PortError("unexpected"));
    this.created.push(input);
    return Promise.resolve({ id: "new-user-id" });
  }
  deleteAuthUser(id: string) {
    this.calls.push(`deleteAuthUser:${id}`);
    return this.failAt === "deleteAuthUser"
      ? Promise.reject(new PortError("unexpected"))
      : Promise.resolve();
  }
  updateAuthUser(id: string, update: AuthUserUpdate) {
    this.updates.push({ id, update });
    return Promise.resolve();
  }
  revokeSessions(userId: string, except: string | null) {
    if (this.failRevoke) return Promise.reject(new PortError("unexpected"));
    this.revoked.push({ userId, except });
    return Promise.resolve(1);
  }
  createProfile() {
    this.calls.push("createProfile");
    return this.failAt === "createProfile"
      ? Promise.reject(new PortError("unexpected"))
      : Promise.resolve();
  }
  addUserBranches() {
    this.calls.push("addUserBranches");
    return this.failAt === "addUserBranches"
      ? Promise.reject(new PortError("unexpected"))
      : Promise.resolve();
  }
}

export class FakePasswords implements PasswordVerifier {
  checked: { email: string; password: string }[] = [];
  /** Resultado de «el login sucede con esa contraseña». */
  matchesCurrent = false;
  fail = false;
  matches(email: string, password: string) {
    this.checked.push({ email, password });
    return this.fail ? Promise.reject(new Error("boom")) : Promise.resolve(this.matchesCurrent);
  }
}

export function makeDeps(
  admin: FakeAdmin,
  opts: { allowed?: boolean; authenticated?: boolean; passwords?: PasswordVerifier } = {},
): HandlerDeps {
  const { allowed = true, authenticated = true } = opts;
  const unauthorized = (): AuthResult => ({
    ok: false,
    response: errorResponse(401, "unauthorized", "x"),
  });
  return {
    authorize: (_req, _m, _a) =>
      Promise.resolve(
        !authenticated ? unauthorized() : allowed ? { ok: true, caller: { id: CALLER } } : {
          ok: false,
          response: errorResponse(403, "forbidden", "x"),
        },
      ),
    authenticate: () =>
      Promise.resolve(authenticated ? { ok: true, caller: { id: CALLER } } : unauthorized()),
    admin,
    passwords: opts.passwords ?? new FakePasswords(),
    generatePassword: () => "Temp-Password-1234",
  };
}

export const post = (body: unknown) =>
  new Request("http://localhost/fn", {
    method: "POST",
    headers: { Authorization: "Bearer t", "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

export const SESSION = "00000000-0000-4000-8000-0000000000e1";

const b64url = (o: unknown) =>
  btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** JWT sin firma válida (el handler solo decodifica el payload; la firma la valida `getUser`). */
export const fakeJwt = (claims: Record<string, unknown>) =>
  `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(claims)}.sig`;

export const postWithJwt = (jwt: string, body: unknown) =>
  new Request("http://localhost/fn", {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
