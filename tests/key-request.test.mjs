/* Checks the API key request endpoint: validation, the message it sends and what it answers when sending fails.
 * The webhook and the edge cache are doubles: they record calls and do not reproduce the receiver's own
 * limits or a cache shared between data centres.
 * Entry point: node --test tests/*.test.mjs. Dependencies: Node.js standard library. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { onRequestPost } from '../functions/api/key-request.js';

const WEBHOOK = 'https://hooks.example/api/webhooks/1/test-only';
const VALID = { contact: 'dev@example.com', project: 'Example bot', volume: '10k-100k', useCase: 'Quotes for a rebalancer on Base', address: '', website: '' };
const original = { fetch: globalThis.fetch, caches: globalThis.caches };
let sent;
let answer;

beforeEach(() => {
  sent = [];
  answer = () => new Response('{}', { status: 200 });
  const store = new Map();
  globalThis.caches = { default: { match: async (key) => store.get(key)?.clone(), put: async (key, value) => { store.set(key, value); } } };
  globalThis.fetch = async (url, init) => { sent.push({ url: String(url), body: JSON.parse(init.body), redirect: init.redirect }); return answer(); };
});
afterEach(() => Object.assign(globalThis, original));

function post(body, { env = { KEY_REQUEST_WEBHOOK: WEBHOOK }, type = 'application/json', ip = '198.51.100.7' } = {}) {
  const headers = { 'Content-Type': type, 'CF-Connecting-IP': ip };
  return onRequestPost({ env, request: new Request('https://agentswap.co/api/key-request', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }) });
}

test('a valid request is sent once and answered with its reference', async () => {
  const response = await post({ ...VALID, address: '203.0.113.9' });
  assert.equal(response.status, 200);
  const { reference } = await response.json();
  assert.match(reference, /^[0-9a-f]{8}$/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, `${WEBHOOK}?wait=true`);
  assert.equal(sent[0].redirect, 'manual');
  assert.equal(sent[0].body.embeds[0].title, `API key request ${reference}`);
  assert.deepEqual(sent[0].body.embeds[0].fields.map((field) => field.value),
    ['`dev@example.com`', '`Example bot`', '10,000 to 100,000 a day', '`Quotes for a rebalancer on Base`', '`203.0.113.9`']);
});

test('formatting, line breaks and mentions from the sender stay inert', async () => {
  await post({ ...VALID, project: '` [x](https://evil.example)\n\n@everyone' });
  assert.equal(sent[0].body.embeds[0].fields[1].value, "`' [x](https://evil.example) @everyone`");
  assert.deepEqual(sent[0].body.allowed_mentions, { parse: [] });
});

test('incomplete, oversized and scripted requests are refused and not sent', async () => {
  const cases = [
    [{ ...VALID, contact: ' ' }, 400], [{ ...VALID, volume: 'lots' }, 400], [{ ...VALID, useCase: 'x'.repeat(901) }, 400],
    [{ ...VALID, address: 'my server' }, 400], [{ ...VALID, website: 'https://spam.example' }, 400], [{ ...VALID, project: 7 }, 400],
    [[], 400], ['{', 400], ['x'.repeat(9000), 413],
  ];
  for (const [body, status] of cases) assert.equal((await post(body)).status, status, JSON.stringify(body).slice(0, 80));
  assert.equal((await post(VALID, { type: 'text/plain' })).status, 415);
  assert.equal(sent.length, 0);
});

test('a failed delivery is reported as a failure', async () => {
  answer = () => new Response('', { status: 500 });
  assert.equal((await post(VALID)).status, 502);
  answer = () => { throw new TypeError('network'); };
  assert.equal((await post(VALID)).status, 502);
  assert.equal((await post(VALID, { env: {} })).status, 503);
});

test('one address can send three requests an hour', async () => {
  for (const status of [200, 200, 200, 429]) assert.equal((await post(VALID)).status, status);
  assert.equal((await post(VALID, { ip: '198.51.100.8' })).status, 200);
  assert.equal(sent.length, 4);
});
