// Contraseñas temporales. Alfabeto sin caracteres ambiguos (0/O, 1/l/I) para dictarlas o copiarlas sin errores.
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const SYMBOLS = "-_+=";
const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

export const TEMP_PASSWORD_LENGTH = 20;

export type RandomBytes = (n: number) => Uint8Array;

const csprng: RandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Entero uniforme en [0, max) por rechazo (sin sesgo de módulo). */
function randomIndex(max: number, bytes: RandomBytes): number {
  const limit = 256 - (256 % max);
  for (;;) {
    for (const b of bytes(16)) if (b < limit) return b % max;
  }
}

export function generateTempPassword(
  length = TEMP_PASSWORD_LENGTH,
  bytes: RandomBytes = csprng,
): string {
  if (length < 16) {
    throw new RangeError("La contraseña temporal debe tener al menos 16 caracteres.");
  }
  const pick = (set: string) => set[randomIndex(set.length, bytes)];
  // Una de cada clase garantizada; el resto, del alfabeto completo; luego Fisher-Yates.
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < length) chars.push(pick(ALL));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, bytes);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
