// Cabeceras CORS compartidas. `ALLOWED_ORIGIN` (secreto de la función) fija el único origen permitido en producción;
// sin ella queda "*", válido solo para desarrollo local. Si el runtime no da acceso a las variables (pruebas), también "*".
function allowedOrigin(): string {
  try {
    return Deno.env.get("ALLOWED_ORIGIN") || "*";
  } catch {
    return "*";
  }
}

export const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin(),
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Vary": "Origin",
};
