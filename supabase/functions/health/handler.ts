import { corsHeaders } from "../_shared/cors.ts";

/** Lógica pura de la función: sin `Deno.serve`, para poder probarla sin red. */
export function handler(req: Request): Response {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "GET") {
    return Response.json({ error: "method_not_allowed" }, {
      status: 405,
      headers: corsHeaders,
    });
  }
  return Response.json({ status: "ok" }, { headers: corsHeaders });
}
