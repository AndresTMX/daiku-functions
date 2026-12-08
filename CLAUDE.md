# daiku-functions

Edge Functions (Deno) de Daiku. Repo hermano de `daiku-db` (migraciones) y `daiku-app` (frontend). Aquí no hay migraciones: el esquema vive en `daiku-db`.

## Stack
- Supabase Edge Functions sobre Deno 2.x (local: 2.9.8 por brew).
- `supabase/config.jsonc` solo para `supabase functions serve` en local.

## Rutas
- `/home/andres/daiku-functions`
- `supabase/functions/<nombre>/index.ts`: solo `Deno.serve(handler)`.
- `supabase/functions/<nombre>/handler.ts`: lógica pura, testeable sin red. `handler.test.ts`: pruebas con `deno test`.
- `supabase/functions/_shared/`: `auth.ts` (JWT y `requirePermission`), `guards.ts` (`requireAdminRole`), `policy.ts`, `password.ts` (temporal aleatoria), `validation.ts`, `http.ts`, `cors.ts`, `ports.ts` (interfaces) y `supabase.ts`/`wiring.ts` (implementación real y dependencias de cada `index.ts`).

## Funciones
| Función | Qué hace | Quién puede |
|---|---|---|
| `createUser` | Crea cuenta + perfil + roles + sucursales con contraseña temporal; si algo falla, borra la cuenta | `users:manage` y rol `admin` |
| `resetUserPassword` | Nueva temporal y marca `must_change_password`; revoca las sesiones del objetivo | `users:manage` y rol `admin` |
| `setUserActive` | Suspende (ban de GoTrue + revoca sesiones) o reactiva | `users:manage` y rol `admin` |
| `changePassword` | El usuario cambia su propia contraseña temporal y baja la bandera | Cualquier JWT válido; **no** usa `check_permission` (la cuenta con la bandera no tiene permisos) |
| `health` | `GET` → `{status:"ok"}` | Pública |

- Las tres de administración exigen `users:manage` **y** el rol `admin` (provisional, hasta que haya jerarquía de roles); no permiten actuar sobre la propia cuenta (reset y suspender).
- La contraseña temporal (20 caracteres, CSPRNG) se devuelve **una sola vez** en la respuesta; no se guarda ni se registra.
- Al cambiar la contraseña por la API de administración, GoTrue cierra **todas** las sesiones de la cuenta, también la actual: el cliente debe volver a iniciar sesión (lo hace `daiku-app`). Además `_revoke_user_sessions` (BD, solo `service_role`) borra las demás sesiones.
- Contraseña nueva: 12 a 72 caracteres con letra y dígito (`validation.ts`; igual que la política de Auth en `daiku-db`).
- `clearPasswordChangeFlag` ya no existe: la reemplazó `changePassword`.

## Comandos
- `deno task fmt` | `lint` | `check` | `test`: cada paso de la CI por separado.
- `deno task ci`: todo lo que corre la CI.
- `supabase functions new <nombre>`: crear una función (luego separar `handler.ts` y escribir prueba).
- `supabase functions serve`: servir en local.

## Flujo y despliegue
1. Rama desde `main`, cambio + prueba.
2. `deno task ci` en local.
3. PR a `main`. Merge solo con CI verde (check `functions`) y 1 aprobación de otra persona.
4. `.github/workflows/deploy.yml` despliega al hacer push a `main`: `supabase functions deploy --use-api --no-verify-jwt` (las funciones validan JWT, permiso y cuenta por su cuenta; el gateway no debe rechazar el preflight CORS). Se omite si no existe la variable `SUPABASE_PROJECT_REF`.
   - Variables de repositorio: `SUPABASE_PROJECT_REF`, `ALLOWED_ORIGIN` (URL del frontend; se fija como secreto de las funciones). Secreto del environment `production`: `SUPABASE_ACCESS_TOKEN`.
   - **Orden de merge: primero `daiku-db`** (las funciones usan sus RPC) y después este repo.

## Reglas
- Secretos solo en variables de entorno de Supabase; nunca en el repo.
- Toda función valida el JWT y, con `check_permission` (vía la sesión del llamante), el permiso **antes** de usar `service_role`. Excepciones explícitas: `health` (pública) y `changePassword` (solo JWT).
- CORS: el origen permitido sale de `ALLOWED_ORIGIN`; sin ella queda `*`, solo aceptable en local.
- Sin push directo a `main` (ruleset en GitHub).

## Gotchas
- `Deno.serve` solo en `index.ts`; si metes lógica ahí no se puede probar.
- Los imports `jsr:`/`npm:` deben llevar versión fija.
- Los errores se registran sin cuerpos ni contraseñas (solo el nombre del error).
