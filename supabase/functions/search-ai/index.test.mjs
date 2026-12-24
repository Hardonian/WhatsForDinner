import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

test('search-ai enforces auth, bounds, PostgREST .or() sanitization, and redacts 500 errors', async () => {
  const source = await readFile(new URL('./index.ts', import.meta.url), 'utf8');
  const orFilters = [];
  let handler;
  let embeddingCalls = 0;

  globalThis.__searchTest = {
    serve: (fn) => { handler = fn; },
    createComponentLogger: () => ({ error: () => {}, info: () => {}, warn: () => {} }),
    createClient: () => ({
      auth: {
        getUser: async (token) =>
          token === 'valid-jwt'
            ? { data: { user: { id: 'user-1' } }, error: null }
            : { data: { user: null }, error: new Error('invalid token') },
      },
      from: () => ({
        select: () => ({
          order: () => ({
            limit: () => ({
              eq: () => Promise.resolve({ data: [], error: null }),
              then: (res) => res({ data: [], error: null }),
            }),
          }),
          or: (expr) => {
            orFilters.push(expr);
            return {
              limit: () => ({
                eq: () => Promise.resolve({ data: [], error: null }),
                then: (res) => res({ data: [], error: null }),
              }),
            };
          },
        }),
      }),
    }),
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    embeddingCalls++;
    return new Response(
      JSON.stringify({ data: [{ embedding: [0.1, 0.2] }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
  globalThis.Deno = { env: { get: () => 'test-secret' } };

  try {
    const executable = source
      .replace(/^import .*;\r?\n/gm, '')
      .replace('createComponentLogger(', 'globalThis.__searchTest.createComponentLogger(')
      .replace('serve(async (req)', 'globalThis.__searchTest.serve(async (req)')
      .replace('createClient(', 'globalThis.__searchTest.createClient(');
    const javascript = ts.transpileModule(executable, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);

    const send = (method, token, body) =>
      handler(
        new Request('https://example.test/search-ai', {
          method,
          headers: {
            'content-type': 'application/json',
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        }),
      );

    // 1. Method guard
    assert.equal((await send('GET', 'valid-jwt')).status, 405);
    // 2. Unauthenticated / invalid JWT blocked BEFORE any OpenAI embedding call
    assert.equal((await send('POST', null, { query: 'pasta' })).status, 401);
    assert.equal((await send('POST', 'bad-jwt', { query: 'pasta' })).status, 401);
    assert.equal(embeddingCalls, 0);

    // 3. Oversized query & invalid namespace rejected
    assert.equal((await send('POST', 'valid-jwt', { query: 'a'.repeat(501) })).status, 400);
    assert.equal((await send('POST', 'valid-jwt', { query: 'pasta', namespace: '../evil' })).status, 400);

    // 4. PostgREST .or() injection attempt neutralized
    const res = await send('POST', 'valid-jwt', { query: 'pasta,id.neq.0) garlic' });
    assert.equal(res.status, 200);
    assert.equal(orFilters.length, 1);
    assert.doesNotMatch(orFilters[0], /\)|\.neq\./);
    assert.match(orFilters[0], /content\.ilike\.%garlic%/);

    // 5. Internal errors redacted from 500 JSON body
    globalThis.fetch = async () => {
      throw new Error('SECRET_INTERNAL_STACK_TRACE');
    };
    const errRes = await send('POST', 'valid-jwt', { query: 'tomato soup' });
    assert.equal(errRes.status, 500);
    const errBody = await errRes.text();
    assert.doesNotMatch(errBody, /SECRET_INTERNAL_STACK_TRACE/);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.__searchTest;
    delete globalThis.Deno;
  }
});
