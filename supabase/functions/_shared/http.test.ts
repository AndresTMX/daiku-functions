import { assertEquals } from "jsr:@std/assert@1";
import { errorResponse, readJsonBody } from "./http.ts";

Deno.test("errorResponse incluye CORS, no-store y clave estable", async () => {
  const r = errorResponse(403, "forbidden", "No");
  assertEquals(r.status, 403);
  assertEquals(r.headers.get("Cache-Control"), "no-store");
  assertEquals(r.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await r.json(), { error: "forbidden", message: "No" });
});

Deno.test("readJsonBody: JSON válido, inválido y demasiado grande", async () => {
  const mk = (b: string) => new Request("http://x/", { method: "POST", body: b });
  assertEquals(await readJsonBody(mk('{"a":1}')), { ok: true, value: { a: 1 } });
  const bad = await readJsonBody(mk("{"));
  assertEquals(!bad.ok && bad.response.status, 400);
  const big = await readJsonBody(mk(JSON.stringify({ a: "x".repeat(11_000) })));
  assertEquals(!big.ok && big.response.status, 413);
});
