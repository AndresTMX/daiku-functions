import { assert, assertEquals, assertNotEquals, assertThrows } from "jsr:@std/assert@1";
import { generateTempPassword } from "./password.ts";

Deno.test("longitud por defecto >= 16, sin caracteres ambiguos y con las cuatro clases", () => {
  for (let i = 0; i < 200; i++) {
    const p = generateTempPassword();
    assert(p.length >= 16);
    assert(!/[0OIl1]/.test(p), p);
    assert(/[a-z]/.test(p) && /[A-Z]/.test(p) && /[2-9]/.test(p) && /[-_+=]/.test(p), p);
  }
});

Deno.test("dos contraseñas consecutivas difieren", () => {
  assertNotEquals(generateTempPassword(), generateTempPassword());
});

Deno.test("rechaza longitudes menores a 16", () => {
  assertThrows(() => generateTempPassword(15), RangeError);
});

Deno.test("rechazo sin sesgo: ignora bytes fuera del rango uniforme", () => {
  // 255 y 254 se descartan para alfabetos que no dividen 256; luego entra 0.
  const seq = [255, 254, 0];
  let i = 0;
  const bytes = (n: number) => Uint8Array.from({ length: n }, () => seq[i++ % seq.length]);
  assertEquals(generateTempPassword(16, bytes).length, 16);
});
