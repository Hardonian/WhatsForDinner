import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

test('event ingestion binds writes to the verified session', async () => {
  const source = await readFile(new URL('./index.ts', import.meta.url), 'utf8');
  const writes = [];
  let handler;
  globalThis.__ingestTest = {
    serve: (fn) => { handler = fn; },
    createClient: () => ({
      auth: { getUser: async (token) => token === 'valid'
        ? { data: { user: { id: 'user-a' } }, error: null }
        : { data: { user: null }, error: new Error('invalid') } },
      from: () => ({ insert: async (row) => { writes.push(row); return { error: null }; } }),
    }),
  };
  globalThis.Deno = { env: { get: () => 'test-value' } };
  try {
    const executable = source.replace(/^import .*;\r?\n/gm, '')
      .replace('serve(async (req)', 'globalThis.__ingestTest.serve(async (req)')
      .replace('const supabase = createClient(', 'const supabase = globalThis.__ingestTest.createClient(');
    const javascript = ts.transpileModule(executable, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);
    const send = (token, body) => handler(new Request('https://example.test', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    }));
    assert.equal((await send(null, { type: 'view' })).status, 401);
    assert.equal((await send('invalid', { type: 'view' })).status, 401);
    assert.equal((await send('valid', { user_id: 'user-b', type: 'view' })).status, 403);
    assert.equal(writes.length, 0);
    assert.equal((await send('valid', { user_id: 'user-a', type: 'view' })).status, 200);
    assert.equal((await send('valid', { type: 'view' })).status, 200);
    assert.deepEqual(writes.map((row) => row.user_id), ['user-a', 'user-a']);
  } finally {
    delete globalThis.__ingestTest;
    delete globalThis.Deno;
  }
});
