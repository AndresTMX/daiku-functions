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

Deno.test("readJsonBody: 413 por Content-Length sin leer, y corta un stream sin Content-Length", async () => {
  const declared = new Request("http://x/", {
    method: "POST",
    headers: { "Content-Length": "50000" },
    body: new ReadableStream({ pull() {} }),
    // @ts-ignore: requerido para cuerpos en stream
    duplex: "half",
  });
  const r1 = await readJsonBody(declared);
  assertEquals(!r1.ok && r1.response.status, 413);

  let chunks = 0;
  const stream = new Request("http://x/", {
    method: "POST",
    body: new ReadableStream({
      pull(c) {
        chunks++;
        c.enqueue(new Uint8Array(4_000));
      },
    }),
    // @ts-ignore: requerido para cuerpos en stream
    duplex: "half",
  });
  const r2 = await readJsonBody(stream);
  assertEquals(!r2.ok && r2.response.status, 413);
  assertEquals(chunks < 10, true);
});
