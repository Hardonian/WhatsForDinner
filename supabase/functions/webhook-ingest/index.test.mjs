import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

test('webhook writes require a configured secret and a POST request', async () => {
  const source = await readFile(new URL('./index.ts', import.meta.url), 'utf8');
  const writes = [];
  let handler;
  let configuredSecret;
  globalThis.__webhookTest = {
    serve: (fn) => { handler = fn; },
    createClient: () => ({ from: () => ({ insert: (row) => ({
      select: () => ({ single: async () => { writes.push(row); return { data: { id: '1' }, error: null }; } }),
    }) }) }),
    timingSafeEqual,
  };
  globalThis.Deno = { env: { get: (name) => name === 'WEBHOOK_INGEST_SECRET' ? configuredSecret : 'test-value' } };
  try {
    const executable = source.replace(/^import .*;\r?\n/gm, '')
      .replace('serve(async (req)', 'globalThis.__webhookTest.serve(async (req)')
      .replace('createClient(supabaseUrl, supabaseServiceKey)', 'globalThis.__webhookTest.createClient(supabaseUrl, supabaseServiceKey)')
      .replace('!timingSafeEqual(', '!globalThis.__webhookTest.timingSafeEqual(');
    const javascript = ts.transpileModule(executable, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);
    const send = (method, secret) => handler(new Request('https://example.test', {
      method,
      headers: secret ? { 'x-webhook-secret': secret } : {},
      ...(method === 'POST' ? { body: JSON.stringify({ test: true }) } : {}),
    }));
    assert.equal((await send('POST', null)).status, 503);
    configuredSecret = 'test-secret';
    assert.equal((await send('GET', 'test-secret')).status, 405);
    assert.equal((await send('POST', null)).status, 401);
    assert.equal((await send('POST', 'bad-secret!')).status, 401);
    assert.equal(writes.length, 0);
    assert.equal((await send('POST', 'test-secret')).status, 200);
    assert.equal(writes.length, 1);
  } finally {
    delete globalThis.__webhookTest;
    delete globalThis.Deno;
  }
});
