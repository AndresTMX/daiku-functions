import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  CALLER,
  FakeAdmin,
  fakeJwt,
  FakePasswords,
  makeDeps,
  post,
  postWithJwt,
  SESSION,
  TARGET,
} from "../_shared/testing.ts";
import { createChangePasswordHandler } from "./handler.ts";

const GOOD = "NuevaClave-2026x";
const jwt = fakeJwt({ sub: CALLER, session_id: SESSION });

const flagged = (extra: Record<string, unknown> = {}) => ({
  id: CALLER,
  email: "ana@example.com",
  appMetadata: { must_change_password: true, password_reset_at: "2026-12-07T10:00:00Z" },
  ...extra,
});

function setup() {
  const admin = new FakeAdmin();
  admin.users[CALLER] = flagged();
  const passwords = new FakePasswords();
  const handler = createChangePasswordHandler(makeDeps(admin, { passwords }));
  return { admin, passwords, handler };
}

Deno.test("sin sesión: 401; método distinto de POST: 405", async () => {
  const admin = new FakeAdmin();
  const h = createChangePasswordHandler(makeDeps(admin, { authenticated: false }));
  assertEquals((await h(post({ password: GOOD }))).status, 401);
  assertEquals((await h(new Request("http://x/", { method: "GET" }))).status, 405);
  assertEquals(admin.updates, []);
});

Deno.test("no exige permisos: funciona aunque authorize deniegue", async () => {
  const admin = new FakeAdmin();
  admin.users[CALLER] = flagged();
  const h = createChangePasswordHandler(makeDeps(admin, { allowed: false }));
  assertEquals((await h(postWithJwt(jwt, { password: GOOD }))).status, 200);
});

Deno.test("política: 12-72, letra y dígito ASCII; 422 validation_failed con fields.password", async () => {
  const { admin, handler } = setup();
  const bad = [
    "Corta1abc", // 9
    "SoloLetrasSinNumero",
    "123456789012345",
    "ñññññññññññ1234", // sin letras ASCII
    "A1" + "x".repeat(71), // 73
    "",
    undefined,
    12345678901234,
  ];
  for (const password of bad) {
    const res = await handler(postWithJwt(jwt, { password }));
    assertEquals(res.status, 422, String(password));
    const body = await res.json();
    assertEquals(body.error, "validation_failed");
    assertEquals(typeof body.fields.password, "string");
  }
  assertEquals((await handler(postWithJwt(jwt, { password: "A1" + "x".repeat(10) }))).status, 200);
  assertEquals(admin.updates.length, 1);
});

Deno.test("límites exactos: 11 falla, 12 pasa, 72 pasa, 73 falla", async () => {
  for (const [len, status] of [[11, 422], [12, 200], [72, 200], [73, 422]] as const) {
    const { handler } = setup();
    const password = "a1" + "b".repeat(len - 2);
    assertEquals((await handler(postWithJwt(jwt, { password }))).status, status, String(len));
  }
});

Deno.test("cuerpo inválido: 400 y sin tocar la cuenta", async () => {
  const { admin, handler } = setup();
  assertEquals((await handler(post("{no json"))).status, 400);
  assertEquals((await handler(postWithJwt(jwt, "texto"))).status, 422);
  assertEquals(admin.updates, []);
});

Deno.test("sin bandera: 409 password_change_not_required y no modifica", async () => {
  const { admin, handler } = setup();
  for (
    const appMetadata of [{}, { must_change_password: false }, { must_change_password: "true" }]
  ) {
    admin.users[CALLER] = flagged({ appMetadata });
    const res = await handler(postWithJwt(jwt, { password: GOOD }));
    assertEquals(res.status, 409);
    assertEquals((await res.json()).error, "password_change_not_required");
  }
  assertEquals(admin.updates, []);
  assertEquals(admin.revoked, []);
});

Deno.test("cuenta suspendida: 403 forbidden", async () => {
  const { admin, handler } = setup();
  admin.users[CALLER] = flagged({ bannedUntil: "2999-01-01T00:00:00Z" });
  const res = await handler(postWithJwt(jwt, { password: GOOD }));
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error, "forbidden");
  assertEquals(admin.updates, []);
});

Deno.test("misma contraseña (el login sucede): 422 same_password y no modifica", async () => {
  const { admin, passwords, handler } = setup();
  passwords.matchesCurrent = true;
  const res = await handler(postWithJwt(jwt, { password: GOOD }));
  assertEquals(res.status, 422);
  const body = await res.json();
  assertEquals(body.error, "same_password");
  assertEquals(typeof body.fields.password, "string");
  assertEquals(passwords.checked, [{ email: "ana@example.com", password: GOOD }]);
  assertEquals(admin.updates, []);
  assertEquals(admin.revoked, []);
});

Deno.test("éxito: UNA llamada admin, revoca las demás sesiones excluyendo la actual", async () => {
  const { admin, handler } = setup();
  const res = await handler(postWithJwt(jwt, { password: GOOD, user_id: TARGET }));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { changed: true });
  assertEquals(admin.updates.length, 1);
  assertEquals(admin.updates[0].id, CALLER); // ignora user_id del cuerpo
  assertEquals(admin.updates[0].update.password, GOOD);
  assertEquals(admin.updates[0].update.appMetadata?.must_change_password, false);
  assertEquals(admin.revoked, [{ userId: CALLER, except: SESSION }]);
});

Deno.test("si falla la verificación de contraseña: 500 y no modifica", async () => {
  const { admin, passwords, handler } = setup();
  passwords.fail = true;
  assertEquals((await handler(postWithJwt(jwt, { password: GOOD }))).status, 500);
  assertEquals(admin.updates, []);
});

Deno.test("si falla la revocación: 200 igual, error registrado sin la contraseña", async () => {
  const { admin, handler } = setup();
  admin.failRevoke = true;
  const logged: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void logged.push(args);
  try {
    const res = await handler(postWithJwt(jwt, { password: GOOD }));
    assertEquals(res.status, 200);
    assertEquals(await res.json(), { changed: true });
  } finally {
    console.error = original;
  }
  assertEquals(admin.updates.length, 1);
  assert(logged.length > 0);
  assertEquals(JSON.stringify(logged).includes(GOOD), false);
});

Deno.test("JWT sin session_id: cambia la contraseña y NO revoca nada", async () => {
  const { admin, handler } = setup();
  const res = await handler(postWithJwt(fakeJwt({ sub: CALLER }), { password: GOOD }));
  assertEquals(res.status, 200);
  assertEquals(admin.revoked, []);
});
