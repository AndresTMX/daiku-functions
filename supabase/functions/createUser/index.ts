import { defaultDeps } from "../_shared/wiring.ts";
import { createCreateUserHandler } from "./handler.ts";

Deno.serve(createCreateUserHandler(defaultDeps()));
