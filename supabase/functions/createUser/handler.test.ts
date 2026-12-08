import { assert, assertEquals } from "jsr:@std/assert@1";
import { BRANCH, CALLER, FakeAdmin, makeDeps, post } from "../_shared/testing.ts";
import { createCreateUserHandler } from "./handler.ts";

const valid = {
  email: "Ana@Example.com",
  first_name: "Ana",
  last_name: "Pérez",
  roles: ["sales"],
  branch_ids: [BRANCH],
};

Deno.test("sin sesión 401 y con sesión sin permiso 403, antes de tocar nada", async () => {
  for (
    const [opts, status] of [[{ authenticated: false }, 401], [{ allowed: false }, 403]] as const
  ) {
    const admin = new FakeAdmin();
    const res = await createCreateUserHandler(makeDeps(admin, opts))(post(valid));
    assertEquals(res.status, status);
    assertEquals(admin.calls, []);
  }
});

Deno.test("método distinto de POST: 405; OPTIONS: 204", async () => {
  const h = createCreateUserHandler(makeDeps(new FakeAdmin()));
  assertEquals((await h(new Request("http://x/", { method: "GET" }))).status, 405);
  assertEquals((await h(new Request("http://x/", { method: "OPTIONS" }))).status, 204);
});

Deno.test("cuerpo inválido: 400 JSON, 422 validación con campos", async () => {
  const h = createCreateUserHandler(makeDeps(new FakeAdmin()));
  assertEquals((await h(post("{no json"))).status, 400);
  const res = await h(post({ email: "x" }));
  assertEquals(res.status, 422);
  assertEquals((await res.json()).error, "validation_failed");
});

Deno.test("crea la cuenta: 201, correo saneado, flag y contraseña devuelta una vez, sin cache", async () => {
  const admin = new FakeAdmin();
  const res = await createCreateUserHandler(makeDeps(admin))(post(valid));
  assertEquals(res.status, 201);
  assertEquals(res.headers.get("Cache-Control"), "no-store");
  assertEquals(await res.json(), {
    user_id: "new-user-id",
    email: "ana@example.com",
    temporary_password: "Temp-Password-1234",
  });
  assertEquals(admin.calls, ["createAuthUser", "createProfile", "addUserBranches"]);
  assertEquals(admin.created[0].appMetadata, { must_change_password: true });
});

Deno.test("solo admin: sin rol admin 403 admin_required antes de tocar nada; con rol admin 201", async () => {
  const admin = new FakeAdmin();
  admin.roles[CALLER] = ["sales"];
  const denied = await createCreateUserHandler(makeDeps(admin))(post(valid));
  assertEquals(denied.status, 403);
  assertEquals((await denied.json()).error, "admin_required");
  assertEquals(admin.calls, []);

  admin.roles[CALLER] = ["admin"];
  assertEquals((await createCreateUserHandler(makeDeps(admin))(post(valid))).status, 201);
});

Deno.test("el cuerpo no puede declararse admin", async () => {
  const admin = new FakeAdmin();
  admin.roles[CALLER] = [];
  const res = await createCreateUserHandler(makeDeps(admin))(
    post({ ...valid, roles: ["admin"], caller_is_admin: true, caller_roles: ["admin"] }),
  );
  assertEquals(res.status, 403);
  assertEquals(admin.calls, []);
});

Deno.test("rol inexistente o sucursal inactiva: 422 sin crear nada", async () => {
  const admin = new FakeAdmin();
  const h = createCreateUserHandler(makeDeps(admin));
  assertEquals(
    (await (await h(post({ ...valid, roles: ["ghost"] }))).json()).error,
    "invalid_roles",
  );
  assertEquals(
    (await (await h(post({ ...valid, branch_ids: ["00000000-0000-4000-8000-0000000000ff"] })))
      .json()).error,
    "invalid_branches",
  );
  assertEquals(admin.calls, []);
});

Deno.test("correo repetido: 409", async () => {
  const admin = new FakeAdmin();
  admin.emailTaken = true;
  const res = await createCreateUserHandler(makeDeps(admin))(post(valid));
  assertEquals(res.status, 409);
  assertEquals((await res.json()).error, "email_taken");
});

Deno.test("si falla un paso posterior se borra la cuenta y no se filtra la contraseña", async () => {
  for (const step of ["createProfile", "addUserBranches"] as const) {
    const admin = new FakeAdmin();
    admin.failAt = step;
    const res = await createCreateUserHandler(makeDeps(admin))(post(valid));
    assertEquals(res.status, 500);
    assert(admin.calls.includes("deleteAuthUser:new-user-id"), step);
    assertEquals(JSON.stringify(await res.json()).includes("Temp-Password"), false);
  }
});

Deno.test("si además falla el rollback: 500 rollback_failed con el id para limpieza manual", async () => {
  const admin = new FakeAdmin();
  admin.failAt = "deleteAuthUser";
  // fuerza el fallo previo
  admin.createProfile = () => Promise.reject(new Error("boom"));
  const res = await createCreateUserHandler(makeDeps(admin))(post(valid));
  const body = await res.json();
  assertEquals(res.status, 500);
  assertEquals(body.error, "rollback_failed");
  assertEquals(body.user_id, "new-user-id");
});
