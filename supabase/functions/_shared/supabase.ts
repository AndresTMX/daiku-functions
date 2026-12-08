// Cableado real con supabase-js. Sin lógica de negocio: se ejercita contra el stack local, no con pruebas unitarias.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";
import type { AuthGateway } from "./auth.ts";
import {
  type AuthUserInfo,
  type PasswordVerifier,
  PortError,
  type UserAdminPort,
} from "./ports.ts";

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}

const noSession = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};

export function createAuthGateway(): AuthGateway {
  const url = env("SUPABASE_URL");
  const anonKey = env("SUPABASE_ANON_KEY");
  // Cliente con la llave pública + el JWT del llamante: la BD ve a ese usuario en auth.uid().
  const asCaller = (jwt: string) =>
    createClient(url, anonKey, {
      ...noSession,
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
  return {
    async getUser(jwt) {
      const { data, error } = await createClient(url, anonKey, noSession).auth.getUser(jwt);
      if (error || !data.user?.id) return null;
      return { id: data.user.id };
    },
    async checkPermission(jwt, module, action) {
      const { data, error } = await asCaller(jwt).rpc("check_permission", {
        p_module: module,
        p_action: action,
      });
      if (error) throw new Error(`check_permission: ${error.code ?? "error"}`);
      return data === true;
    },
  };
}

export function createUserAdminPort(): UserAdminPort {
  // service_role: solo vive en el servidor y se usa DESPUÉS de autorizar al llamante.
  const db: SupabaseClient = createClient(
    env("SUPABASE_URL"),
    env("SUPABASE_SERVICE_ROLE_KEY"),
    noSession,
  );
  const fail = (what: string, e: { code?: string; message?: string } | null): never => {
    // Se registra el contexto y el código, nunca el payload (puede contener la contraseña temporal).
    console.error(`${what} falló`, e?.code ?? "");
    throw new PortError("unexpected", `${what} falló`);
  };

  return {
    async rolesOfUser(userId) {
      const { data, error } = await db.from("user_roles").select("role").eq("user_id", userId);
      if (error) fail("rolesOfUser", error);
      return (data ?? []).map((r: { role: string }) => r.role);
    },
    async existingRoles(names) {
      const { data, error } = await db.from("roles").select("name").in("name", names);
      if (error) fail("existingRoles", error);
      return (data ?? []).map((r: { name: string }) => r.name);
    },
    async activeBranchIds(ids) {
      if (ids.length === 0) return [];
      const { data, error } = await db.from("branches").select("id").in("id", ids).eq(
        "active",
        true,
      );
      if (error) fail("activeBranchIds", error);
      return (data ?? []).map((r: { id: string }) => r.id);
    },
    async getAuthUser(id): Promise<AuthUserInfo | null> {
      const { data, error } = await db.auth.admin.getUserById(id);
      if (error) {
        if (error.status === 404 || error.code === "user_not_found") return null;
        fail("getAuthUser", error);
      }
      const u = data?.user;
      if (!u) return null;
      return {
        id: u.id,
        email: u.email,
        appMetadata: (u.app_metadata ?? {}) as Record<string, unknown>,
        updatedAt: u.updated_at,
        bannedUntil: (u as { banned_until?: string | null }).banned_until ?? null,
      };
    },
    async createAuthUser({ email, password, appMetadata }) {
      const { data, error } = await db.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: appMetadata,
      });
      if (error) {
        if (error.code === "email_exists" || error.code === "user_already_exists") {
          throw new PortError("email_taken");
        }
        fail("createAuthUser", error);
      }
      return { id: data!.user!.id };
    },
    async deleteAuthUser(id) {
      const { error } = await db.auth.admin.deleteUser(id);
      if (error) fail("deleteAuthUser", error);
    },
    async updateAuthUser(id, u) {
      const { error } = await db.auth.admin.updateUserById(id, {
        ...(u.password !== undefined && { password: u.password }),
        ...(u.appMetadata !== undefined && { app_metadata: u.appMetadata }),
        ...(u.banDuration !== undefined && { ban_duration: u.banDuration }),
      });
      if (error) fail("updateAuthUser", error);
    },
    async createProfile(userId, firstName, lastName, roles) {
      const { error } = await db.rpc("create_user_profile", {
        p_user_id: userId,
        p_first_name: firstName,
        p_last_name: lastName,
        p_roles: roles,
      });
      if (error) fail("createProfile", error);
    },
    async addUserBranches(userId, branchIds) {
      if (branchIds.length === 0) return;
      const { error } = await db.from("user_branches").insert(
        branchIds.map((b) => ({ user_id: userId, branch_id: b })),
      );
      if (error) fail("addUserBranches", error);
    },
    async revokeSessions(userId, exceptSessionId) {
      const { data, error } = await db.rpc("_revoke_user_sessions", {
        p_user_id: userId,
        p_except_session: exceptSessionId,
      });
      if (error) fail("revokeSessions", error);
      return typeof data === "number" ? data : 0;
    },
  };
}

export function createPasswordVerifier(): PasswordVerifier {
  const url = env("SUPABASE_URL");
  const anonKey = env("SUPABASE_ANON_KEY");
  return {
    async matches(email, password) {
      // Cliente sin persistencia. Si el login sucede se crea una sesión: la revocación posterior (que solo
      // excluye la sesión actual del llamante) también la elimina.
      const { data, error } = await createClient(url, anonKey, noSession).auth.signInWithPassword({
        email,
        password,
      });
      if (!error && data.session) return true;
      if (error?.code === "invalid_credentials") return false;
      console.error("verifyPassword falló", error?.code ?? "");
      throw new Error("verifyPassword falló");
    },
  };
}
