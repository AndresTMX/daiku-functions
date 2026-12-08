export type Validated<T> = { ok: true; value: T } | { ok: false; fields: Record<string, string> };

const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const ROLE_RE = /^[a-z][a-z0-9_]*$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL_RE = /\p{C}/u; // control, formato (bidi, ancho cero), sin asignar, sustitutos

export const LIMITS = { email: 254, name: 80, maxRoles: 10, maxBranches: 50 } as const;

export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length === 0 || email.length > LIMITS.email) return null;
  if (!EMAIL_RE.test(email)) return null;
  if (email.split("@")[0].length > 64) return null;
  return email;
}

/** Recorta, colapsa espacios y rechaza caracteres de control. Devuelve null si queda vacío o inválido. */
export function normalizeName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  // Los espacios Unicode (\s) se colapsan antes de revisar; tabuladores y saltos de línea cuentan como espacio.
  const name = input.replace(/\s+/gu, " ").trim();
  if (name.length === 0 || name.length > LIMITS.name) return null;
  if (CONTROL_RE.test(name)) return null;
  return name;
}

function stringList(
  input: unknown,
  max: number,
  min: number,
  item: (s: string) => string | null,
): string[] | null {
  if (!Array.isArray(input) || input.length < min || input.length > max) return null;
  const out = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== "string") return null;
    const v = item(raw);
    if (v === null) return null;
    out.add(v);
  }
  return [...out];
}

export const normalizeRoles = (input: unknown) =>
  stringList(input, LIMITS.maxRoles, 1, (s) => ROLE_RE.test(s) ? s : null);

export const normalizeUuidList = (input: unknown, min = 0) =>
  stringList(input, LIMITS.maxBranches, min, (s) => UUID_RE.test(s) ? s.toLowerCase() : null);

export const normalizeUuid = (input: unknown): string | null =>
  typeof input === "string" && UUID_RE.test(input) ? input.toLowerCase() : null;

export interface CreateUserInput {
  email: string;
  first_name: string;
  last_name: string;
  roles: string[];
  branch_ids: string[];
}

/** Valida y sanea el cuerpo de `createUser`. Ignora campos desconocidos (no se copian al resultado). */
export function validateCreateUser(body: unknown): Validated<CreateUserInput> {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  const email = normalizeEmail(b.email);
  const first_name = normalizeName(b.first_name);
  const last_name = normalizeName(b.last_name);
  const roles = normalizeRoles(b.roles);
  const branch_ids = normalizeUuidList(b.branch_ids);
  if (!email) fields.email = "Correo no válido.";
  if (!first_name) {
    fields.first_name =
      `Nombre requerido (máx. ${LIMITS.name} caracteres, sin caracteres de control).`;
  }
  if (!last_name) {
    fields.last_name =
      `Apellido requerido (máx. ${LIMITS.name} caracteres, sin caracteres de control).`;
  }
  if (!roles) fields.roles = `Indica de 1 a ${LIMITS.maxRoles} roles con nombres válidos.`;
  if (!branch_ids) {
    fields.branch_ids = `Lista de sucursales no válida (máx. ${LIMITS.maxBranches}, ids UUID).`;
  }
  if (Object.keys(fields).length > 0) return { ok: false, fields };
  return {
    ok: true,
    value: {
      email: email!,
      first_name: first_name!,
      last_name: last_name!,
      roles: roles!,
      branch_ids: branch_ids!,
    },
  };
}

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 72;

/** Idéntica a la política de Auth (`letters_digits` ASCII, mín. 12) más el tope de bcrypt (72). */
export function validateNewPassword(input: unknown): string | null {
  if (typeof input !== "string") return null;
  if (input.length < PASSWORD_MIN || input.length > PASSWORD_MAX) return null;
  if (new TextEncoder().encode(input).length > PASSWORD_MAX) return null; // bcrypt corta en 72 bytes
  if (!/[A-Za-z]/.test(input) || !/[0-9]/.test(input)) return null;
  return input;
}
