// Operaciones con privilegios de servidor (service_role). Interfaz para poder sustituirla en pruebas.
export type PortErrorCode = "email_taken" | "not_found" | "unexpected";

export class PortError extends Error {
  constructor(public code: PortErrorCode, message: string = code) {
    super(message);
    this.name = "PortError";
  }
}

export interface AuthUserInfo {
  id: string;
  appMetadata: Record<string, unknown>;
  email?: string;
  updatedAt?: string;
  bannedUntil?: string | null;
}

export interface AuthUserUpdate {
  password?: string;
  appMetadata?: Record<string, unknown>;
  /** "none" levanta la suspensión; "876000h" (~100 años) la aplica. */
  banDuration?: string;
}

export interface UserAdminPort {
  rolesOfUser(userId: string): Promise<string[]>;
  existingRoles(names: string[]): Promise<string[]>;
  activeBranchIds(ids: string[]): Promise<string[]>;
  getAuthUser(id: string): Promise<AuthUserInfo | null>;
  createAuthUser(
    input: { email: string; password: string; appMetadata: Record<string, unknown> },
  ): Promise<{ id: string }>;
  deleteAuthUser(id: string): Promise<void>;
  updateAuthUser(id: string, update: AuthUserUpdate): Promise<void>;
  createProfile(
    userId: string,
    firstName: string,
    lastName: string,
    roles: string[],
  ): Promise<void>;
  addUserBranches(userId: string, branchIds: string[]): Promise<void>;
  /** Borra las sesiones del usuario salvo `exceptSessionId` (null = todas). Devuelve cuántas borró. */
  revokeSessions(userId: string, exceptSessionId: string | null): Promise<number>;
}

/** Comprueba si `password` es la contraseña vigente de `email` (login con cliente anon sin persistencia). */
export interface PasswordVerifier {
  /** true si el login SUCEDE. Lanza ante cualquier fallo que no sea «credenciales inválidas». */
  matches(email: string, password: string): Promise<boolean>;
}

export const BAN_FOREVER = "876000h";
export const BAN_NONE = "none";

import type { Authenticator, AuthResult } from "./auth.ts";

export interface HandlerDeps {
  /** `requirePermission` ya enlazado a su gateway. */
  authorize: Authenticator;
  /** `requireUser` ya enlazado a su gateway. */
  authenticate: (req: Request) => Promise<AuthResult>;
  admin: UserAdminPort;
  passwords: PasswordVerifier;
  generatePassword: () => string;
}
