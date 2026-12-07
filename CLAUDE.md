# daiku-functions

Edge Functions (Deno) de Daiku. Repo hermano de `daiku-db` (migraciones) y `daiku-app` (frontend). Aquí no hay migraciones: el esquema vive en `daiku-db`.

## Stack
- Supabase Edge Functions sobre Deno 2.x (local: 2.9.8 por brew).
- `supabase/config.jsonc` solo para `supabase functions serve` en local.

## Rutas
- `/home/andres/daiku-functions`
- `supabase/functions/<nombre>/index.ts`: solo `Deno.serve(handler)`.
- `supabase/functions/<nombre>/handler.ts`: lógica pura, testeable sin red.
- `supabase/functions/<nombre>/handler.test.ts`: pruebas con `deno test`.
- `supabase/functions/_shared/`: código compartido (CORS, clientes, validación).

## Comandos
- `deno task fmt` | `lint` | `check` | `test`: cada paso de la CI por separado.
- `deno task ci`: todo lo que corre la CI.
- `supabase functions new <nombre>`: crear una función (luego separar `handler.ts` y escribir prueba).
- `supabase functions serve`: servir en local.

## Flujo
1. Rama desde `main`, cambio + prueba.
2. `deno task ci` en local.
3. PR a `main`. Merge solo con CI verde (check `functions`) y 1 aprobación de otra persona.
4. Despliegue: aún no definido (pendiente de decidir; nada va a la nube sin autorización).

## Reglas
- Secretos solo en variables de entorno de Supabase; nunca en el repo.
- Toda función valida el JWT y los permisos antes de actuar, salvo las públicas explícitas (`health`).
- Sin push directo a `main` (ruleset en GitHub).

## Gotchas
- `Deno.serve` solo en `index.ts`; si metes lógica ahí no se puede probar.
- Los imports `jsr:`/`npm:` deben llevar versión fija.
