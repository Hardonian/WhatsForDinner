import { mobile } from "../functions/_shared/mobile.ts";

Deno.serve({ hostname: "127.0.0.1", port: 54331 }, (req) => {
  const [, , , route] = new URL(req.url).pathname.split("/");
  return mobile(req, route);
});
