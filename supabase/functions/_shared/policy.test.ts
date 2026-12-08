import { assertEquals } from "jsr:@std/assert@1";
import { canManageUsers, isSelf } from "./policy.ts";

Deno.test("solo un admin administra usuarios", () => {
  assertEquals(canManageUsers(true), true);
  assertEquals(canManageUsers(false), false);
});

Deno.test("isSelf", () => {
  assertEquals(isSelf("a", "a"), true);
  assertEquals(isSelf("a", "b"), false);
});
