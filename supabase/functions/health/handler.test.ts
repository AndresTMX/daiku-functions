import { assertEquals } from "jsr:@std/assert@1";
import { handler } from "./handler.ts";

Deno.test("GET responde 200 con status ok", async () => {
  const res = handler(new Request("http://localhost/health"));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { status: "ok" });
});

Deno.test("OPTIONS responde 204 con CORS", () => {
  const res = handler(new Request("http://localhost/health", { method: "OPTIONS" }));
  assertEquals(res.status, 204);
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
});

Deno.test("POST responde 405", async () => {
  const res = handler(new Request("http://localhost/health", { method: "POST" }));
  assertEquals(res.status, 405);
  assertEquals(await res.json(), { error: "method_not_allowed" });
});
