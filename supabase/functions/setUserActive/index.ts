import { defaultDeps } from "../_shared/wiring.ts";
import { createSetUserActiveHandler } from "./handler.ts";

Deno.serve(createSetUserActiveHandler(defaultDeps()));
