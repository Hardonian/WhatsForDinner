import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

test('service worker does not intercept private or unknown same-origin requests', async () => {
  const source = await readFile(new URL('../dist/sw.js', import.meta.url), 'utf8');
  const handlers = new Map();
  const self = {
    location: { origin: 'https://app.example' },
    addEventListener: (name, handler) => handlers.set(name, handler),
  };
  vm.runInNewContext(source, { self, URL });
  const fetchHandler = handlers.get('fetch');
  assert.ok(fetchHandler);
  for (const url of ['https://app.example/api/profile', 'https://app.example/api/profile?user=another']) {
    let intercepted = false;
    fetchHandler({ request: { method: 'GET', mode: 'cors', url }, respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false, url);
  }
  let intercepted = false;
  fetchHandler({
    request: { method: 'GET', mode: 'navigate', url: 'https://app.example/api/profile' },
    respondWith: () => { intercepted = true; },
  });
  assert.equal(intercepted, false, 'private navigations must not replace the offline shell');
});

test('activation removes old app caches that could hold private responses', async () => {
  const source = await readFile(new URL('../dist/sw.js', import.meta.url), 'utf8');
  const handlers = new Map();
  const deleted = [];
  const self = {
    location: { origin: 'https://app.example' },
    addEventListener: (name, handler) => handlers.set(name, handler),
    clients: { claim: async () => {} },
  };
  const caches = {
    keys: async () => ['wfd-mobile-mvp-obsolete', 'another-app-cache'],
    delete: async (key) => { deleted.push(key); },
  };
  vm.runInNewContext(source, { self, URL, caches });
  let activation;
  handlers.get('activate')({ waitUntil: (promise) => { activation = promise; } });
  await activation;
  assert.deepEqual(deleted, ['wfd-mobile-mvp-obsolete']);
});
