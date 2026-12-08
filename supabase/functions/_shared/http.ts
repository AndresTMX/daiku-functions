import { corsHeaders } from "./cors.ts";

const MAX_BODY_BYTES = 10_000;

/** Respuesta JSON con CORS. `no-store` evita que un proxy o el navegador cachee secretos. */
export function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { ...corsHeaders, "Cache-Control": "no-store" },
  });
}

/** Error uniforme: `error` es una clave estable para el cliente, `message` va en español para el usuario. */
export function errorResponse(
  status: number,
  error: string,
  message: string,
  extra: Record<string, unknown> = {},
): Response {
  return json({ error, message, ...extra }, status);
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: corsHeaders });
}

export const methodNotAllowed = () =>
  errorResponse(405, "method_not_allowed", "Método no permitido.");

export type BodyResult = { ok: true; value: unknown } | { ok: false; response: Response };

/** Lee un cuerpo JSON con tope: rechaza por Content-Length y corta el stream al superar el máximo. */
export async function readJsonBody(req: Request): Promise<BodyResult> {
  const tooLarge = (): BodyResult => ({
    ok: false,
    response: errorResponse(413, "body_too_large", "El cuerpo es demasiado grande."),
  });
  const declared = Number(req.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return tooLarge();

  const chunks: Uint8Array[] = [];
  let total = 0;
  if (req.body) {
    const reader = req.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BODY_BYTES) {
          await reader.cancel();
          return tooLarge();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return {
      ok: false,
      response: errorResponse(400, "invalid_json", "El cuerpo no es JSON válido."),
    };
  }
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
