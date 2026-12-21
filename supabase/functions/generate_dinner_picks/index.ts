import { mobile } from "../_shared/mobile.ts";
Deno.serve((req) => mobile(req, "generate_dinner_picks"));
