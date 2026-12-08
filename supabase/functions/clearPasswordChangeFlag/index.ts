import { defaultDeps } from "../_shared/wiring.ts";
import { createClearPasswordChangeFlagHandler } from "./handler.ts";

Deno.serve(createClearPasswordChangeFlagHandler(defaultDeps()));
