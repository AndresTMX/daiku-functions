import { assertEquals } from "jsr:@std/assert@1";
import {
  type AuthGateway,
  bearerToken,
  requirePermission,
  requireUser,
  sessionIdFromJwt,
} from "./auth.ts";
import { fakeJwt } from "./testing.ts";

const req = (auth?: string) =>
  new Request("http://localhost/fn", {
    method: "POST",
    headers: auth ? { Authorization: auth } : {},
  });

function gateway(over: Partial<AuthGateway> = {}): AuthGateway & { checked: string[] } {
  const checked: string[] = [];
  return {
    checked,
    getUser: () => Promise.resolve({ id: "u1" }),
    checkPermission: (_j, m, a) => {
      checked.push(`${m}:${a}`);
      return Promise.resolve(true);
    },
    ...over,
  };
}

Deno.test("bearerToken extrae el token o null", () => {
  assertEquals(bearerToken(req("Bearer abc.def.ghi")), "abc.def.ghi");
  assertEquals(bearerToken(req("bearer abc")), "abc");
  assertEquals(bearerToken(req("Basic abc")), null);
  assertEquals(bearerToken(req()), null);
  assertEquals(bearerToken(req("Bearer a b")), null);
});

Deno.test("sin Authorization: 401 y no consulta nada", async () => {
  const g = gateway();
  const r = await requirePermission(req(), "users", "manage", g);
  assertEquals(!r.ok && r.response.status, 401);
  assertEquals(g.checked, []);
});

Deno.test("JWT que GoTrue rechaza (o llave pública): 401", async () => {
  const g = gateway({ getUser: () => Promise.resolve(null) });
  const r = await requirePermission(req("Bearer anonkey"), "users", "manage", g);
  assertEquals(!r.ok && r.response.status, 401);
  assertEquals(g.checked, []);
});

Deno.test("usuario válido sin permiso: 403 con error forbidden", async () => {
  const g = gateway({ checkPermission: () => Promise.resolve(false) });
  const r = await requirePermission(req("Bearer t"), "users", "manage", g);
  assertEquals(!r.ok && r.response.status, 403);
  assertEquals(!r.ok && (await r.response.json()).error, "forbidden");
});

Deno.test("usuario con permiso: ok y llama check_permission con módulo y acción", async () => {
  const g = gateway();
  const r = await requirePermission(req("Bearer t"), "users", "manage", g);
  assertEquals(r, { ok: true, caller: { id: "u1" } });
  assertEquals(g.checked, ["users:manage"]);
});

Deno.test("fallo del gateway: 500 sin filtrar detalles", async () => {
  const g = gateway({ checkPermission: () => Promise.reject(new Error("secreto interno")) });
  const r = await requirePermission(req("Bearer t"), "users", "manage", g);
  assertEquals(!r.ok && r.response.status, 500);
  assertEquals(JSON.stringify(!r.ok && (await r.response.json())).includes("secreto"), false);
});

Deno.test("requireUser: 401 sin token y ok con token válido", async () => {
  const noTok = await requireUser(req(), gateway());
  assertEquals(!noTok.ok && noTok.response.status, 401);
  assertEquals((await requireUser(req("Bearer t"), gateway())).ok, true);
});

Deno.test("sessionIdFromJwt: lee session_id; null si falta, no es UUID o el JWT está mal formado", () => {
  const sid = "00000000-0000-4000-8000-0000000000E1";
  assertEquals(sessionIdFromJwt(fakeJwt({ session_id: sid })), sid.toLowerCase());
  assertEquals(sessionIdFromJwt(fakeJwt({})), null);
  assertEquals(sessionIdFromJwt(fakeJwt({ session_id: "no-uuid" })), null);
  assertEquals(sessionIdFromJwt(fakeJwt({ session_id: 5 })), null);
  assertEquals(sessionIdFromJwt("basura"), null);
  assertEquals(sessionIdFromJwt("a.%%%.c"), null);
});
