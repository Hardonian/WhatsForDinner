// Run with Deno 2. No remote connection is accepted.
import { PGlite } from "npm:@electric-sql/pglite@0.6.3";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const db = new PGlite();
const root = read(
  "../migrations/99999999999999_master_consolidated_schema.sql",
);
const legacy = read(
  "../../apps/web/supabase/migrations/006_gap_closure_features.sql",
);
const patch = read("../patches/mobile_owner_access.sql");
const a = crypto.randomUUID(), b = crypto.randomUUID();
const tables = {
  pantry_items: ["ingredient", "'Rice'"],
  mobile_shopping_lists: ["name", "'Tonight'"],
  meal_prefs: ["diet", "'vegan'"],
  telemetry_events: ["event_type", "'opened'"],
  user_preferences: ["custom_preferences", "'mild'"],
};
const ddl = (source, table) =>
  source.match(
    new RegExp("CREATE TABLE IF NOT EXISTS " + table + "[^;]+;", "i"),
  )[0];
await db.exec(`
  create role authenticated;
  create role anon;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql as
    'select current_setting(''app.uid'', true)::uuid';
  grant usage on schema auth to authenticated, anon;
  create table public.users(id uuid primary key);
  insert into auth.users values ('${a}'),('${b}');
  insert into public.users select * from auth.users;
  ${ddl(root, "meal_prefs")}
  ${ddl(root, "telemetry_events")}
  ${ddl(legacy, "user_preferences")}
  ${legacy.match(/CREATE POLICY "Server can read all preferences"[^;]+;/)[0]}
`);
await db.exec(patch);
await db.exec(patch);
await db.exec(
  "create policy legacy_member on pantry_items for all using (true) with check (true)",
);
assert.equal(
  (await db.query(
    "select count(*)::integer as n from pg_policies where policyname='Server can read all preferences'",
  )).rows[0].n,
  0,
);
const login = (id) =>
  db.exec(`reset role; set role authenticated; set app.uid = '${id}'`);
const rows = async (sql) => (await db.query(sql)).rows;
const denied = (sql) => assert.rejects(db.query(sql), { code: "42501" });
for (const [t, [column, value]] of Object.entries(tables)) {
  const insert = (id) =>
    `insert into ${t}(user_id,${column}) values ('${id}',${value})`;
  const own = `where user_id='${a}'`;
  await login(b);
  await denied(insert(a));
  await login(a);
  await db.query(insert(a));
  assert.equal((await rows("select * from " + t)).length, 1);
  assert.equal(
    (await rows(`update ${t} set ${column}='changed' returning *`))[0][column],
    "changed",
  );
  await denied(`update ${t} set user_id='${b}'`);
  assert.equal((await rows(`delete from ${t} returning *`)).length, 1);
  await db.query(insert(a));
  await login(b);
  assert.deepEqual(await rows(`select * from ${t} ${own}`), []);
  assert.deepEqual(
    await rows(`update ${t} set ${column}='foreign' ${own} returning *`),
    [],
  );
  assert.deepEqual(await rows(`delete from ${t} ${own} returning *`), []);
  await db.query(insert(b));
  await db.exec("reset role; set role anon");
  await denied("select * from " + t);
}
await db.exec("reset role");
const before = {};
for (const t of Object.keys(tables)) {
  assert.equal((await rows("select * from " + t)).length, 2);
  before[t] = await rows(`select * from ${t} where user_id='${b}'`);
}
await db.query("delete from auth.users where id=$1", [a]);
for (const t of Object.keys(tables)) {
  assert.deepEqual(await rows("select * from " + t), before[t]);
  console.log(t, "PASS");
}
await login(a);
for (const [t, [column, value]] of Object.entries(tables)) {
  await assert.rejects(
    db.query(`insert into ${t}(${column}) values (${value})`),
    { code: "23503" },
  );
}
await db.close();
