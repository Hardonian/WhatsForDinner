import { mobile } from "../_shared/mobile.ts";
Deno.serve((req) => mobile(req, "shopping-lists"));
