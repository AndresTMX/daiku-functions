import { assertEquals } from "jsr:@std/assert@1";
import { CALLER, FakeAdmin, makeDeps, post, TARGET } from "../_shared/testing.ts";
import { createSetUserActiveHandler } from "./handler.ts";

Deno.test("401/403 sin tocar la cuenta", async () => {
  for (
    const [opts, status] of [[{ authenticated: false }, 401], [{ allowed: false }, 403]] as const
  ) {
    const admin = new FakeAdmin();
    const res = await createSetUserActiveHandler(makeDeps(admin, opts))(
      post({ user_id: TARGET, active: false }),
    );
    assertEquals(res.status, status);
    assertEquals(admin.updates, []);
  }
});

Deno.test("suspende con ban largo y reactiva con none", async () => {
  const admin = new FakeAdmin();
  const h = createSetUserActiveHandler(makeDeps(admin));
  assertEquals((await h(post({ user_id: TARGET, active: false }))).status, 200);
  assertEquals((await h(post({ user_id: TARGET, active: true }))).status, 200);
  assertEquals(admin.updates.map((u) => u.update.banDuration), ["876000h", "none"]);
  // Solo al suspender se revocan las sesiones; reactivar no.
  assertEquals(admin.revoked, [{ userId: TARGET, except: null }]);
});

Deno.test("no puede suspenderse a sí mismo", async () => {
  const admin = new FakeAdmin();
  const res = await createSetUserActiveHandler(makeDeps(admin))(
    post({ user_id: CALLER, active: false }),
  );
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, "cannot_suspend_self");
  assertEquals(admin.updates, []);
});

Deno.test("solo admin: sin rol admin 403 admin_required y no toca la cuenta", async () => {
  const admin = new FakeAdmin();
  admin.roles[CALLER] = ["sales"];
  const res = await createSetUserActiveHandler(makeDeps(admin))(
    post({ user_id: TARGET, active: false }),
  );
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error, "admin_required");
  assertEquals(admin.updates, []);
  assertEquals(admin.revoked, []);
});

Deno.test("validación: active debe ser booleano; usuario inexistente 404", async () => {
  const h = createSetUserActiveHandler(makeDeps(new FakeAdmin()));
  assertEquals((await h(post({ user_id: TARGET, active: "false" }))).status, 422);
  assertEquals(
    (await h(post({ user_id: "00000000-0000-4000-8000-0000000000aa", active: false }))).status,
    404,
  );
});
