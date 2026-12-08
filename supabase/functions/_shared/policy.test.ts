import { assertEquals } from "jsr:@std/assert@1";
import { canActOnTarget, canAssignRoles, evaluatePasswordChange, isSelf } from "./policy.ts";

Deno.test("solo un admin asigna el rol admin", () => {
  assertEquals(canAssignRoles(false, ["admin"]), false);
  assertEquals(canAssignRoles(false, ["sales", "admin"]), false);
  assertEquals(canAssignRoles(false, ["sales"]), true);
  assertEquals(canAssignRoles(true, ["admin"]), true);
});

Deno.test("solo un admin actúa sobre un admin", () => {
  assertEquals(canActOnTarget(false, true), false);
  assertEquals(canActOnTarget(false, false), true);
  assertEquals(canActOnTarget(true, true), true);
});

Deno.test("isSelf", () => {
  assertEquals(isSelf("a", "a"), true);
  assertEquals(isSelf("a", "b"), false);
});

Deno.test("evaluatePasswordChange", () => {
  const reset = "2026-12-07T10:00:00.000Z";
  const meta = { must_change_password: true, password_reset_at: reset };
  assertEquals(evaluatePasswordChange({}, "2026-12-07T11:00:00Z"), "not_flagged");
  assertEquals(evaluatePasswordChange({ must_change_password: false }, undefined), "not_flagged");
  assertEquals(evaluatePasswordChange(meta, "2026-12-07T10:00:00.500Z"), "change_not_detected"); // dentro del margen
  assertEquals(evaluatePasswordChange(meta, "2026-12-07T10:05:00Z"), "ok");
  assertEquals(
    evaluatePasswordChange({ must_change_password: true }, "2026-12-07T10:05:00Z"),
    "change_not_detected",
  );
  assertEquals(evaluatePasswordChange(meta, undefined), "change_not_detected");
});
