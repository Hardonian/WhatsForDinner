import assert from "node:assert/strict";
import {
  createMobileClient,
  MobileError,
} from "../../docs/mobile_mvp/client.ts";
import { mobile } from "../functions/_shared/mobile.ts";

Deno.test("offline review, filters, CRUD, conflicts, export and deletion", async () => {
  const client = createMobileClient({ offline: true });
  const scanned = await client.scan({ imageType: "receipt", imageBase64: "" });
  const [row] = await client.confirmScan(scanned.detectedItems);
  await client.edit(row.id, { ingredient: "rice", quantity: 2 });
  assert.equal((await client.pantry())[0].quantity, 2);
  const profile = {
    cuisines: ["mexican"],
    diet: "vegan",
    allergies: ["milk"],
    cook_time_minutes: 30,
  };
  await client.saveTaste(profile);
  const result = await client.picks({});
  assert.equal(result.status, "ok");
  assert.equal(new Set(result.picks.map((p) => p.id)).size, 3);
  assert.deepEqual(result.picks[0].matched_ingredients, ["rice"]);
  assert.equal(
    (await client.picks({ cook_time_minutes: 5 })).status,
    "insufficient_matches",
  );
  await client.saveTaste({ ...profile, allergies: ["soy"] });
  assert.equal(
    (await client.picks({})).picks.some((p) => p.id === "tofu"),
    false,
  );
  await client.saveTaste({ ...profile, allergies: ["unknown"] });
  assert.equal((await client.picks({})).status, "insufficient_matches");
  const list = await client.createList({
    items: result.picks[0].missing_items,
  });
  assert.match(await client.exportList(list.id), /black beans/);
  const updated = await client.updateList(list.id, {
    items: [],
    updated_at: list.updated_at,
  });
  await assert.rejects(
    client.deleteList(list.id, list.updated_at),
    (e) => e instanceof MobileError && e.status === 409,
  );
  await client.deleteList(list.id, updated.updated_at);
  await client.remove(row.id);
  await client.clearTaste();
  assert.deepEqual(await client.taste(), []);
  assert.deepEqual(await client.lists(), []);
  assert.deepEqual(await client.pantry(), []);
  await client.deleteAccount();
  await assert.rejects(client.pantry(), MobileError);
});

Deno.test("verified caller, real handlers with isolated HTTP doubles", async () => {
  const original = globalThis.fetch;
  const uid = crypto.randomUUID();
  const session = crypto.randomUUID();
  const url = "https://example.invalid";
  const id = crypto.randomUUID();
  const list = {
    id,
    name: null,
    items: [],
    updated_at: new Date().toISOString(),
  };
  const cfg = {
    SUPABASE_URL: url,
    SUPABASE_ANON_KEY: crypto.randomUUID(),
    OPENAI_API_KEY: crypto.randomUUID(),
  };
  const prior = Object.entries(cfg).map(([k]) => [k, Deno.env.get(k)] as const);
  try {
    for (const [k, v] of Object.entries(cfg)) Deno.env.set(k, v);
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init);
      const u = new URL(req.url);
      if (u.pathname.startsWith("/functions/v1/")) {
        return mobile(req, u.pathname.split("/")[3]);
      }
      if (u.hostname === "api.openai.com") {
        return Response.json({
          choices: [{
            message: {
              content: JSON.stringify({
                detectedItems: [{
                  name: "rice",
                  quantity: 1,
                  unit: "bag",
                  category: "grain",
                  confidence: 0.8,
                  estimatedExpiryDate: "",
                }],
              }),
            },
          }],
        });
      }
      assert.equal(req.headers.get("Authorization"), "Bearer " + session);
      if (u.pathname === "/auth/v1/user") return Response.json({ id: uid });
      if (u.pathname.endsWith("/pantry_items")) {
        return Response.json([{
          ingredient: "rice",
          quantity: 1,
          id: 1,
          user_id: uid,
        }]);
      }
      if (u.pathname.endsWith("/meal_prefs")) {
        return Response.json([{
          user_id: uid,
          allergies: [],
          diet: "vegan",
          cuisines: [],
          cook_time_minutes: 30,
          updated_at: null,
        }]);
      }
      assert.equal(u.pathname, "/rest/v1/mobile_shopping_lists");
      if (req.method === "POST") assert.equal((await req.json()).user_id, uid);
      else assert.equal(u.searchParams.get("user_id"), "eq." + uid);
      if (req.method === "PATCH") {
        assert.equal(u.searchParams.get("updated_at"), "eq." + list.updated_at);
      }
      return Response.json([list]);
    };
    const live = createMobileClient({
      offline: false,
      url,
      publishableKey: cfg.SUPABASE_ANON_KEY,
      accessToken: () => Promise.resolve(session),
    });
    assert.equal(
      (await mobile(new Request(url + "/shopping-lists"), "shopping-lists"))
        .status,
      401,
    );
    assert.deepEqual(await live.createList({ items: [] }), list);
    assert.deepEqual(
      await live.updateList(id, { items: [], updated_at: list.updated_at }),
      list,
    );
    assert.equal((await live.picks({})).picks.length, 3);
    const scan = await live.scan({
      imageType: "fridge_photo",
      imageBase64: "iVBORw0KGgo=",
    });
    assert.equal(scan.detectedItems[0].name, "rice");
    assert.equal(
      (await live.confirmScan(scan.detectedItems))[0].ingredient,
      "rice",
    );
  } finally {
    globalThis.fetch = original;
    for (const [k, v] of prior) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
});

Deno.test("account deletion binds a recent login to the verified caller", async () => {
  const original = globalThis.fetch;
  const uid = crypto.randomUUID();
  const url = "https://example.invalid";
  const keys = [
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ];
  const prior = keys.map((k) => Deno.env.get(k));
  let deletes = 0;
  try {
    keys.forEach((k, i) =>
      Deno.env.set(k, i === 0 ? url : crypto.randomUUID())
    );
    globalThis.fetch = (input, init) => {
      const req = new Request(input, init);
      const path = new URL(req.url).pathname;
      if (path === "/auth/v1/user") {
        return Promise.resolve(Response.json({ id: uid }));
      }
      assert.equal(path, "/auth/v1/admin/users/" + uid);
      assert.equal(req.method, "DELETE");
      deletes++;
      return Promise.resolve(Response.json({}));
    };
    const attempt = async (sub: string, age: number) => {
      const payload = btoa(
        JSON.stringify({
          sub,
          amr: [{
            method: "otp",
            timestamp: Math.floor(Date.now() / 1000) - age,
          }],
        }),
      );
      const req = new Request(url + "/delete-account", {
        method: "POST",
        headers: { Authorization: "Bearer test." + payload + ".fixture" },
        body: JSON.stringify({ user_id: crypto.randomUUID() }),
      });
      return (await mobile(req, "delete-account")).status;
    };
    assert.equal(await attempt(uid, 600), 403);
    assert.equal(await attempt(crypto.randomUUID(), 1), 403);
    assert.equal(deletes, 0);
    assert.equal(await attempt(uid, 1), 204);
    assert.equal(deletes, 1);
  } finally {
    globalThis.fetch = original;
    keys.forEach((k, i) => {
      const value = prior[i];
      if (value === undefined) Deno.env.delete(k);
      else Deno.env.set(k, value);
    });
  }
});

Deno.test("browser preflight allows only a configured origin", async () => {
  const origin = "https://app.example.invalid";
  const before = Deno.env.get("MOBILE_ALLOWED_ORIGINS");
  try {
    Deno.env.set("MOBILE_ALLOWED_ORIGINS", origin);
    for (
      const [candidate, status] of [[origin, 204], [
        "https://other.example.invalid",
        403,
      ]] as const
    ) {
      const response = await mobile(
        new Request("https://example.invalid/scan-pantry", {
          method: "OPTIONS",
          headers: { origin: candidate },
        }),
        "scan-pantry",
      );
      assert.equal(response.status, status);
      assert.equal(
        response.headers.get("Access-Control-Allow-Origin"),
        status === 204 ? origin : null,
      );
    }
  } finally {
    if (before === undefined) Deno.env.delete("MOBILE_ALLOWED_ORIGINS");
    else Deno.env.set("MOBILE_ALLOWED_ORIGINS", before);
  }
});
