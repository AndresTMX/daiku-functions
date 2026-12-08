import { assertEquals } from "jsr:@std/assert@1";
import { CALLER, FakeAdmin, makeDeps, post, TARGET } from "../_shared/testing.ts";
import { createClearPasswordChangeFlagHandler } from "./handler.ts";

const flagged = (updatedAt: string) => ({
  id: CALLER,
  appMetadata: { must_change_password: true, password_reset_at: "2026-12-07T10:00:00.000Z" },
  updatedAt,
});

Deno.test("sin sesión: 401", async () => {
  const admin = new FakeAdmin();
  const res = await createClearPasswordChangeFlagHandler(makeDeps(admin, { authenticated: false }))(
    post({}),
  );
  assertEquals(res.status, 401);
});

Deno.test("quita el flag solo de la cuenta del JWT, ignorando user_id del cuerpo", async () => {
  const admin = new FakeAdmin();
  admin.users[CALLER] = flagged("2026-12-07T10:30:00Z");
  const res = await createClearPasswordChangeFlagHandler(makeDeps(admin))(
    post({ user_id: TARGET }),
  );
  assertEquals(await res.json(), { cleared: true });
  assertEquals(admin.updates.map((u) => u.id), [CALLER]);
  assertEquals(admin.updates[0].update.appMetadata?.must_change_password, false);
});

Deno.test("sin cambio de contraseña detectado: 409 y no modifica", async () => {
  const admin = new FakeAdmin();
  admin.users[CALLER] = flagged("2026-12-07T10:00:00.100Z");
  const res = await createClearPasswordChangeFlagHandler(makeDeps(admin))(post({}));
  assertEquals(res.status, 409);
  assertEquals((await res.json()).error, "password_change_not_detected");
  assertEquals(admin.updates, []);
});

Deno.test("sin flag: idempotente, cleared false", async () => {
  const admin = new FakeAdmin();
  const res = await createClearPasswordChangeFlagHandler(makeDeps(admin))(post({}));
  assertEquals(await res.json(), { cleared: false });
  assertEquals(admin.updates, []);
});

Deno.test("cuenta suspendida: 403", async () => {
  const admin = new FakeAdmin();
  admin.users[CALLER] = { ...flagged("2026-12-07T10:30:00Z"), bannedUntil: "2999-01-01T00:00:00Z" };
  const res = await createClearPasswordChangeFlagHandler(makeDeps(admin))(post({}));
  assertEquals(res.status, 403);
  assertEquals(admin.updates, []);
});
