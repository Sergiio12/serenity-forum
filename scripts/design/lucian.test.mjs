import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GITHUB_CONTENTS_BASE, githubRawFetch } from './lucian.mjs';

test('requests raw GitHub contents without losing existing request options', async () => {
  let received;
  const fetch = githubRawFetch(async (resource, options) => {
    received = { resource, options };
    return 'ok';
  });
  const headers = { 'user-agent': 'lucian-uxui', 'if-none-match': '"old"' };
  const signal = AbortSignal.timeout(1_000);
  const resource = `${GITHUB_CONTENTS_BASE}/en/catalog.tsv`;

  assert.equal(await fetch(resource, { headers, signal }), 'ok');
  assert.equal(received.resource, resource);
  assert.equal(received.options.headers.get('accept'), 'application/vnd.github.raw+json');
  assert.equal(received.options.headers.get('user-agent'), 'lucian-uxui');
  assert.equal(received.options.headers.get('if-none-match'), '"old"');
  assert.equal(received.options.signal, signal);
  assert.deepEqual(headers, { 'user-agent': 'lucian-uxui', 'if-none-match': '"old"' });
});

test('supports URL and Request inputs while preserving Request headers', async () => {
  const seen = [];
  const fetch = githubRawFetch(async (resource, options) => seen.push({ resource, options }));
  const url = new URL(`${GITHUB_CONTENTS_BASE}/en/catalog.tsv`);
  const request = new Request(url, { headers: { 'user-agent': 'lucian-uxui' } });
  await fetch(url);
  await fetch(request);
  assert.equal(seen[0].options.headers.get('accept'), 'application/vnd.github.raw+json');
  assert.equal(seen[1].options.headers.get('accept'), 'application/vnd.github.raw+json');
  assert.equal(seen[1].options.headers.get('user-agent'), 'lucian-uxui');
  assert.equal(request.headers.get('accept'), null);
});

test('leaves other sources and their headers untouched', async () => {
  let received;
  const fetch = githubRawFetch(async (resource, options) => {
    received = { resource, options };
  });
  const options = { headers: { 'user-agent': 'lucian-uxui' } };
  await fetch('https://lucianlabs.dev/uxui-prompt/api/v1/en/catalog.tsv', options);
  assert.strictEqual(received.options, options);
});

test('does not add GitHub media headers to lookalike paths or hosts', async () => {
  const seen = [];
  const fetch = githubRawFetch(async (resource, options) => seen.push(options));
  const options = { headers: { 'user-agent': 'lucian-uxui' } };
  await fetch(`${GITHUB_CONTENTS_BASE}-elsewhere/en/catalog.tsv`, options);
  await fetch('https://api.github.com.example/other/en/catalog.tsv', options);
  assert.strictEqual(seen[0], options);
  assert.strictEqual(seen[1], options);
});
