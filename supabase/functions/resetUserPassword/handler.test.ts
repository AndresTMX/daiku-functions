import { assertEquals } from "jsr:@std/assert@1";
import { CALLER, FakeAdmin, makeDeps, post, TARGET } from "../_shared/testing.ts";
import { createResetUserPasswordHandler } from "./handler.ts";

Deno.test("401/403 sin tocar la cuenta", async () => {
  for (
    const [opts, status] of [[{ authenticated: false }, 401], [{ allowed: false }, 403]] as const
  ) {
    const admin = new FakeAdmin();
    const res = await createResetUserPasswordHandler(makeDeps(admin, opts))(
      post({ user_id: TARGET }),
    );
    assertEquals(res.status, status);
    assertEquals(admin.updates, []);
  }
});

Deno.test("restablece: contraseña nueva, flag y revoca TODAS las sesiones del afectado", async () => {
  const admin = new FakeAdmin();
  const res = await createResetUserPasswordHandler(makeDeps(admin))(post({ user_id: TARGET }));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { user_id: TARGET, temporary_password: "Temp-Password-1234" });
  const u = admin.updates[0].update;
  assertEquals(u.password, "Temp-Password-1234");
  assertEquals(u.appMetadata?.must_change_password, true);
  assertEquals(u.appMetadata, { must_change_password: true });
  assertEquals(admin.revoked, [{ userId: TARGET, except: null }]);
});

Deno.test("solo admin: sin rol admin 403 admin_required y no toca la cuenta", async () => {
  const admin = new FakeAdmin();
  admin.roles[CALLER] = ["sales"];
  const res = await createResetUserPasswordHandler(makeDeps(admin))(post({ user_id: TARGET }));
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error, "admin_required");
  assertEquals(admin.updates, []);
  assertEquals(admin.revoked, []);
});

Deno.test("si falla la revocación: 500 reset_failed sin filtrar la contraseña", async () => {
  const admin = new FakeAdmin();
  admin.failRevoke = true;
  const res = await createResetUserPasswordHandler(makeDeps(admin))(post({ user_id: TARGET }));
  assertEquals(res.status, 500);
  assertEquals(JSON.stringify(await res.json()).includes("Temp-Password"), false);
});

Deno.test("user_id inválido 422, propio 400, inexistente 404", async () => {
  const h = createResetUserPasswordHandler(makeDeps(new FakeAdmin()));
  assertEquals((await h(post({ user_id: "x" }))).status, 422);
  assertEquals((await h(post({ user_id: CALLER }))).status, 400);
  assertEquals((await h(post({ user_id: "00000000-0000-4000-8000-0000000000aa" }))).status, 404);
});
