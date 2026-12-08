import { assertEquals } from "jsr:@std/assert@1";
import {
  normalizeEmail,
  normalizeName,
  normalizeRoles,
  normalizeUuidList,
  validateCreateUser,
  validateNewPassword,
} from "./validation.ts";

const U = "00000000-0000-4000-8000-0000000000b1";

Deno.test("normalizeEmail baja a minúsculas, recorta y valida forma", () => {
  assertEquals(normalizeEmail("  Ana.Lopez@Example.COM "), "ana.lopez@example.com");
  for (
    const bad of ["", "a", "a@b", "a@@b.com", "a b@c.com", "@c.com", "a@.com", 5, null, "a\n@b.com"]
  ) {
    assertEquals(normalizeEmail(bad), null, String(bad));
  }
  assertEquals(normalizeEmail("a".repeat(250) + "@b.co"), null);
});

Deno.test("normalizeName colapsa espacios y rechaza caracteres de control", () => {
  assertEquals(normalizeName("  Ana   María "), "Ana María");
  assertEquals(normalizeName("Ana\u0000"), null);
  assertEquals(normalizeName("Ana‮evil"), null); // override bidi
  assertEquals(normalizeName("A​na"), null); // ancho cero
  assertEquals(normalizeName("   "), null);
  assertEquals(normalizeName("x".repeat(81)), null);
  assertEquals(normalizeName(42), null);
});

Deno.test("normalizeRoles exige 1..10 nombres válidos y deduplica", () => {
  assertEquals(normalizeRoles(["admin", "admin", "sales"]), ["admin", "sales"]);
  assertEquals(normalizeRoles([]), null);
  assertEquals(normalizeRoles(["Admin"]), null);
  assertEquals(normalizeRoles("admin"), null);
  assertEquals(normalizeRoles([1]), null);
  assertEquals(normalizeRoles(Array.from({ length: 11 }, (_, i) => `r${i}`)), null);
});

Deno.test("normalizeUuidList acepta vacío, valida y baja a minúsculas", () => {
  assertEquals(normalizeUuidList([]), []);
  assertEquals(normalizeUuidList([U.toUpperCase(), U]), [U]);
  assertEquals(normalizeUuidList(["no-uuid"]), null);
});

Deno.test("validateCreateUser devuelve valor saneado o errores por campo", () => {
  const ok = validateCreateUser({
    email: " A@B.com ",
    first_name: " Ana ",
    last_name: "Pérez",
    roles: ["sales"],
    branch_ids: [U],
    extra: "se ignora",
  });
  assertEquals(ok, {
    ok: true,
    value: {
      email: "a@b.com",
      first_name: "Ana",
      last_name: "Pérez",
      roles: ["sales"],
      branch_ids: [U],
    },
  });
  const bad = validateCreateUser({ email: "x" });
  assertEquals(bad.ok, false);
  if (!bad.ok) {
    assertEquals(Object.keys(bad.fields).sort(), [
      "branch_ids",
      "email",
      "first_name",
      "last_name",
      "roles",
    ]);
  }
  assertEquals(validateCreateUser(null).ok, false);
});

Deno.test("validateNewPassword: 12-72, letra y dígito ASCII", () => {
  assertEquals(validateNewPassword("abcdefghij1k"), "abcdefghij1k");
  assertEquals(validateNewPassword("abcdefghijk"), null); // sin dígito
  assertEquals(validateNewPassword("123456789012"), null); // sin letra
  assertEquals(validateNewPassword("abc1"), null); // corta
  assertEquals(validateNewPassword("ñññññññññññ1234"), null); // letras no ASCII
  assertEquals(validateNewPassword("a1" + "b".repeat(70)) !== null, true); // 72
  assertEquals(validateNewPassword("a1" + "b".repeat(71)), null); // 73
  assertEquals(validateNewPassword("a1ñ" + "b".repeat(69)), null); // 72 caracteres pero 73 bytes
  assertEquals(validateNewPassword(123456789012), null);
});
