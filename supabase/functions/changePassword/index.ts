import { defaultDeps } from "../_shared/wiring.ts";
import { createChangePasswordHandler } from "./handler.ts";

Deno.serve(createChangePasswordHandler(defaultDeps()));
