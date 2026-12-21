import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";

// Requires the named, disposable Supabase CLI project. Keep CLI credentials in memory.
const workdir = process.argv[2];
const cli = "node_modules/.bin/supabase";
const local = JSON.parse(
  execFileSync(cli, ["--workdir", workdir, "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
);
const url = new URL(local.API_URL);
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
const functions = new URL("http://127.0.0.1:54331/functions/v1/");
const router = spawn(process.env.MOBILE_DENO || "deno", [
  "run",
  "--no-config",
  "--node-modules-dir=none",
  "--allow-env",
  "--allow-net=127.0.0.1:54331,localhost:54321,127.0.0.1:54321",
  "supabase/tests/mobile-local-router.ts",
], {
  stdio: "ignore",
  env: {
    ...process.env,
    SUPABASE_URL: url.origin,
    SUPABASE_ANON_KEY: local.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: local.SERVICE_ROLE_KEY,
  },
});
router.on("error", () => {});
process.on("exit", () => router.kill());
assert.ok(["127.0.0.1", "localhost"].includes(functions.hostname));
const dbContainer = "supabase_db_wfd-local-release";
const api = async (route, method = "GET", body, token = local.ANON_KEY) => {
  return fetch(new URL(route, url), {
    method,
    headers: {
      apikey: local.ANON_KEY,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(body),
  });
};
const provision = async () => {
  const email = crypto.randomUUID() + "@example.invalid";
  const response = await api("/auth/v1/signup", "POST", {
    email,
    password: crypto.randomUUID(),
  });
  assert.equal(response.ok, true, "local signup");
  const { user, access_token: token } = await response.json();
  assert.match(user.id, /^[\da-f-]{36}$/);
  execFileSync("docker", [
    "exec",
    "-i",
    dbContainer,
    "psql",
    "-U",
    "postgres",
    "-v",
    "ON_ERROR_STOP=1",
  ], {
    input:
      `insert into public.users(id,email) values ('${user.id}','${email}');`,
    stdio: ["pipe", "ignore", "ignore"],
  });
  return { id: user.id, token };
};
const invoke = (route, actor, method = "POST", body) =>
  fetch(new URL(route, functions), {
    method,
    headers: {
      apikey: local.ANON_KEY,
      Authorization: "Bearer " + actor.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
const actors = [];
try {
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(functions).catch(() => null);
    if (response) break;
    if (attempt === 29) throw new Error("Local Deno router did not start");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const a = await provision();
  actors.push(a);
  const b = await provision();
  actors.push(b);
  for (const actor of [a, b]) {
    for (
      const [table, row] of Object.entries({
        pantry_items: { ingredient: "rice" },
        meal_prefs: { diet: "vegan", allergies: [] },
        telemetry_events: { event_type: "release_test" },
      })
    ) {
      const res = await api("/rest/v1/" + table, "POST", row, actor.token);
      assert.equal(res.status, 201, "create " + table);
    }
    assert.equal(
      (await invoke("shopping-lists", actor, "POST", { items: [] })).status,
      201,
    );
  }
  const picks = await invoke("generate_dinner_picks", a, "POST", {});
  assert.equal(picks.status, 200);
  assert.equal((await picks.json()).picks.length, 3);
  const listResponse = await invoke("shopping-lists", a, "GET");
  assert.equal(listResponse.status, 200);
  const [list] = await listResponse.json();
  const endpoint = "shopping-lists/" + list.id;
  assert.equal((await invoke(endpoint, b, "GET")).status, 404);
  assert.equal(
    (await invoke(endpoint, a, "PATCH", {
      items: [],
      updated_at: list.updated_at,
    })).status,
    200,
  );
  assert.equal(
    (await invoke(endpoint, a, "DELETE", { updated_at: list.updated_at }))
      .status,
    409,
  );
  const rejectedScan = await invoke("scan-pantry", a, "POST", {
    imageBase64: "invalid",
    imageType: "receipt",
  });
  assert.equal(rejectedScan.status, 422);
  assert.equal((await invoke("delete-account", a)).status, 204);
  const disabled = await api("/auth/v1/user", "GET", undefined, a.token);
  assert.equal(disabled.ok, false);
  for (
    const table of [
      "pantry_items",
      "meal_prefs",
      "telemetry_events",
      "mobile_shopping_lists",
    ]
  ) {
    const own = await api("/rest/v1/" + table, "GET", undefined, b.token);
    assert.equal(own.ok, true);
    assert.equal((await own.json()).length, 1);
    const removed = execFileSync("docker", [
      "exec",
      "-i",
      dbContainer,
      "psql",
      "-U",
      "postgres",
      "-At",
      "-v",
      "ON_ERROR_STOP=1",
    ], {
      input: `select count(*) from public.${table} where user_id = '${a.id}';`,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    });
    assert.equal(removed.trim(), "0");
  }
  console.log(
    "Local Auth, PostgREST, dinner picks, shopping conflicts, scan validation and account deletion PASS",
  );
} finally {
  for (const actor of actors) {
    await fetch(url.origin + "/auth/v1/admin/users/" + actor.id, {
      method: "DELETE",
      headers: {
        apikey: local.SERVICE_ROLE_KEY,
        Authorization: "Bearer " + local.SERVICE_ROLE_KEY,
      },
    });
  }
  router.kill();
}
