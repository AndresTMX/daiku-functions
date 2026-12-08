import { defaultDeps } from "../_shared/wiring.ts";
import { createResetUserPasswordHandler } from "./handler.ts";

Deno.serve(createResetUserPasswordHandler(defaultDeps()));
